import AppIntents
import Foundation

// "Record an idea" from anywhere: the Control Center and Lock Screen control (targets/widget), the
// Action button (which can run a control), Shortcuts, Spotlight and Siri (TinpanShortcuts.swift).
//
// This file is compiled into the app (this module's podspec globs it in) AND into the widget
// extension (plugins/withWidgetExtension.js copies it there), as dundundun learned: an intent that
// brings the app forward has to be in the app target, or it runs only in the extension and the app
// never opens, with nothing to say why; and the control in the extension names the type, so it has
// to compile there too.
//
// The intent decides nothing about recording. It leaves a request in the App Group and opens the app;
// the app takes the request (SongFilesModule `takeRecordRequest`, src/state/useRecordRequests.ts),
// makes a new idea and starts recording, the same as "Record an idea" on the song list.
struct RecordIdeaIntent: AppIntent {
  static let title: LocalizedStringResource = "Record an idea"
  static let description = IntentDescription("Opens Tinpan and starts recording a new idea.")
  // Deprecated in iOS 26 for supportedModes below; kept for iOS 18 to 25.
  static let openAppWhenRun: Bool = true
  @available(iOS 26.0, *)
  static var supportedModes: IntentModes { .foreground(.immediate) }

  func perform() async throws -> some IntentResult {
    RecordIdeaRequest.leave()
    return .result()
  }
}

/// The request the intent leaves for the app: a file holding when it was made, so the app can ignore
/// one that's too old to have been meant now.
enum RecordIdeaRequest {
  /// Must match plugins/withAppGroup.js and SongFilesModule.swift (see CLAUDE.md, the App Group).
  static let appGroup = "group.com.fdsimms.tinpan"

  static func file() -> URL? {
    FileManager.default.containerURL(forSecurityApplicationGroupIdentifier: appGroup)?
      .appendingPathComponent("Requests", isDirectory: true)
      .appendingPathComponent("record-idea.txt")
  }

  /// Posted once a request is left, for an app that's already open: opening it then changes nothing
  /// the app would notice, so without this the request would wait until the app next came to the front.
  /// A Darwin notification, since the intent may run in the widget extension's process.
  static let posted = "com.fdsimms.tinpan.record-idea"

  static func leave() {
    guard let url = file() else { return }
    try? FileManager.default.createDirectory(at: url.deletingLastPathComponent(), withIntermediateDirectories: true)
    try? ISO8601DateFormatter().string(from: Date()).write(to: url, atomically: true, encoding: .utf8)
    CFNotificationCenterPostNotification(CFNotificationCenterGetDarwinNotifyCenter(), CFNotificationName(posted as CFString), nil, nil, true)
  }

  /// When the waiting request was made (an ISO date), removing it; nil when there's none.
  static func take() -> String? {
    guard let url = file(), let text = try? String(contentsOf: url, encoding: .utf8) else { return nil }
    try? FileManager.default.removeItem(at: url)
    return text.trimmingCharacters(in: .whitespacesAndNewlines)
  }
}
