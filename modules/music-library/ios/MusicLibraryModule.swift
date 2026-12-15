import AVFoundation
import ExpoModulesCore
import MediaPlayer
import UIKit

/// Picking a song from the music library, to learn a cover from. Shows the system's own picker
/// (`MPMediaPickerController`) and copies the chosen song to a temporary .m4a, which JS moves into the
/// song like any recording (`Library.importRecording`). What the recording is used for is decided in JS
/// (src/state/musicLibrary.ts): it becomes a reference take, never part of a mix.
///
/// Open risks, since nothing here is compiled or run outside CI's simulator build and no device has
/// run it: a song bought from Apple Music with DRM, or one only in the cloud, has no `assetURL`, and is
/// refused with `ProtectedSongException`; and whether the picker needs `NSAppleMusicUsageDescription`
/// (set in app.json to be safe) is from Apple's docs, not from a run.
public class MusicLibraryModule: Module {
  private var handler: PickerHandler?

  public func definition() -> ModuleDefinition {
    Name("MusicLibrary")

    AsyncFunction("pickSong") { (promise: Promise) in
      // UIKit calls only on the main queue.
      DispatchQueue.main.async {
        guard self.handler == nil else {
          promise.reject(PickerBusyException())
          return
        }
        guard let top = Self.topViewController() else {
          promise.reject(NoScreenException())
          return
        }
        let handler = PickerHandler { result in
          self.handler = nil
          switch result {
          case .success(let picked): promise.resolve(picked)
          case .failure(let error): promise.reject(error as? Exception ?? ExportFailedException())
          }
        }
        let picker = MPMediaPickerController(mediaTypes: .music)
        picker.allowsPickingMultipleItems = false
        // A song that isn't on this device has no file to read.
        picker.showsCloudItems = false
        picker.delegate = handler
        // Closed with its Cancel button only: a swipe down may tell the delegate nothing, which would
        // leave this call unanswered and the next one refused as "already open". Unconfirmed without a device.
        picker.isModalInPresentation = true
        self.handler = handler
        top.present(picker, animated: true)
      }
    }
  }

  private static func topViewController() -> UIViewController? {
    let scene = UIApplication.shared.connectedScenes
      .compactMap { $0 as? UIWindowScene }
      .first { $0.activationState == .foregroundActive }
    var top = scene?.keyWindow?.rootViewController
    while let presented = top?.presentedViewController { top = presented }
    return top
  }
}

private final class PickerHandler: NSObject, MPMediaPickerControllerDelegate {
  private let finish: (Result<[String: String]?, Error>) -> Void

  init(finish: @escaping (Result<[String: String]?, Error>) -> Void) {
    self.finish = finish
  }

  func mediaPicker(_ picker: MPMediaPickerController, didPickMediaItems collection: MPMediaItemCollection) {
    picker.dismiss(animated: true)
    guard let item = collection.items.first else {
      finish(.success(nil))
      return
    }
    // Nil for a song Apple Music protects.
    guard let url = item.assetURL else {
      finish(.failure(ProtectedSongException()))
      return
    }
    let asset = AVURLAsset(url: url)
    guard let session = AVAssetExportSession(asset: asset, presetName: AVAssetExportPresetAppleM4A) else {
      finish(.failure(ExportFailedException()))
      return
    }
    let out = FileManager.default.temporaryDirectory.appendingPathComponent("\(UUID().uuidString).m4a")
    session.outputURL = out
    session.outputFileType = .m4a
    let title = item.title ?? ""
    let artist = item.artist ?? ""
    session.exportAsynchronously {
      if session.status == .completed {
        self.finish(.success(["path": out.path, "title": title, "artist": artist]))
      } else {
        try? FileManager.default.removeItem(at: out)
        self.finish(.failure(ExportFailedException()))
      }
    }
  }

  func mediaPickerDidCancel(_ picker: MPMediaPickerController) {
    picker.dismiss(animated: true)
    finish(.success(nil))
  }
}

internal final class ProtectedSongException: Exception {
  override var reason: String { "Apple Music protects this song, so Tinpan can't read it. Songs you bought or added from a CD can be used. On a cover, you can link the song under Original recording in Song details instead." }
}

internal final class ExportFailedException: Exception {
  override var reason: String { "The song couldn't be copied." }
}

internal final class PickerBusyException: Exception {
  override var reason: String { "The music library is already open." }
}

internal final class NoScreenException: Exception {
  override var reason: String { "The music library couldn't be shown." }
}
