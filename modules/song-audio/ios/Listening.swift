import AVFoundation

/// The microphone while the song plays and Record hasn't been pressed, so what was just played can be kept after
/// (src/core/listening.ts). An engine of its own, as for a recording started while the song plays (`recordLive`),
/// writing to the temporary folder: what isn't kept is deleted. It only records and says how loud it is.
final class Listening {
  static let prefix = "listened-"

  /// How loud it is (0 to 1), about 20 times a second, on the microphone's own thread.
  var onLevel: ((Double) -> Void)?

  private var recorder: AVAudioEngine?
  /// The guitar, while it's what's heard: its engine has the input open already (`Guitar.hear`).
  private var guitar: Guitar?
  private let played = PlayedTap()
  private(set) var id = ""
  private var route: [String: Any] = [:]
  /// Where in the song a host time was, as the timeline ran while it listened.
  private var timeline: (UInt64) -> Double = { _ in 0 }

  /// Touched from the tap's thread as well as the main queue.
  private let lock = NSLock()
  private var outputs: [SongAudioModule.RecordOutput] = []
  private var rate = 0.0
  private var first: UInt64?
  private var frames: AVAudioFramePosition = 0
  private var full = false
  private var peak: Float = 0
  private var saidAt = 0.0

  var on: Bool { recorder != nil || guitar != nil }

  func runs(on engine: AVAudioEngine) -> Bool { recorder === engine }

  /// Starts, with `inputs` a file each (`openOutputs`), and what `mixer` plays written beside them when there is one.
  /// Throws with nothing left behind when the microphone won't start.
  func start(id: String, inputs: [[Int]], guitar: Guitar?, under mixer: AVAudioNode?, route: [String: Any], timeline: @escaping (UInt64) -> Double) throws {
    let recorder = guitar == nil ? AVAudioEngine() : nil
    guard let format = guitar?.format ?? recorder?.inputNode.outputFormat(forBus: 0) else { throw NoMicrophoneException() }
    guard format.sampleRate > 0, format.channelCount > 0 else { throw NoMicrophoneException() }
    let base = (NSTemporaryDirectory() as NSString).appendingPathComponent("\(Self.prefix)\(UUID().uuidString)")
    let opened = try SongAudioModule.openOutputs(base, inputs: inputs, format: format, guitar: guitar?.channel)
    lock.lock()
    outputs = opened
    rate = format.sampleRate
    first = nil
    frames = 0
    full = false
    peak = 0
    saidAt = 0
    lock.unlock()
    self.id = id
    self.route = route
    self.timeline = timeline
    self.recorder = recorder
    self.guitar = guitar
    if let guitar = guitar {
      guitar.hear("listening") { [weak self] buffer, when in self?.received(buffer, at: when) }
      if let mixer = mixer { played.start(on: mixer) }
      return
    }
    guard let recorder = recorder else { return }
    let input = recorder.inputNode
    do {
      try input.tapMicrophone(bufferSize: 1024, format: format) { [weak self] buffer, when in self?.received(buffer, at: when) }
    } catch {
      _ = stop()
      throw error
    }
    if let mixer = mixer { played.start(on: mixer) }
    recorder.prepare()
    do {
      try recorder.start()
    } catch {
      _ = stop()
      throw error
    }
  }

  private func received(_ buffer: AVAudioPCMBuffer, at when: AVAudioTime) {
    lock.lock()
    guard !outputs.isEmpty, !full else {
      lock.unlock()
      return
    }
    if first == nil { first = when.isHostTimeValid ? when.hostTime : mach_absolute_time() }
    var heard = buffer
    do {
      for out in outputs {
        guard let group = out.channels else {
          try out.file?.write(from: buffer)
          continue
        }
        // Every file gets the same frames, so they stay as long as each other.
        guard let part = SongAudioModule.picked(group, from: buffer, into: out) else { continue }
        if !out.named { heard = part }
        try out.file?.write(from: part)
      }
      frames += AVAudioFramePosition(buffer.frameLength)
    } catch {
      // No room left: what's there is kept as far as it goes, and nothing more is written.
      full = true
    }
    peak = max(peak, SongAudioModule.peak(of: heard))
    let now = SongAudioModule.now()
    var said: Float?
    if now - saidAt >= 0.05 {
      said = peak
      peak = 0
      saidAt = now
    }
    lock.unlock()
    if let said = said { onLevel?(Double(min(1, said))) }
  }

  /// Stops, and returns what was heard as `endRecording` does a recording, with its `id`; nil when that's nothing, with its files deleted.
  func stop() -> [String: Any]? {
    let under = played.stop()
    // Outside the lock: removing the tap waits for a tap call in progress, which may be waiting on it.
    if let recorder = recorder {
      recorder.inputNode.removeTap(onBus: 0)
      recorder.stop()
    }
    recorder = nil
    guitar?.unhear("listening")
    guitar = nil
    lock.lock()
    defer { lock.unlock() }
    let done = outputs
    outputs = []
    // Releasing the files closes them, writing their headers.
    for out in done { out.file = nil }
    guard let first = first, frames > 0, rate > 0, let main = done.first else {
      for path in done.map(\.path) + (under.map { [$0.path] } ?? []) { try? FileManager.default.removeItem(atPath: path) }
      return nil
    }
    var out = route
    out["id"] = id
    out["path"] = main.path
    out["duration"] = Double(frames) / rate
    out["firstSampleAt"] = timeline(first)
    if let under = under { out["played"] = ["path": under.path, "firstSampleAt": timeline(under.first)] as [String: Any] }
    if main.named, main.channels != nil { out["inputs"] = done.map { ["path": $0.path, "channels": $0.channels ?? []] as [String: Any] } }
    return out
  }
}
