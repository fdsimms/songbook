import AVFoundation

/// Which saved settings one plugin is on, and moving it to others: what opening it, a preset, Undo, Redo and a
/// mix version all come down to. Kept apart from Plugins.swift, which needs ExpoModulesCore, so the check
/// (check/PluginSettingsCheck.swift) can run it.
final class PluginSettings {
  private let first: String
  private var applied: String
  private var own: Data?

  /// `file` is the settings file it opens with: an absolute path, empty for how the plugin starts.
  init(_ file: String) {
    first = file
    applied = file
  }

  /// The plugin has just opened, with nothing applied to it yet.
  func begin(_ unit: AUAudioUnit) {
    if !first.isEmpty, let state = try? Self.read(first) { unit.fullState = state }
  }

  /// Applies a settings file when it isn't the one applied already, unless it holds what the plugin itself
  /// last wrote (its own settings, saved and sent back). `unit` is nil while it's still opening.
  func apply(_ file: String, to unit: AUAudioUnit?) {
    guard file != applied else { return }
    guard let unit = unit, !file.isEmpty else {
      applied = file
      return
    }
    // A file that can't be read (iCloud hasn't brought it down yet) is tried again at the next call.
    guard let data = try? Data(contentsOf: URL(fileURLWithPath: file)) else { return }
    applied = file
    if data == own { return }
    if let state = try? PropertyListSerialization.propertyList(from: data, format: nil) as? [String: Any] {
      unit.fullState = state
    }
  }

  /// The plugin's settings were written by `write`, to come back in a file with the song.
  func wrote(_ data: Data) {
    own = data
  }

  static func read(_ path: String) throws -> [String: Any]? {
    let data = try Data(contentsOf: URL(fileURLWithPath: path))
    return try PropertyListSerialization.propertyList(from: data, format: nil) as? [String: Any]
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
