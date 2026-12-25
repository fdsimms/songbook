import AVFoundation

// Moves a plugin between saved settings (PluginSettings.swift) as a preset, Undo, Redo and a mix version do, with
// Apple's delay standing in for another app's plugin, and fails when what it plays with isn't what was asked for.

func checkPluginSettings() -> Bool {
  var passed = true
  func expect(_ what: String, _ got: Double, _ want: Double) {
    let ok = abs(got - want) < 0.001
    print("\(ok ? "ok  " : "FAIL") plugin settings, \(what): a delay of \(String(format: "%.3f", got)) s, meant to be \(String(format: "%.3f", want))")
    if !ok { passed = false }
  }
  do {
    let unit = AVAudioUnitDelay()
    let start = unit.delayTime
    let settings = PluginSettings("")
    settings.begin(unit.auAudioUnit)
    /// Turns its knob, and saves and sends back what it wrote, as closing its controls does.
    func turn(_ time: Double) throws -> String {
      unit.delayTime = time
      let written = try PluginSettings.write(unit.auAudioUnit)
      settings.wrote(written.data)
      settings.apply(written.path, to: unit.auAudioUnit)
      return written.path
    }
    let first = try turn(0.25)
    let second = try turn(0.75)
    expect("just turned", unit.delayTime, 0.75)
    settings.apply(first, to: unit.auAudioUnit)
    expect("Undo", unit.delayTime, 0.25)
    settings.apply(second, to: unit.auAudioUnit)
    expect("Redo", unit.delayTime, 0.75)
    settings.apply(first, to: unit.auAudioUnit)
    settings.apply("", to: unit.auAudioUnit)
    expect("Undo of the first change", unit.delayTime, start)
    settings.apply(first, to: unit.auAudioUnit)
    expect("Redo of the first change", unit.delayTime, 0.25)

    // Opened with a file, then taken back to how it starts.
    let saved = AVAudioUnitDelay()
    let opened = PluginSettings(first)
    opened.begin(saved.auAudioUnit)
    expect("opened with a file", saved.delayTime, 0.25)
    opened.apply("", to: saved.auAudioUnit)
    expect("opened with a file, then none", saved.delayTime, start)

    // Other settings asked for while it was still opening.
    let slow = AVAudioUnitDelay()
    let waiting = PluginSettings(first)
    waiting.apply(second, to: nil)
    waiting.begin(slow.auAudioUnit)
    expect("changed while opening", slow.delayTime, 0.75)

    // A file iCloud brings down only after the plugin has opened.
    let late = (NSTemporaryDirectory() as NSString).appendingPathComponent("plugin-late-\(UUID().uuidString).aupreset")
    let early = AVAudioUnitDelay()
    let missing = PluginSettings(late)
    missing.begin(early.auAudioUnit)
    try FileManager.default.copyItem(atPath: second, toPath: late)
    missing.apply(late, to: early.auAudioUnit)
    expect("a file that arrived late", early.delayTime, 0.75)
    for path in [first, second, late] { try? FileManager.default.removeItem(atPath: path) }
  } catch {
    print("FAIL plugin settings: \(error)")
    passed = false
  }
  return passed
}
