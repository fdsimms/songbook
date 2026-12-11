import AppIntents

// The app's App Shortcuts: "Record an idea" in Shortcuts, Spotlight, the Action button's Shortcut
// picker and Siri. Has to be compiled into the app target (this module's podspec globs it in), not an
// extension, or the app never shows up in those pickers; unlike RecordIdeaIntent.swift it is not
// copied into the widget extension. A spoken Siri phrase also needs the Siri entitlement and
// NSSiriUsageDescription (app.json).
struct TinpanShortcuts: AppShortcutsProvider {
  static var appShortcuts: [AppShortcut] {
    AppShortcut(
      intent: RecordIdeaIntent(),
      phrases: [
        "Record an idea in \(.applicationName)",
        "Record in \(.applicationName)",
        "New \(.applicationName) idea",
      ],
      shortTitle: "Record an idea",
      systemImageName: "mic.fill"
    )
  }
}
