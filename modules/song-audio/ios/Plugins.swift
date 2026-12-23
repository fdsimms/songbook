import AVFoundation
import ExpoModulesCore
import UIKit

/// One effect plugin on a track, from src/core/plugins.ts `nativePlugins`: which Audio Unit (four-character
/// codes), whether it's heard, and its saved settings (an absolute path, empty for how it starts).
struct PluginRecord: Record {
  @Field var id: String = ""
  @Field var type: String = ""
  @Field var subtype: String = ""
  @Field var manufacturer: String = ""
  @Field var on: Bool = true
  @Field var state: String = ""
}

/// One plugin in a track's chain: the Audio Unit once it's open, and a mixer after it that turns what it
/// gives back into the chain's format (a plugin may take or give mono). Off, or not open, it isn't wired in.
final class PluginSlot {
  let id: String
  let component: String
  var on: Bool
  var unit: AVAudioUnit?
  var formats: (input: AVAudioFormat, output: AVAudioFormat)?
  let after = AVAudioMixerNode()
  var opening = true
  var failure: String?
  /// The settings file last applied, and the settings this unit last wrote, so a file it wrote itself
  /// (saved by JS, then sent back by `setMix`) isn't applied over it again.
  var appliedState: String
  var ownState: Data?

  init(_ record: PluginRecord) {
    id = record.id
    component = PluginHost.key(record)
    on = record.on
    appliedState = record.state
  }

  /// Whether it's open with its formats settled, so a reload can wire it in again rather than open it afresh.
  var isOpen: Bool { unit != nil && formats != nil }

  /// Seconds it delays what goes through it, when it's wired in.
  var latency: Double {
    guard on, let unit = unit, formats != nil else { return 0 }
    return max(0, unit.auAudioUnit.latency)
  }
}

/// Finding, opening, saving and showing effect plugins and instruments (Audio Units other apps install). What's offered,
/// the order and what a missing one says are decided in src/core/plugins.ts.
enum PluginHost {
  /// A four-character code as iOS stores it.
  static func code(_ text: String) -> OSType {
    var value: OSType = 0
    // The same encoding `text` reads a code with, so one with a byte past ASCII comes back as it left.
    let bytes = text.data(using: .macOSRoman).map { Array($0) } ?? Array(text.utf8)
    for byte in bytes.prefix(4) { value = (value << 8) | OSType(byte) }
    return value
  }

  static func text(_ code: OSType) -> String {
    let bytes = [24, 16, 8, 0].map { UInt8((code >> OSType($0)) & 0xFF) }
    return String(bytes: bytes, encoding: .macOSRoman) ?? ""
  }

  static func description(_ p: PluginRecord) -> AudioComponentDescription {
    AudioComponentDescription(componentType: code(p.type), componentSubType: code(p.subtype), componentManufacturer: code(p.manufacturer), componentFlags: 0, componentFlagsMask: 0)
  }

  /// Whether it's an instrument a Keys track plays on (`HeldInstrument`) rather than an effect.
  static func isInstrument(_ p: PluginRecord) -> Bool {
    p.type == "aumu"
  }

  static func key(_ p: PluginRecord) -> String {
    "\(p.type)|\(p.subtype)|\(p.manufacturer)"
  }

  /// Other apps' Audio Units are only listed to an app with the Inter-App Audio entitlement (`inter-app-audio`
  /// in app.json): without it iOS lists Apple's and the app's own, and nothing else. Reported by other hosts'
  /// developers, not documented by Apple.
  ///
  /// Every Audio Unit iOS lists, of any type: src/core/plugins.ts `pluginChoices` keeps the effects (plain and
  /// MIDI-controlled), `instrumentChoices` (src/core/instruments.ts) the instruments, and both leave out Apple's.
  /// Asked for with a test and with wildcard descriptions for those types, and the answers merged, so the screen can say how many iOS reported.
  ///
  /// iOS finds other apps' Audio Unit extensions in the background, so the first answer after the app starts
  /// can hold only Apple's and the app's own. When no effect or instrument from another maker is in it, it's asked again
  /// for a few seconds before that's taken as the answer. Unconfirmed without a device: that this is why
  /// GarageBand's plugins weren't listed. The retry costs a short wait when there truly are none.
  static func installed() -> [[String: Any]] {
    var out = collect()
    var waited = 0.0
    while !hasOtherMakersPlugin(out) && waited < 4 {
      Thread.sleep(forTimeInterval: 0.5)
      waited += 0.5
      out = collect()
    }
    return out
  }

  private static func hasOtherMakersPlugin(_ list: [[String: Any]]) -> Bool {
    list.contains { item in
      let type = item["type"] as? String ?? ""
      let maker = item["manufacturer"] as? String ?? ""
      return (type == "aufx" || type == "aumf" || type == "aumu") && maker != "appl" && maker != "Tinp"
    }
  }

  private static func collect() -> [[String: Any]] {
    let manager = AVAudioUnitComponentManager.shared()
    var found = manager.components(passingTest: { _, _ in true })
    for type in [kAudioUnitType_Effect, kAudioUnitType_MusicEffect, kAudioUnitType_MusicDevice] {
      let wildcard = AudioComponentDescription(componentType: type, componentSubType: 0, componentManufacturer: 0, componentFlags: 0, componentFlagsMask: 0)
      found += manager.components(matching: wildcard)
    }
    var seen = Set<String>()
    var out: [[String: Any]] = []
    for c in found {
      let d = c.audioComponentDescription
      let key = "\(text(d.componentType))|\(text(d.componentSubType))|\(text(d.componentManufacturer))"
      if !seen.insert(key).inserted { continue }
      out.append([
        "type": text(d.componentType),
        "subtype": text(d.componentSubType),
        "manufacturer": text(d.componentManufacturer),
        "name": c.name,
        "maker": c.manufacturerName,
      ])
    }
    return out
  }

  static func isInstalled(_ p: PluginRecord) -> Bool {
    !AVAudioUnitComponentManager.shared().components(matching: description(p)).isEmpty
  }

  /// Opens the plugin with its saved settings and calls `done` on the main queue with it, or with why it couldn't be.
  static func open(_ p: PluginRecord, done: @escaping (AVAudioUnit?, String?) -> Void) {
    guard isInstalled(p) else {
      DispatchQueue.main.async { done(nil, "It isn't installed on this device.") }
      return
    }
    // Out of process on iOS whatever the options say: each plugin runs in its own app extension.
    AVAudioUnit.instantiate(with: description(p), options: []) { unit, error in
      DispatchQueue.main.async {
        guard let unit = unit else {
          done(nil, error.map { "It said: \($0.localizedDescription)" } ?? "")
          return
        }
        if !p.state.isEmpty, let state = try? readState(p.state) {
          unit.auAudioUnit.fullState = state
        }
        done(unit, nil)
      }
    }
  }

  /// `open`, waited for: for a mixdown, which runs off the main queue. Gives up after 10 seconds.
  static func openNow(_ p: PluginRecord) -> AVAudioUnit? {
    guard isInstalled(p) else { return nil }
    let waiting = DispatchSemaphore(value: 0)
    var opened: AVAudioUnit?
    // Unconfirmed without a build: which queue iOS calls this on. It isn't the one waiting here (a
    // mixdown's), so waiting can't keep it from being called.
    AVAudioUnit.instantiate(with: description(p), options: []) { unit, _ in
      opened = unit
      waiting.signal()
    }
    guard waiting.wait(timeout: .now() + 10) == .success, let unit = opened else { return nil }
    if !p.state.isEmpty, let state = try? readState(p.state) {
      unit.auAudioUnit.fullState = state
    }
    return unit
  }

  /// Settles the plugin's formats at `rate`: stereo in and out where it takes them, else mono on that side.
  /// Nil when it takes neither, so it's left out rather than wired in a way AVAudioEngine refuses (which
  /// it does by raising an exception Swift can't catch).
  static func formats(for unit: AVAudioUnit, rate: Double) -> (input: AVAudioFormat, output: AVAudioFormat)? {
    let au = unit.auAudioUnit
    guard au.inputBusses.count > 0, au.outputBusses.count > 0 else { return nil }
    func settle(_ bus: AUAudioUnitBus) -> AVAudioFormat? {
      for channels: AVAudioChannelCount in [2, 1] {
        guard let f = AVAudioFormat(standardFormatWithSampleRate: rate, channels: channels) else { continue }
        if (try? bus.setFormat(f)) != nil { return f }
      }
      return nil
    }
    guard let input = settle(au.inputBusses[0]), let output = settle(au.outputBusses[0]) else { return nil }
    return (input, output)
  }

  static func readState(_ path: String) throws -> [String: Any]? {
    let data = try Data(contentsOf: URL(fileURLWithPath: path))
    return try PropertyListSerialization.propertyList(from: data, format: nil) as? [String: Any]
  }

  /// Writes the plugin's settings as it gives them to a new temporary file; returns its path and what was written.
  static func writeState(_ unit: AVAudioUnit) throws -> (path: String, data: Data) {
    let state = unit.auAudioUnit.fullState ?? [:]
    let data = try PropertyListSerialization.data(fromPropertyList: state, format: .binary, options: 0)
    let path = (NSTemporaryDirectory() as NSString).appendingPathComponent("plugin-\(UUID().uuidString).aupreset")
    try data.write(to: URL(fileURLWithPath: path), options: .atomic)
    return (path, data)
  }

  /// The plugin's presets, its maker's first, then any saved in it.
  static func presets(_ unit: AVAudioUnit) -> [AUAudioUnitPreset] {
    let au = unit.auAudioUnit
    return (au.factoryPresets ?? []) + (au.supportsUserPresets ? au.userPresets : [])
  }

  static func details(_ unit: AVAudioUnit) -> [String: Any] {
    [
      "presets": presets(unit).map { $0.name },
      "preset": (unit.auAudioUnit.currentPreset?.name as Any?) ?? NSNull(),
      "hasControls": unit.auAudioUnit.providesUserInterface,
    ]
  }
}

/// The one instrument from another app held open for playing live, asking its presets and showing its controls,
/// so a preset picked or a knob turned is heard on the keys at once. Kept after the keyboard closes, since a
/// large one takes seconds to open; another one opened takes its place. All on the main queue.
final class HeldInstrument {
  private(set) var slot: PluginSlot?
  /// What's being opened, and who's waiting for it.
  private var waiting: [String: [(PluginSlot?, String?) -> Void]] = [:]
  /// The last one asked for, which is the one kept when two were being opened at once.
  private var wanted = ""

  private static func key(_ p: PluginRecord) -> String {
    "\(p.id)|\(PluginHost.key(p))"
  }

  /// The instrument when it's this one.
  func held(_ p: PluginRecord) -> PluginSlot? {
    guard let slot = slot, slot.unit != nil, slot.id == p.id, slot.component == PluginHost.key(p) else { return nil }
    return slot
  }

  /// Calls `done` with the instrument open and on `p`'s settings, or with why it couldn't be opened.
  func open(_ p: PluginRecord, done: @escaping (PluginSlot?, String?) -> Void) {
    let key = Self.key(p)
    wanted = key
    let ready: (PluginSlot?, String?) -> Void = { slot, failure in
      if let slot = slot { TrackChain.applyState(p.state, to: slot) }
      done(slot, failure)
    }
    if let slot = held(p) {
      ready(slot, nil)
      return
    }
    if waiting[key] != nil {
      waiting[key]?.append(ready)
      return
    }
    waiting[key] = [ready]
    PluginHost.open(p) { [weak self] unit, failure in
      guard let self = self else { return }
      var opened: PluginSlot?
      if let unit = unit {
        let slot = PluginSlot(p)
        slot.unit = unit
        slot.opening = false
        opened = slot
        if self.wanted == key { self.slot = slot }
      }
      for call in self.waiting.removeValue(forKey: key) ?? [] { call(opened, failure) }
    }
  }
}

/// The sheet a plugin's own controls are shown in: Play or Stop, its title, a power button, Done, the plugin's
/// view, and a line under it. `closed` is called once, whether Done was tapped or the sheet swiped away.
final class PluginSheet: UIViewController, UIAdaptivePresentationControllerDelegate {
  /// Whether the song is playing, and asking for it to start (true) or stop: the transport is JS's, so the
  /// button only asks, and shows what's happening by checking a few times a second.
  struct Playback {
    let isRunning: () -> Bool
    let ask: (Bool) -> Void
  }

  /// Whether the plugin is on, and asking for it to be switched on (true) or off. Whether it is on is JS's
  /// (the track's plugin list), so the button only asks and shows what it last asked for.
  struct Power {
    let on: Bool
    let ask: (Bool) -> Void
  }

  private let content: UIViewController
  private var closed: (() -> Void)?
  private let playback: Playback
  /// None for an instrument: it's switched off by picking another sound.
  private let power: Power?
  private let note: String
  private var powerOn: Bool
  private var shownRunning: Bool?
  private var timer: Timer?

  init(content: UIViewController, title: String, playback: Playback, power: Power?, note: String, closed: @escaping () -> Void) {
    self.content = content
    self.closed = closed
    self.playback = playback
    self.power = power
    self.note = note
    self.powerOn = power?.on ?? true
    super.init(nibName: nil, bundle: nil)
    navigationItem.title = title
    showPower()
    showPlayback()
  }

  /// Done, with the power button beside it (the first item is the rightmost). Blue while the plugin is on, grey while it's off.
  private func showPower() {
    let done = UIBarButtonItem(barButtonSystemItem: .done, target: self, action: #selector(done))
    guard power != nil else {
      navigationItem.rightBarButtonItem = done
      return
    }
    let item = UIBarButtonItem(image: UIImage(systemName: "power"), style: .plain, target: self, action: #selector(togglePower))
    item.tintColor = powerOn ? .systemBlue : .secondaryLabel
    item.accessibilityLabel = "Plugin"
    item.accessibilityValue = powerOn ? "On" : "Off"
    item.accessibilityTraits = powerOn ? [.button, .selected] : .button
    navigationItem.rightBarButtonItems = [done, item]
  }

  @objc private func togglePower() {
    powerOn.toggle()
    power?.ask(powerOn)
    showPower()
  }

  override func viewWillAppear(_ animated: Bool) {
    super.viewWillAppear(animated)
    timer?.invalidate()
    timer = Timer.scheduledTimer(withTimeInterval: 0.25, repeats: true) { [weak self] _ in self?.showPlayback() }
  }

  override func viewDidDisappear(_ animated: Bool) {
    super.viewDidDisappear(animated)
    timer?.invalidate()
    timer = nil
  }

  /// Play while stopped, Stop while playing or recording; changed only when that changes.
  private func showPlayback() {
    let running = playback.isRunning()
    if running == shownRunning { return }
    shownRunning = running
    let item = UIBarButtonItem(image: UIImage(systemName: running ? "stop.fill" : "play.fill"), style: .plain, target: self, action: #selector(togglePlayback))
    item.accessibilityLabel = running ? "Stop" : "Play"
    navigationItem.leftBarButtonItem = item
  }

  @objc private func togglePlayback() {
    playback.ask(!playback.isRunning())
  }

  required init?(coder: NSCoder) { nil }

  override func viewDidLoad() {
    super.viewDidLoad()
    view.backgroundColor = .systemBackground
    let note = UILabel()
    note.text = self.note
    note.font = .preferredFont(forTextStyle: .footnote)
    note.adjustsFontForContentSizeCategory = true
    note.textColor = .secondaryLabel
    note.textAlignment = .center
    note.numberOfLines = 0
    note.translatesAutoresizingMaskIntoConstraints = false
    addChild(content)
    content.view.translatesAutoresizingMaskIntoConstraints = false
    view.addSubview(content.view)
    view.addSubview(note)
    let guide = view.safeAreaLayoutGuide
    NSLayoutConstraint.activate([
      content.view.topAnchor.constraint(equalTo: guide.topAnchor),
      content.view.leadingAnchor.constraint(equalTo: guide.leadingAnchor),
      content.view.trailingAnchor.constraint(equalTo: guide.trailingAnchor),
      note.topAnchor.constraint(equalTo: content.view.bottomAnchor, constant: 12),
      note.leadingAnchor.constraint(equalTo: guide.leadingAnchor, constant: 20),
      note.trailingAnchor.constraint(equalTo: guide.trailingAnchor, constant: -20),
      note.bottomAnchor.constraint(equalTo: guide.bottomAnchor, constant: -12),
    ])
    content.didMove(toParent: self)
  }

  @objc private func done() {
    dismiss(animated: true) { [weak self] in self?.finish() }
  }

  func presentationControllerDidDismiss(_ presentationController: UIPresentationController) {
    finish()
  }

  private func finish() {
    timer?.invalidate()
    timer = nil
    let call = closed
    closed = nil
    call?()
  }
}

internal final class PluginMissingException: Exception {
  override var reason: String { "It isn't installed on this device." }
}

internal final class PluginFailedException: GenericException<String> {
  override var reason: String { param.isEmpty ? "It couldn't be opened." : param }
}

internal final class NoPluginControlsException: Exception {
  override var reason: String { "It has no controls of its own. Pick one of its presets instead." }
}

internal final class NoPresetException: Exception {
  override var reason: String { "That preset is no longer in the plugin." }
}

internal final class NoScreenException: Exception {
  override var reason: String { "There's nowhere to show its controls right now." }
}
