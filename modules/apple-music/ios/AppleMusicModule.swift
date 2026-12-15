import ExpoModulesCore
import MusicKit

/// Playing the original recording of a cover from Apple Music (src/state/appleMusic.ts). It asks iOS for
/// permission to use Apple Music, then plays one song from the catalog with Apple's own app-scoped player
/// (`ApplicationMusicPlayer`), so the person's subscription, the lock screen and Now Playing work as they do
/// anywhere. It plays and reports where it is, and decides nothing: which song, and when, is TypeScript.
///
/// This is not the audio engine. The song plays through Apple's player, so it can't be mixed, recorded
/// against, looped or shifted: it is a reference to listen to (src/core/original.ts).
///
/// Needs the MusicKit App Service turned on for the app's ID in the developer portal, and
/// NSAppleMusicUsageDescription in app.json. Open risks, since nothing here has run on a device: whether
/// the player keeps playing when the engine takes the audio session to record, and whether it works in the
/// Mac app ("Designed for iPad").
public class AppleMusicModule: Module {
  public func definition() -> ModuleDefinition {
    Name("AppleMusic")

    /// "authorized", "denied", "restricted" or "notDetermined". Asks nothing.
    Function("status") { () -> String in
      return statusName(MusicAuthorization.currentStatus)
    }

    /// Shows iOS's permission prompt the first time, then answers as `status` does.
    AsyncFunction("authorize") { (promise: Promise) in
      Task {
        promise.resolve(statusName(await MusicAuthorization.request()))
      }
    }

    /// Replaces the queue with the song (an Apple Music catalog id) and plays it.
    AsyncFunction("playSong") { (songId: String, promise: Promise) in
      guard MusicAuthorization.currentStatus == .authorized else {
        promise.reject(NotAllowedException())
        return
      }
      Task {
        do {
          let request = MusicCatalogResourceRequest<MusicKit.Song>(matching: \.id, equalTo: MusicItemID(songId))
          let response = try await request.response()
          guard let song = response.items.first else {
            promise.reject(NotFoundException())
            return
          }
          let player = ApplicationMusicPlayer.shared
          player.queue = [song]
          PlaybackInfo.songId = songId
          try await player.play()
          promise.resolve(nil)
        } catch {
          promise.reject(PlayFailedException(error.localizedDescription))
        }
      }
    }

    AsyncFunction("resume") { (promise: Promise) in
      Task {
        do {
          try await ApplicationMusicPlayer.shared.play()
          promise.resolve(nil)
        } catch {
          promise.reject(PlayFailedException(error.localizedDescription))
        }
      }
    }

    Function("pause") { () -> Void in
      ApplicationMusicPlayer.shared.pause()
    }

    Function("stop") { () -> Void in
      ApplicationMusicPlayer.shared.stop()
      PlaybackInfo.songId = nil
    }

    /// Jumps to a place in the song, in seconds.
    Function("seek") { (seconds: Double) -> Void in
      ApplicationMusicPlayer.shared.playbackTime = seconds
    }

    /// Where the player is now. `songId` is the song this app started, or "" when nothing is queued, so a
    /// screen can tell whether what's playing is its own. The app asks twice a second while its bar is up.
    Function("playerState") { () -> [String: Any] in
      let player = ApplicationMusicPlayer.shared
      let entry = player.queue.currentEntry
      var duration = 0.0
      if case .song(let song)? = entry?.item { duration = song.duration ?? 0 }
      let time = player.playbackTime
      return [
        "songId": entry == nil ? "" : (PlaybackInfo.songId ?? ""),
        "playing": player.state.playbackStatus == .playing,
        "position": time.isNaN ? 0.0 : time,
        "duration": duration,
      ]
    }
  }
}

/// The song this app last started, which the player itself doesn't tell us.
private enum PlaybackInfo {
  static var songId: String?
}

private func statusName(_ status: MusicAuthorization.Status) -> String {
  switch status {
  case .authorized: return "authorized"
  case .denied: return "denied"
  case .restricted: return "restricted"
  case .notDetermined: return "notDetermined"
  @unknown default: return "denied"
  }
}

internal final class NotAllowedException: Exception {
  override var reason: String { "Apple Music hasn't been allowed. Allow it for Tinpan in Settings." }
}

internal final class NotFoundException: Exception {
  override var reason: String { "Apple Music doesn't have that song." }
}

internal final class PlayFailedException: GenericException<String> {
  override var reason: String { param }
}
