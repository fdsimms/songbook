import AppIntents
import SwiftUI
import WidgetKit

// The widget extension: the Recent songs widget (RecentSongs.swift) and one control, "Record an idea",
// for Control Center, the Lock Screen and the Action button (iOS 18 and later). Pressing it runs RecordIdeaIntent
// (modules/song-files/ios/RecordIdeaIntent.swift, compiled into both this extension and the app),
// which opens Tinpan and starts recording a new idea.
@main
struct TinpanWidgets: WidgetBundle {
  var body: some Widget {
    RecentSongsWidget()
    RecordIdeaControl()
  }
}

struct RecordIdeaControl: ControlWidget {
  static let kind = "com.fdsimms.tinpan.record-idea"

  var body: some ControlWidgetConfiguration {
    StaticControlConfiguration(kind: Self.kind) {
      ControlWidgetButton(action: RecordIdeaIntent()) {
        Label("Record an idea", systemImage: "mic.fill")
      }
    }
    .displayName("Record an idea")
    .description("Opens Tinpan and starts recording a new idea.")
  }
}
