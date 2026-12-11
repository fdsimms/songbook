import ExpoModulesCore
import Speech

/// Writes down the words in a recording ("Write down the words" on a take), with Apple's speech
/// recognition held to the device (`requiresOnDeviceRecognition`). A recording is never sent anywhere:
/// where this device can't recognize speech on its own, it refuses rather than use Apple's servers.
/// It only reports the words and their times; src/core/transcript.ts turns them into lines.
final class Transcriber {
  /// Recognitions in progress, kept alive until each finishes. Touched on the main queue only.
  private var tasks: [UUID: SFSpeechRecognitionTask] = [:]

  func requestPermission(_ promise: Promise) {
    switch SFSpeechRecognizer.authorizationStatus() {
    case .authorized:
      promise.resolve(true)
    case .denied, .restricted:
      promise.resolve(false)
    default:
      SFSpeechRecognizer.requestAuthorization { status in
        DispatchQueue.main.async { promise.resolve(status == .authorized) }
      }
    }
  }

  /// Resolves with `[{ text, at, length }]`, empty when no speech was found. Called on the main queue.
  func transcribe(path: String, promise: Promise) {
    // The device's own language, the one the owner speaks to Siri in.
    guard let recognizer = SFSpeechRecognizer() else {
      promise.reject(NoRecognizerException())
      return
    }
    guard recognizer.supportsOnDeviceRecognition else {
      promise.reject(NotOnDeviceException())
      return
    }
    guard recognizer.isAvailable else {
      promise.reject(RecognizerUnavailableException())
      return
    }
    let request = SFSpeechURLRecognitionRequest(url: URL(fileURLWithPath: path))
    request.requiresOnDeviceRecognition = true
    request.shouldReportPartialResults = false
    request.taskHint = .dictation
    if #available(iOS 16.0, *) { request.addsPunctuation = true }

    let id = UUID()
    var settled = false
    let task = recognizer.recognitionTask(with: request) { [weak self] result, error in
      DispatchQueue.main.async {
        if settled { return }
        if let result = result, result.isFinal {
          settled = true
          self?.tasks[id] = nil
          let words: [[String: Any]] = result.bestTranscription.segments.map {
            ["text": $0.substring, "at": $0.timestamp, "length": $0.duration]
          }
          promise.resolve(words)
        } else if let error = error {
          settled = true
          self?.tasks[id] = nil
          let ns = error as NSError
          // "No speech detected" is an empty take, not a failure.
          if ns.domain == "kAFAssistantErrorDomain" && ns.code == 1110 {
            promise.resolve([[String: Any]]())
          } else {
            promise.reject(RecognitionFailedException(ns.localizedDescription))
          }
        }
      }
    }
    tasks[id] = task
  }
}

internal final class NoRecognizerException: Exception {
  override var reason: String { "Speech recognition doesn't work in this device's language." }
}

internal final class NotOnDeviceException: Exception {
  override var reason: String { "This device can't recognize speech without sending the recording to Apple, and Tinpan keeps recordings on the device." }
}

internal final class RecognizerUnavailableException: Exception {
  override var reason: String { "Speech recognition isn't ready. Try again in a moment." }
}

internal final class RecognitionFailedException: GenericException<String> {
  override var reason: String { "Speech recognition stopped: \(param)" }
}
