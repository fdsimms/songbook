import ExpoModulesCore
import Foundation
import UIKit
import WidgetKit

/// The songs folder, read and written for src/native/files.ts (which implements `Files`,
/// src/core/library.ts).
///
/// When iCloud is on, the folder is the app's iCloud Drive container (`Documents/`, which shows as
/// "Tinpan" in Files and Finder), so the iPhone and the Mac see the same songs. Files there have to
/// be read and written through `NSFileCoordinator`, or a write can land while iCloud is replacing the
/// file with the other device's copy. A file the other device made may not be downloaded yet: a
/// coordinated read waits for it, and `ensureDownloaded` fetches one ahead of playback.
///
/// Paths in and out are plain absolute paths, never file:// URLs. Everything runs off the main queue.
public class SongFilesModule: Module {
  public func definition() -> ModuleDefinition {
    Name("SongFiles")

    /// `onRecordRequest` when "Record an idea" leaves a request while the app is running
    /// (RecordIdeaIntent.swift `RecordIdeaRequest.posted`), so an app already open takes it at once.
    Events("onRecordRequest")

    OnCreate {
      let observer = Unmanaged.passUnretained(self).toOpaque()
      CFNotificationCenterAddObserver(
        CFNotificationCenterGetDarwinNotifyCenter(),
        observer,
        { _, observer, _, _, _ in
          guard let observer else { return }
          let module = Unmanaged<SongFilesModule>.fromOpaque(observer).takeUnretainedValue()
          DispatchQueue.main.async { module.sendEvent("onRecordRequest", [:]) }
        },
        RecordIdeaRequest.posted as CFString,
        nil,
        .deliverImmediately
      )
    }

    OnDestroy {
      CFNotificationCenterRemoveObserver(
        CFNotificationCenterGetDarwinNotifyCenter(),
        Unmanaged.passUnretained(self).toOpaque(),
        CFNotificationName(RecordIdeaRequest.posted as CFString),
        nil
      )
    }

    /// The app's own Documents folder, the iCloud Drive one when this device is signed in to iCloud
    /// with iCloud Drive on (left out otherwise), the temporary folder, the folder recordings are written in, and the share inbox.
    AsyncFunction("folders") { () -> [String: String] in
      let fm = FileManager.default
      var out = ["local": fm.urls(for: .documentDirectory, in: .userDomainMask)[0].path]
      // Slow the first time and must not run on the main queue; AsyncFunction doesn't.
      if let container = fm.url(forUbiquityContainerIdentifier: nil) {
        let docs = container.appendingPathComponent("Documents", isDirectory: true)
        try? fm.createDirectory(at: docs, withIntermediateDirectories: true)
        out["icloud"] = docs.path
      }
      out["temp"] = NSTemporaryDirectory()
      // Where the engine writes a recording until it's moved into its song (SongAudioModule.swift `recordingFolder`).
      if let support = fm.urls(for: .applicationSupportDirectory, in: .userDomainMask).first {
        let recording = support.appendingPathComponent("Recording", isDirectory: true)
        try? fm.createDirectory(at: recording, withIntermediateDirectories: true)
        out["recording"] = recording.path
      }
      // Where the share extension (targets/share) leaves recordings shared from other apps.
      if let group = fm.containerURL(forSecurityApplicationGroupIdentifier: Self.appGroup) {
        let inbox = group.appendingPathComponent("Inbox", isDirectory: true)
        try? fm.createDirectory(at: inbox, withIntermediateDirectories: true)
        out["inbox"] = inbox.path
      }
      return out
    }

    /// When "Record an idea" was last pressed outside the app (the control, the Action button, Siri)
    /// and not yet acted on, as an ISO date, taking the request; nil when there's none.
    /// RecordIdeaIntent.swift leaves it.
    /// Writes what the Recent songs widget shows (src/core/widget.ts `widgetJson`) to the App Group and
    /// asks WidgetKit to draw it again. The app only calls this when the text changed.
    AsyncFunction("updateRecentSongs") { (json: String) throws in
      guard let group = FileManager.default.containerURL(forSecurityApplicationGroupIdentifier: Self.appGroup) else { return }
      let folder = group.appendingPathComponent("Widget", isDirectory: true)
      try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
      try json.write(to: folder.appendingPathComponent("recent-songs.json"), atomically: true, encoding: .utf8)
      WidgetCenter.shared.reloadTimelines(ofKind: "com.fdsimms.tinpan.recent-songs")
    }

    /// Writes the songs the share extension offers under "Add to a song" (src/core/widget.ts
    /// `shareSongsJson`), where ShareViewController.swift reads them. No widget redraw: it isn't shown there.
    AsyncFunction("updateShareSongs") { (json: String) throws in
      guard let group = FileManager.default.containerURL(forSecurityApplicationGroupIdentifier: Self.appGroup) else { return }
      let folder = group.appendingPathComponent("Widget", isDirectory: true)
      try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
      try json.write(to: folder.appendingPathComponent("share-songs.json"), atomically: true, encoding: .utf8)
    }

    AsyncFunction("takeRecordRequest") { () -> String? in
      RecordIdeaRequest.take()
    }

    /// Names in a folder. A file iCloud hasn't downloaded can show as ".<name>.icloud"; it is listed by
    /// its real name. Empty when the folder isn't there.
    AsyncFunction("list") { (path: String) -> [String] in
      let names = (try? FileManager.default.contentsOfDirectory(atPath: path)) ?? []
      var out = Set<String>()
      for name in names {
        if name.hasPrefix("."), name.hasSuffix(".icloud") {
          out.insert(String(name.dropFirst().dropLast(".icloud".count)))
        } else {
          out.insert(name)
        }
      }
      return Array(out).sorted()
    }

    AsyncFunction("exists") { (path: String) -> Bool in
      Self.exists(path)
    }

    /// The file's text, or null when there's no such file. Waits for iCloud to download it first.
    AsyncFunction("readText") { (path: String) throws -> String? in
      guard Self.exists(path) else { return nil }
      let url = URL(fileURLWithPath: path)
      Self.startDownload(url)
      var coordinationError: NSError?
      var readError: Error?
      var text: String?
      NSFileCoordinator(filePresenter: nil).coordinate(readingItemAt: url, options: [], error: &coordinationError) { readURL in
        do { text = try String(contentsOf: readURL, encoding: .utf8) } catch { readError = error }
      }
      if let error = coordinationError ?? readError { throw FileException("read \(path)", error) }
      return text
    }

    /// Replaces the file's text in one step, so a reader never sees half of it.
    AsyncFunction("writeText") { (path: String, text: String) throws in
      let url = URL(fileURLWithPath: path)
      try FileManager.default.createDirectory(at: url.deletingLastPathComponent(), withIntermediateDirectories: true)
      var coordinationError: NSError?
      var writeError: Error?
      NSFileCoordinator(filePresenter: nil).coordinate(writingItemAt: url, options: .forReplacing, error: &coordinationError) { writeURL in
        do { try Data(text.utf8).write(to: writeURL, options: .atomic) } catch { writeError = error }
      }
      if let error = coordinationError ?? writeError { throw FileException("write \(path)", error) }
    }

    AsyncFunction("makeDir") { (path: String) throws in
      try FileManager.default.createDirectory(atPath: path, withIntermediateDirectories: true)
    }

    /// Moves a file or folder. Fails when something is already at `to`.
    ///
    /// Out of iCloud Drive (turning iCloud off in Settings), the item is downloaded in full first and
    /// moved with `setUbiquitous(false, ...)`: a plain move would take a file this device has only as a
    /// placeholder, and to iCloud a move out of its container is the same as deleting it on every device.
    AsyncFunction("move") { (from: String, to: String) throws in
      let source = URL(fileURLWithPath: from)
      let target = URL(fileURLWithPath: to)
      try FileManager.default.createDirectory(at: target.deletingLastPathComponent(), withIntermediateDirectories: true)
      if Self.inICloud(source), !Self.inICloud(target) {
        do {
          try Self.downloadAll(source)
          try FileManager.default.setUbiquitous(false, itemAt: source, destinationURL: target)
        } catch {
          throw FileException("move \(from) out of iCloud Drive", error)
        }
        return
      }
      let coordinator = NSFileCoordinator(filePresenter: nil)
      var coordinationError: NSError?
      var moveError: Error?
      coordinator.coordinate(writingItemAt: source, options: .forMoving, writingItemAt: target, options: .forReplacing, error: &coordinationError) { a, b in
        do {
          try FileManager.default.moveItem(at: a, to: b)
          coordinator.item(at: a, didMoveTo: b)
        } catch {
          moveError = error
        }
      }
      if let error = coordinationError ?? moveError { throw FileException("move \(from)", error) }
    }

    /// Copies a file, leaving the original where it is (a plugin's settings into a saved sound, and from
    /// it into another song). Fails when something is already at `to`. A file iCloud hasn't downloaded
    /// is downloaded in full first, since copying a placeholder copies nothing.
    ///
    /// Unconfirmed without a device: that `coordinate(readingItemAt:writingItemAt:)` with `.forReplacing`
    /// is the right pair for a copy inside iCloud Drive; it is the pairing Apple's docs show for one.
    AsyncFunction("copy") { (from: String, to: String) throws in
      let source = URL(fileURLWithPath: from)
      let target = URL(fileURLWithPath: to)
      guard !Self.exists(to) else { throw FileException("copy \(from)", CocoaError(.fileWriteFileExists)) }
      try FileManager.default.createDirectory(at: target.deletingLastPathComponent(), withIntermediateDirectories: true)
      if Self.inICloud(source) {
        do {
          try Self.downloadAll(source)
        } catch {
          throw FileException("download \(from)", error)
        }
      }
      let coordinator = NSFileCoordinator(filePresenter: nil)
      var coordinationError: NSError?
      var copyError: Error?
      coordinator.coordinate(readingItemAt: source, options: [], writingItemAt: target, options: .forReplacing, error: &coordinationError) { a, b in
        do {
          try FileManager.default.copyItem(at: a, to: b)
        } catch {
          copyError = error
        }
      }
      if let error = coordinationError ?? copyError { throw FileException("copy \(from)", error) }
    }

    /// Deletes a file or folder; nothing there is fine.
    AsyncFunction("remove") { (path: String) throws in
      guard Self.exists(path) else { return }
      let url = URL(fileURLWithPath: path)
      var coordinationError: NSError?
      var removeError: Error?
      NSFileCoordinator(filePresenter: nil).coordinate(writingItemAt: url, options: .forDeleting, error: &coordinationError) { deleteURL in
        do { try FileManager.default.removeItem(at: deleteURL) } catch { removeError = error }
      }
      if let error = coordinationError ?? removeError { throw FileException("delete \(path)", error) }
    }

    /// The text of each version of the file iCloud kept aside as a conflict: two devices saved it while
    /// out of touch, and iCloud chose one as the file and kept the other here, where nothing else reads it.
    AsyncFunction("conflicts") { (path: String) throws -> [String] in
      let url = URL(fileURLWithPath: path)
      guard let versions = NSFileVersion.unresolvedConflictVersionsOfItem(at: url), !versions.isEmpty else { return [] }
      var out: [String] = []
      for version in versions {
        var coordinationError: NSError?
        NSFileCoordinator(filePresenter: nil).coordinate(readingItemAt: version.url, options: [], error: &coordinationError) { readURL in
          if let text = try? String(contentsOf: readURL, encoding: .utf8) { out.append(text) }
        }
      }
      return out
    }

    /// Marks the file's conflict versions dealt with (their content has been merged into the file) and
    /// removes them, so iCloud stops keeping them.
    AsyncFunction("resolveConflicts") { (path: String) throws in
      let url = URL(fileURLWithPath: path)
      guard let versions = NSFileVersion.unresolvedConflictVersionsOfItem(at: url), !versions.isEmpty else { return }
      for version in versions { version.isResolved = true }
      var coordinationError: NSError?
      var removeError: Error?
      NSFileCoordinator(filePresenter: nil).coordinate(writingItemAt: url, options: [], error: &coordinationError) { writeURL in
        do { try NSFileVersion.removeOtherVersionsOfItem(at: writeURL) } catch { removeError = error }
      }
      if let error = coordinationError ?? removeError { throw FileException("resolve \(path)", error) }
    }

    /// Opens the share sheet with several files at once (stems), so AirDrop or Save to Files takes them
    /// all together; React Native's own share sheet takes one. Resolves once the sheet is closed.
    AsyncFunction("shareFiles") { (paths: [String], promise: Promise) in
      guard let presenter = self.appContext?.utilities?.currentViewController() else {
        promise.reject(NoScreenException())
        return
      }
      let sheet = UIActivityViewController(activityItems: paths.map { URL(fileURLWithPath: $0) }, applicationActivities: nil)
      sheet.completionWithItemsHandler = { _, _, _, _ in promise.resolve(nil) }
      // On an iPad, and on the Mac, the sheet is a popover and needs somewhere to point.
      if let popover = sheet.popoverPresentationController {
        popover.sourceView = presenter.view
        popover.sourceRect = CGRect(x: presenter.view.bounds.midX, y: presenter.view.bounds.midY, width: 0, height: 0)
        popover.permittedArrowDirections = []
      }
      presenter.present(sheet, animated: true)
    }.runOnQueue(.main)

    /// Makes sure a recording the other device made is on this one before the engine opens it.
    AsyncFunction("ensureDownloaded") { (path: String) throws in
      let url = URL(fileURLWithPath: path)
      Self.startDownload(url)
      var coordinationError: NSError?
      // A coordinated read waits until the file's contents are here.
      NSFileCoordinator(filePresenter: nil).coordinate(readingItemAt: url, options: [], error: &coordinationError) { _ in }
      if let error = coordinationError { throw FileException("download \(path)", error) }
    }.runOnQueue(Self.downloads)
  }

  /// Where `ensureDownloaded` waits. Every other function of every module runs on one shared serial
  /// queue, and a wait for iCloud there would hold up the save of the lyrics being typed and the move
  /// of a recording just stopped, for as long as the download takes.
  static let downloads = DispatchQueue(label: "com.fdsimms.tinpan.downloads", attributes: .concurrent)

  /// The App Group the app and the share extension share. Must match plugins/withAppGroup.js and
  /// targets/share/ShareViewController.swift.
  static let appGroup = "group.com.fdsimms.tinpan"

  private static func placeholder(_ path: String) -> String {
    let url = URL(fileURLWithPath: path)
    return url.deletingLastPathComponent().appendingPathComponent(".\(url.lastPathComponent).icloud").path
  }

  static func exists(_ path: String) -> Bool {
    FileManager.default.fileExists(atPath: path) || FileManager.default.fileExists(atPath: placeholder(path))
  }

  /// Whether the path is inside this app's iCloud Drive container.
  static func inICloud(_ url: URL) -> Bool {
    guard let container = FileManager.default.url(forUbiquityContainerIdentifier: nil) else { return false }
    let root = container.resolvingSymlinksInPath().standardizedFileURL.path
    let path = url.resolvingSymlinksInPath().standardizedFileURL.path
    return path == root || path.hasPrefix(root + "/")
  }

  /// Downloads the item, and everything in it when it's a folder, waiting for each file to arrive.
  static func downloadAll(_ url: URL) throws {
    var files: [URL] = []
    var isFolder: ObjCBool = false
    if FileManager.default.fileExists(atPath: url.path, isDirectory: &isFolder), isFolder.boolValue {
      let found = FileManager.default.enumerator(at: url, includingPropertiesForKeys: nil, options: [])
      while let item = found?.nextObject() as? URL {
        var inner: ObjCBool = false
        let name = item.lastPathComponent
        if name.hasPrefix("."), name.hasSuffix(".icloud") {
          // A placeholder: the real file is beside it, under its own name.
          files.append(item.deletingLastPathComponent().appendingPathComponent(String(name.dropFirst().dropLast(".icloud".count))))
        } else if FileManager.default.fileExists(atPath: item.path, isDirectory: &inner), !inner.boolValue {
          files.append(item)
        }
      }
    } else {
      files.append(url)
    }
    for file in files {
      startDownload(file)
      var coordinationError: NSError?
      // A coordinated read waits until the file's contents are here.
      NSFileCoordinator(filePresenter: nil).coordinate(readingItemAt: file, options: [], error: &coordinationError) { _ in }
      if let error = coordinationError { throw error }
    }
  }

  static func startDownload(_ url: URL) {
    if FileManager.default.isUbiquitousItem(at: url) {
      try? FileManager.default.startDownloadingUbiquitousItem(at: url)
    }
  }
}

internal final class FileException: Exception {
  private let action: String
  private let underlying: Error

  init(_ action: String, _ underlying: Error) {
    self.action = action
    self.underlying = underlying
    super.init()
  }

  override var reason: String { "Couldn't \(action): \(underlying.localizedDescription)" }
}

internal final class NoScreenException: Exception {
  override var reason: String { "The share sheet couldn't be opened." }
}
