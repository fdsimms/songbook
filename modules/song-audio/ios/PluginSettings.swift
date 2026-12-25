import AVFoundation

/// Which saved settings one plugin is on, and moving it to others: what opening it, a preset, Undo, Redo and a
/// mix version all come down to. Kept apart from Plugins.swift, which needs ExpoModulesCore, so the check
/// (check/PluginSettingsCheck.swift) can run it.
final class PluginSettings {
  /// The file it was last asked to be on, which it moves to once it has opened.
  private var wanted: String
  /// The file it's on, empty for how it starts; nil until it has opened.
  private var applied: String?
  /// What the plugin itself last wrote, while that's still what it's on.
  private var own: Data?
  /// Its settings as it opened, to go back to when it's asked to be on no file.
  private var start: [String: Any]?

  /// `file` is the settings file it opens with: an absolute path, empty for how the plugin starts.
  init(_ file: String) {
    wanted = file
  }

  /// The plugin has just opened, with nothing applied to it yet. It moves to the file asked for last, which may
  /// have changed while it was opening.
  func begin(_ unit: AUAudioUnit) {
    start = unit.fullState
    applied = ""
    own = nil
    apply(wanted, to: unit)
  }

  /// Applies a settings file when it isn't the one it's on, unless it holds what the plugin itself last
  /// wrote (its own settings, saved and sent back). `unit` is nil while it's still opening.
  func apply(_ file: String, to unit: AUAudioUnit?) {
    wanted = file
    guard let unit = unit, let current = applied, file != current else { return }
    if file.isEmpty {
      // A plugin that gave no settings as it opened has nothing to go back to, and stays as it is.
      if let start = start { unit.fullState = start }
      own = nil
      applied = file
      return
    }
    // A file that can't be read (iCloud hasn't brought it down yet) is tried again at the next call.
    guard let data = try? Data(contentsOf: URL(fileURLWithPath: file)) else { return }
    applied = file
    if data == own { return }
    own = nil
    if let state = try? PropertyListSerialization.propertyList(from: data, format: nil) as? [String: Any] {
      unit.fullState = state
    }
  }

  /// The plugin's settings were written by `write`, to come back in a file with the song.
  func wrote(_ data: Data) {
    own = data
  }

  /// Writes the plugin's settings as it gives them to a new temporary file; returns its path and what was written.
  static func write(_ unit: AUAudioUnit) throws -> (path: String, data: Data) {
    let state = unit.fullState ?? [:]
    let data = try PropertyListSerialization.data(fromPropertyList: state, format: .binary, options: 0)
    let path = (NSTemporaryDirectory() as NSString).appendingPathComponent("plugin-\(UUID().uuidString).aupreset")
    try data.write(to: URL(fileURLWithPath: path), options: .atomic)
    return (path, data)
  }
}
