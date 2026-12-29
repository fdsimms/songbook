import AVFoundation
import CoreMIDI

// Runs the app's own Audio Units (DeEsser.swift, Width.swift, Saturation.swift, Amp.swift, Bitcrusher.swift, TransientShaper.swift, AutoWah.swift, Modulation.swift, TrackLevel.swift, BlendedEffect.swift) in a
// real AVAudioEngine on a Mac and fails when one turned on, wired in and off, or wired in while the
// engine runs, passes no sound; then renders fitted versions through Apple's time-pitch (Stretch.swift)
// and checks them; then joins renders into one file as an album is put together (Join.swift); then plays the live synth (Synth.swift) a note in each voice and fails when it's
// silent while held or still sounding once let go (at the end), and that the sustain pedal holds a note;
// then plays notes through an instrument as another app's is (Instrument.swift), into a file and live, and checks what a plugin is told of the song's tempo (PluginClock.swift);
// then plays drum hits (Hits.swift) and fails when one is late, cut off by the next or doesn't end;
// then reads MIDI (MidiInput.swift) from a source made here, as a keyboard plugged in would send it;
// then changes what plays while it plays, as an edit does (ClipPlayer.swift, Clicks.swift), and fails when a clip that stays stops, the
// one taken away is still heard, or the clicks don't change over; plays a clip cut in pieces (SegmentPlayer.swift) and fails when a sample is missed or heard twice; and passes samples through the ring the live monitor (LiveMonitor.swift) and the guitar (Guitar.swift) share;
// then starts new clips while the song plays, many times over, and fails when one is heard late (NewClipCheck.swift);
// then plays a volume and pan (TrackLevel.swift) and fails when a side of a stereo sound is lost or a change is heard as a step;
// then plays Apple's echo, reverb and distortion as the app mixes them in (BlendedEffect.swift) and fails when one isn't what Apple's own mix plays, or a change of amount is heard as a step;
// then writes a take as the app does (TakeFile) and fails when it loses what's quieter than 16 bits holds;
// then moves a plugin between saved settings as Undo and Redo do (PluginSettingsCheck.swift);
// then takes a song out of a recording of it and a voice (SongRemovalCheck.swift, SongRemovalFileCheck.swift).
// Nothing else runs the Swift, so this is the one check that the units play at all.
// Built and run by run.sh, on the iOS workflow's Mac.

/// The one part of Plugins.swift the units use (that file needs ExpoModulesCore).
enum PluginHost {
  static func code(_ text: String) -> OSType {
    var value: OSType = 0
    for byte in Array(text.utf8).prefix(4) { value = (value << 8) | OSType(byte) }
    return value
  }
}

func rms(_ buffer: AVAudioPCMBuffer) -> Double {
  guard let data = buffer.floatChannelData, buffer.frameLength > 0 else { return 0 }
  var sum = 0.0
  var count = 0
  for ch in 0..<Int(buffer.format.channelCount) {
    for n in 0..<Int(buffer.frameLength) {
      let x = Double(data[ch][n])
      if x.isNaN { return .nan }
      sum += x * x
      count += 1
    }
  }
  return (sum / Double(max(1, count))).squareRoot()
}

/// A 440 Hz tone, a little wider on the left so width has sides to work on.
func tone(_ format: AVAudioFormat) -> AVAudioSourceNode {
  var phase = 0.0
  let step = 2 * Double.pi * 440 / format.sampleRate
  return AVAudioSourceNode(format: format) { _, _, frames, list in
    let buffers = UnsafeMutableAudioBufferListPointer(list)
    for n in 0..<Int(frames) {
      let s = sin(phase)
      phase += step
      for (ch, b) in buffers.enumerated() {
        b.mData?.assumingMemoryBound(to: Float.self)[n] = Float(s * (ch == 0 ? 0.3 : 0.2))
      }
    }
    return noErr
  }
}

struct Case {
  let name: String
  let make: () -> AVAudioUnit
  let set: (AVAudioUnit, Bool) -> Void
}

/// The amp's numbers (`AmpUnit.Value`'s order) for Crunch with every knob in the middle: src/core/amp.ts `nativeAmp`.
let crunch: [Double] = [80, 0.70711, 750, 5, 0.6, 23, 0.3, 80, 6500, 5, 0.2, 130, 0, 620, 0, 0.75, 2400, 0, 0, 75, 0.70711, 115, 3, 1.1, 420, -3, 0.9, 2900, 4, 1.2, 5000, 0.5412, 1.3066, 0.20184]

let cases: [Case] = [
  Case(name: "de-esser", make: { DeEsserUnit.make() }, set: { node, on in
    let tree = node.auAudioUnit.parameterTree
    func put(_ p: DeEsserUnit.Param, _ v: AUValue) { tree?.parameter(withAddress: p.rawValue)?.value = v }
    put(.frequency, 6000); put(.threshold, -10.5); put(.range, 6.5); put(.ratio, 4); put(.attack, 0.001); put(.release, 0.06)
    put(.on, on ? 1 : 0)
  }),
  Case(name: "width", make: { WidthUnit.make() }, set: { WidthUnit.set($0, on: $1, sides: 1.5) }),
  Case(name: "mono", make: { WidthUnit.make() }, set: { WidthUnit.set($0, on: $1, sides: 0) }),
  Case(name: "saturation", make: { SaturationUnit.make() }, set: { SaturationUnit.set($0, on: $1, drive: 3.6) }),
  Case(name: "amp", make: { AmpUnit.make() }, set: { AmpUnit.set($0, on: $1, values: crunch) }),
  Case(name: "auto-wah", make: { AutoWahUnit.make() }, set: { AutoWahUnit.set($0, on: $1, drive: 15, q: 2.35, up: true, mix: 1) }),
  Case(name: "transient shaper", make: { TransientShaperUnit.make() }, set: { TransientShaperUnit.set($0, on: $1, attack: 0.5, sustain: -0.5) }),
  Case(name: "bitcrusher", make: { BitcrusherUnit.make() }, set: { BitcrusherUnit.set($0, on: $1, bits: 6, hold: 3, mix: 1) }),
  Case(name: "chorus", make: { ModulationUnit.make(.chorus) }, set: { ModulationUnit.set($0, on: $1, amount: 0.5, period: 2, option: false) }),
  Case(name: "doubler", make: { ModulationUnit.make(.doubler) }, set: { ModulationUnit.set($0, on: $1, amount: 0.5, period: 0, option: true) }),
  Case(name: "tremolo", make: { ModulationUnit.make(.tremolo) }, set: { ModulationUnit.set($0, on: $1, amount: 0.5, period: 0.5, option: false) }),
  Case(name: "volume and pan", make: { TrackLevelUnit.make() }, set: { TrackLevelUnit.setGain($0, $1 ? 2 : 1); TrackLevelUnit.setPan($0, $1 ? 0.5 : 0) }),
  Case(name: "echo", make: { BlendedEffectUnit.make(.echo) }, set: { BlendedEffectUnit.setMix($0, 50); BlendedEffectUnit.set($0, on: $1) }),
  Case(name: "reverb", make: { BlendedEffectUnit.make(.reverb) }, set: { BlendedEffectUnit.setMix($0, 50); BlendedEffectUnit.set($0, on: $1) }),
  Case(name: "distortion", make: { BlendedEffectUnit.make(.distortion) }, set: { BlendedEffectUnit.load($0, preset: .multiDistortedSquared); BlendedEffectUnit.setMix($0, 50); BlendedEffectUnit.set($0, on: $1) }),
  Case(name: "phaser", make: { ModulationUnit.make(.phaser) }, set: { ModulationUnit.set($0, on: $1, amount: 0.5, period: 2, option: false) }),
]

/// The input a unit of the app's own pulls, or nil for anyone else's. One at a time: as one long expression the compiler gave up on it.
func pulledBy(_ au: AUAudioUnit) -> PulledInput? {
  switch au {
  case let unit as DeEsserUnit: return unit.pulled
  case let unit as WidthUnit: return unit.pulled
  case let unit as SaturationUnit: return unit.pulled
  case let unit as AmpUnit: return unit.pulled
  case let unit as BitcrusherUnit: return unit.pulled
  case let unit as TransientShaperUnit: return unit.pulled
  case let unit as AutoWahUnit: return unit.pulled
  case let unit as ModulationUnit: return unit.pulled
  case let unit as TrackLevelUnit: return unit.pulled
  case let unit as BlendedEffectUnit: return unit.pulled
  default: return nil
  }
}

var lastInfo = ""
final class Counts { var calls = 0; var errors = 0; var frames = 0 }

/// tone -> mixer -> unit -> main mixer, rendered offline for a second. Returns the output's RMS, or a failure.
func render(_ unit: AVAudioUnit, rate: Double, setUp: (AVAudioUnit) -> Void) -> Result<Double, Error> {
  let engine = AVAudioEngine()
  let format = AVAudioFormat(standardFormatWithSampleRate: rate, channels: 2)!
  do {
    try engine.enableManualRenderingMode(.offline, format: format, maximumFrameCount: 4096)
    let source = tone(format)
    let input = AVAudioMixerNode()
    engine.attach(source)
    engine.attach(input)
    engine.attach(unit)
    engine.connect(source, to: input, format: format)
    engine.connect(input, to: unit, format: format)
    engine.connect(unit, to: engine.mainMixerNode, format: format)
    setUp(unit)
    let au = unit.auAudioUnit
    let counts = Counts()
    let token = au.token(byAddingRenderObserver: { flags, _, frames, _ in
      if flags.contains(.unitRenderAction_PostRender) { counts.calls += 1; counts.frames = Int(frames) }
      if flags.contains(.unitRenderAction_PostRenderError) { counts.errors += 1 }
    })
    defer { au.removeRenderObserver(token) }
    try engine.start()
    defer {
      lastInfo += ", renders \(counts.calls), errors \(counts.errors), last frames \(counts.frames), failure \(pulledBy(au)?.failure ?? 0)"
    }
    lastInfo = "allocated \(au.renderResourcesAllocated), max frames \(au.maximumFramesToRender), in \(au.inputBusses[0].format.sampleRate)/\(au.inputBusses[0].format.channelCount), out \(au.outputBusses[0].format.sampleRate)/\(au.outputBusses[0].format.channelCount)"
    let buffer = AVAudioPCMBuffer(pcmFormat: engine.manualRenderingFormat, frameCapacity: engine.manualRenderingMaximumFrameCount)!
    var total = 0.0
    var blocks = 0
    var rendered = 0
    while rendered < Int(rate) {
      let status = try engine.renderOffline(AVAudioFrameCount(min(4096, Int(rate) - rendered)), to: buffer)
      guard status == .success else { throw NSError(domain: "render", code: status.rawValue) }
      rendered += Int(buffer.frameLength)
      let r = rms(buffer)
      if r.isNaN { return .success(.nan) }
      total += r
      blocks += 1
    }
    engine.stop()
    engine.detach(unit)
    return .success(total / Double(max(1, blocks)))
  } catch {
    return .failure(error)
  }
}

/// Calls a unit's render block the way a host does, outside any engine, and says what came back.
func direct(_ au: AUAudioUnit, rate: Double, inPlace: Bool = false) -> String {
  let format = AVAudioFormat(standardFormatWithSampleRate: rate, channels: 2)!
  do {
    try au.inputBusses[0].setFormat(format)
    try au.outputBusses[0].setFormat(format)
    au.maximumFramesToRender = 512
    try au.allocateRenderResources()
  } catch {
    return "allocate failed: \(error)"
  }
  let out = AVAudioPCMBuffer(pcmFormat: format, frameCapacity: 512)!
  out.frameLength = 512
  let list = UnsafeMutableAudioBufferListPointer(out.mutableAudioBufferList)
  if inPlace { for i in 0..<list.count { list[i].mData = nil } }
  var ts = AudioTimeStamp()
  ts.mFlags = .sampleTimeValid
  var flags = AudioUnitRenderActionFlags()
  var pulls = 0
  let status = au.renderBlock(&flags, &ts, 256, 0, out.mutableAudioBufferList) { _, _, frames, _, list in
    pulls += 1
    for b in UnsafeMutableAudioBufferListPointer(list) {
      // As AVAudioEngine does: a buffer too small for the frames asked for is refused.
      guard b.mDataByteSize >= frames * 4, let d = b.mData?.assumingMemoryBound(to: Float.self) else { return kAudio_ParamError }
      for n in 0..<Int(frames) { d[n] = 0.25 }
    }
    return noErr
  }
  var level = 0.0
  if inPlace {
    var sum = 0.0
    for b in list { if let d = b.mData?.assumingMemoryBound(to: Float.self) { for n in 0..<256 { sum += Double(d[n] * d[n]) } } }
    level = (sum / 512).squareRoot()
  } else {
    out.frameLength = 256
    level = rms(out)
  }
  au.deallocateRenderResources()
  return "status \(status), pulls \(pulls), level \(String(format: "%.4f", level))"
}

/// Starts with nothing between the mixer and the main mixer, then wires `unit` in while the engine runs,
/// as `TrackChain.rewire` does when an effect is turned on mid-song. Returns the level after the change.
func switchedOn(_ unit: AVAudioUnit, setUp: (AVAudioUnit) -> Void) -> Result<Double, Error> {
  let engine = AVAudioEngine()
  let format = AVAudioFormat(standardFormatWithSampleRate: 48000, channels: 2)!
  do {
    try engine.enableManualRenderingMode(.offline, format: format, maximumFrameCount: 4096)
    let source = tone(format)
    let input = AVAudioMixerNode()
    engine.attach(source)
    engine.attach(input)
    engine.attach(unit)
    engine.connect(source, to: input, format: format)
    engine.connect(input, to: engine.mainMixerNode, format: format)
    try engine.start()
    let buffer = AVAudioPCMBuffer(pcmFormat: engine.manualRenderingFormat, frameCapacity: 4096)!
    for _ in 0..<4 { _ = try engine.renderOffline(4096, to: buffer) }
    setUp(unit)
    engine.disconnectNodeOutput(input)
    engine.connect(input, to: unit, format: format)
    engine.connect(unit, to: engine.mainMixerNode, format: format)
    var total = 0.0
    for _ in 0..<8 {
      guard try engine.renderOffline(4096, to: buffer) == .success else { throw NSError(domain: "render", code: 0) }
      total += rms(buffer)
    }
    engine.stop()
    return .success(total / 8)
  } catch {
    return .failure(error)
  }
}

var failed = false

// Control: the same graph with Apple's delay (bypassed) where a unit goes, so a failure below is the unit's.
switch render(AVAudioUnitDelay(), rate: 48000, setUp: { ($0 as! AVAudioUnitDelay).bypass = true }) {
case .success(let level): print("control (Apple's delay, bypassed): level \(String(format: "%.4f", level))")
case .failure(let error): print("control failed: \(error)")
}
for c in cases {
  let unit = c.make()
  c.set(unit, false)
  print("direct \(c.name) off: \(direct(unit.auAudioUnit, rate: 48000))")
  c.set(unit, true)
  print("direct \(c.name) on:  \(direct(unit.auAudioUnit, rate: 48000))")
  print("direct \(c.name) on, in place:  \(direct(unit.auAudioUnit, rate: 48000, inPlace: true))")
}

for rate in [48000.0, 44100.0] {
  for c in cases {
    for on in [true, false] {
      let unit = c.make()
      let au = unit.auAudioUnit
      let label = "\(Int(rate)) \(c.name) \(on ? "on " : "off")"
      guard pulledBy(au) != nil else {
        print("FAIL \(label): made as \(type(of: au)), not the app's own class")
        failed = true
        continue
      }
      switch render(unit, rate: rate, setUp: { c.set($0, on) }) {
      case .success(let level):
        let heard = level.isFinite && level > 0.01
        print("\(heard ? "ok  " : "FAIL") \(label): level \(String(format: "%.4f", level)); \(lastInfo)")
        if !heard { failed = true }
      case .failure(let error):
        print("FAIL \(label): \(error)")
        failed = true
      }
    }
  }
}

for c in cases {
  switch switchedOn(c.make(), setUp: { c.set($0, true) }) {
  case .success(let level):
    let heard = level.isFinite && level > 0.01
    print("\(heard ? "ok  " : "FAIL") \(c.name) turned on while playing: level \(String(format: "%.4f", level))")
    if !heard { failed = true }
  case .failure(let error):
    print("FAIL \(c.name) turned on while playing: \(error)")
    failed = true
  }
}

// Effects wired in and out under a player that's already playing (LiveWiring.swift), as `TrackChain.rewire`
// does it. A source node, as above, survives a broken connection; a player goes silent for good.
func playerThroughRewires() throws {
  let engine = AVAudioEngine()
  let format = AVAudioFormat(standardFormatWithSampleRate: 48000, channels: 2)!
  try engine.enableManualRenderingMode(.offline, format: format, maximumFrameCount: 4096)
  let player = AVAudioPlayerNode()
  let input = AVAudioMixerNode(), keep = AVAudioMixerNode(), output = AVAudioMixerNode()
  let trim = AVAudioUnitEQ(numberOfBands: 1), first = AVAudioUnitEQ(numberOfBands: 1), second = AVAudioUnitEQ(numberOfBands: 1)
  for node: AVAudioNode in [player, input, keep, output, trim, first, second] { engine.attach(node) }
  engine.connect(player, to: input, format: format)
  engine.connect(trim, to: output, format: format)
  engine.connect(keep, to: output, fromBus: 0, toBus: output.nextAvailableInputBus, format: format)
  keep.outputVolume = 0
  engine.connect(output, to: engine.mainMixerNode, format: format)
  func wire(_ effects: [AVAudioNode]) {
    LiveWiring.hold(input, on: keep, engine: engine, format: format)
    for node in [first, second] { engine.disconnectNodeOutput(node) }
    let path = effects + [trim]
    for i in 0..<(path.count - 1) { engine.connect(path[i], to: path[i + 1], format: format) }
    LiveWiring.join(input, to: [AVAudioConnectionPoint(node: path[0], bus: 0)], keeping: keep, engine: engine, format: format)
  }
  wire([])
  let loop = AVAudioPCMBuffer(pcmFormat: format, frameCapacity: 48000)!
  loop.frameLength = 48000
  for channel in 0..<2 { for n in 0..<48000 { loop.floatChannelData![channel][n] = 0.25 } }
  try engine.start()
  player.scheduleBuffer(loop, at: nil, options: .loops, completionHandler: nil)
  player.play()
  let buffer = AVAudioPCMBuffer(pcmFormat: engine.manualRenderingFormat, frameCapacity: 4096)!
  let steps: [(String, [AVAudioNode])] = [("an effect on", [first]), ("it off", []), ("two on", [first, second]), ("their order changed", [second, first]), ("both off", [])]
  for _ in 0..<4 { _ = try engine.renderOffline(4096, to: buffer) }
  for (name, effects) in steps {
    wire(effects)
    for _ in 0..<8 { _ = try engine.renderOffline(4096, to: buffer) }
    let level = rms(buffer)
    let heard = level > 0.1
    print("\(heard ? "ok  " : "FAIL") a clip playing, \(name): level \(String(format: "%.4f", level))")
    if !heard { failed = true }
  }
  engine.stop()
}
do { try playerThroughRewires() } catch {
  print("FAIL a clip playing through rewires: \(error)")
  failed = true
}

// An edit made while the song plays (`rearrange`, ClipPlayer.swift): a clip's player wired in and started on a
// running engine, the one it replaces turned down by its gain stage and taken off, and a third that plays on
// through it all. Each is a steady level, so what's heard says who is playing.
func clipsChangedWhilePlaying() throws {
  let engine = AVAudioEngine()
  let format = AVAudioFormat(standardFormatWithSampleRate: 48000, channels: 1)!
  try engine.enableManualRenderingMode(.offline, format: format, maximumFrameCount: 480)
  let mixer = AVAudioMixerNode()
  engine.attach(mixer)
  engine.connect(mixer, to: engine.mainMixerNode, format: format)
  func clip(_ level: Float) -> (AVAudioPlayerNode, AVAudioUnit?) {
    let player = AVAudioPlayerNode()
    engine.attach(player)
    let stage = clipGainStage(1, engine: engine, live: true)
    connectClip(player, through: stage, to: mixer, format: format, engine: engine)
    let buffer = AVAudioPCMBuffer(pcmFormat: format, frameCapacity: 48000)!
    buffer.frameLength = 48000
    for n in 0..<48000 { buffer.floatChannelData![0][n] = level }
    player.scheduleBuffer(buffer, at: nil, options: .loops, completionHandler: nil)
    return (player, stage)
  }
  let stays = clip(0.1), goes = clip(0.2)
  try engine.start()
  stays.0.play()
  goes.0.play()
  let buffer = AVAudioPCMBuffer(pcmFormat: engine.manualRenderingFormat, frameCapacity: 480)!
  /// Each block about when the phone would render it: as fast as the Mac goes, a clip started 0.2 s ahead is asked for its
  /// first samples before it's ready, and is heard late (NewClipCheck.swift measures both).
  func heard(after frames: Int) throws -> Double {
    let began = ProcessInfo.processInfo.systemUptime
    for block in 0..<(frames / 480) {
      let wait = began + Double(block * 480) / 48000 - ProcessInfo.processInfo.systemUptime
      if wait > 0 { Thread.sleep(forTimeInterval: wait) }
      _ = try engine.renderOffline(480, to: buffer)
    }
    return Double(buffer.floatChannelData![0][240])
  }
  func say(_ what: String, _ level: Double, _ wanted: Double) {
    let ok = abs(level - wanted) < 0.01
    print("\(ok ? "ok  " : "FAIL") changed while playing, \(what): level \(String(format: "%.3f", level)), should be \(wanted)")
    if !ok { failed = true }
  }
  say("before", try heard(after: 4800), 0.3)
  let comes = clip(0.4)
  // Two tenths of a second on, as a change is made a little ahead.
  comes.0.play(at: AVAudioTime(sampleTime: engine.manualRenderingSampleTime + 9600, atRate: 48000))
  say("with the new clip waiting", try heard(after: 4800), 0.3)
  ClipLeaving.turn(goes.0, goes.1, level: 1, left: 0.5)
  say("with the old one half gone", try heard(after: 960), 0.2)
  ClipLeaving.turn(goes.0, goes.1, level: 1, left: 0)
  say("with the old one gone", try heard(after: 960), 0.1)
  say("with the new one started", try heard(after: 4800), 0.5)
  ClipLeaving(player: goes.0, stage: goes.1).detach(from: engine)
  say("with the old one taken off", try heard(after: 4800), 0.5)
  engine.stop()
}
do { try clipsChangedWhilePlaying() } catch {
  print("FAIL changed while playing: \(error)")
  failed = true
}

/// Segments that follow on from each other (SegmentPlayer.swift): a clip cut in pieces at places that don't fall on a
/// sample, as a split or a fade (src/core/loop.ts `withFades`) leaves it. Every sample of the recording has to be heard
/// once, and a fade has to go up and down without a hole, or each join is a small click.
///
/// Which frames each plays is `segmentFrames`, held here to the same table src/core/segmentFrames.ts is tested against
/// (tests/core/segmentFrames.test.ts), for a recording six seconds long.
let segmentTable: [(at: Double, offset: Double, length: Double, startAt: Double, rate: Double, first: Int64, count: Int64, when: Int64, skipped: Int64, whole: Int64)] = [
  (0.1237, 0.0711, 0.0917, 0, 48000, 3413, 4401, 5938, 0, 4401),
  (0.2154, 0.1628, 0.0917, 0, 48000, 7814, 4402, 10339, 0, 4402),
  (0.3071, 0.2545, 0.0917, 0, 48000, 12216, 4401, 14741, 0, 4401),
  (0.2154, 0.1628, 0.0917, 0.0417, 48000, 7815, 4401, 8338, 0, 4401),
  (0.1237, 0.0711, 1.1113, 0.7, 48000, 31075, 25680, 0, 27662, 53342),
  (2.00001, 0, 1.5, 0, 44100, 0, 66150, 88200, 0, 66150),
  (2.00001, 0.00002, 1.5, 1.3, 44100, 0, 66150, 30870, 0, 66150),
  (1, 5.5, 2, 0, 48000, 264000, 24000, 48000, 0, 96000),
  (0, 0.33333, 0.33333, 0, 44100, 14700, 14700, 0, 0, 14700),
]

func piecesFollowOn() throws {
  var wrongFrames = 0
  for row in segmentTable {
    let got = segmentFrames(PlayedSegment(at: row.at, offset: row.offset, length: row.length), startAt: row.startAt, rate: row.rate, available: Int64(6 * row.rate))
    if got != SegmentFrames(first: row.first, count: row.count, when: row.when, skipped: row.skipped, whole: row.whole) { wrongFrames += 1 }
  }
  print("\(wrongFrames == 0 ? "ok  " : "FAIL") the frames of \(segmentTable.count) segments are src/core/segmentFrames.ts's: \(wrongFrames) differ")
  if wrongFrames > 0 { failed = true }

  let rate = 48000.0
  let format = AVAudioFormat(standardFormatWithSampleRate: rate, channels: 1)!
  /// A recording whose samples count up from 0 to 0.999 over and over, or stay at `level`.
  func recording(level: Float?) throws -> AVAudioFile {
    let path = (NSTemporaryDirectory() as NSString).appendingPathComponent("pieces-check-\(UUID().uuidString).wav")
    let settings: [String: Any] = [AVFormatIDKey: kAudioFormatLinearPCM, AVSampleRateKey: rate, AVNumberOfChannelsKey: 1, AVLinearPCMBitDepthKey: 32, AVLinearPCMIsFloatKey: true, AVLinearPCMIsBigEndianKey: false, AVLinearPCMIsNonInterleaved: false]
    let frames = Int(6 * rate)
    let buffer = AVAudioPCMBuffer(pcmFormat: format, frameCapacity: AVAudioFrameCount(frames))!
    buffer.frameLength = AVAudioFrameCount(frames)
    for n in 0..<frames { buffer.floatChannelData![0][n] = level ?? Float(n % 1000) / 1000 }
    do {
      let file = try AVAudioFile(forWriting: URL(fileURLWithPath: path), settings: settings, commonFormat: .pcmFormatFloat32, interleaved: false)
      try file.write(from: buffer)
    }
    return try AVAudioFile(forReading: URL(fileURLWithPath: path))
  }
  /// What's heard of `players`' segments from song time `startAt`, for `seconds`.
  func heard(_ players: [[PlayedSegment]], from file: AVAudioFile, startAt: Double, seconds: Double) throws -> [Float] {
    let engine = AVAudioEngine()
    try engine.enableManualRenderingMode(.offline, format: format, maximumFrameCount: 512)
    let faded = FadedPieces()
    var nodes: [AVAudioPlayerNode] = []
    for segments in players {
      let player = AVAudioPlayerNode()
      engine.attach(player)
      engine.connect(player, to: engine.mainMixerNode, format: format)
      for segment in segments { try scheduleSegment(segment, on: player, from: file, startAt: startAt, faded: faded) }
      nodes.append(player)
    }
    try engine.start()
    for player in nodes { player.play() }
    let buffer = AVAudioPCMBuffer(pcmFormat: engine.manualRenderingFormat, frameCapacity: 512)!
    var out: [Float] = []
    while out.count < Int(seconds * rate) {
      guard try engine.renderOffline(512, to: buffer) == .success else { throw NSError(domain: "render", code: 0) }
      out.append(contentsOf: UnsafeBufferPointer(start: buffer.floatChannelData![0], count: Int(buffer.frameLength)))
    }
    engine.stop()
    return out
  }

  // A clip 0.1237 s into the song and 0.0711 s into its recording, cut every 0.0917 s: on one player, as a fade's pieces are, and on one each, as split clips are.
  let counting = try recording(level: nil)
  defer { try? FileManager.default.removeItem(at: counting.url) }
  let cuts = (0..<30).map { k in PlayedSegment(at: 0.1237 + 0.0917 * Double(k), offset: 0.0711 + 0.0917 * Double(k), length: 0.0917) }
  for (what, players) in [("one player", [cuts]), ("a player each", cuts.map { [$0] })] {
    for startAt in [0.0, 0.0417, 0.5003] {
      let out = try heard(players, from: counting, startAt: startAt, seconds: 0.1237 - startAt + 0.0917 * 30)
      // Clear of the first sample and the last.
      let from = max(0, Int((0.1237 - startAt) * rate)) + 4, to = Int((0.1237 - startAt + 0.0917 * 30) * rate) - 4
      var wrong = 0
      for n in from..<to {
        let step = out[n + 1] - out[n]
        if abs(step - 0.001) > 1e-4 && abs(step + 0.999) > 1e-4 { wrong += 1 }
      }
      print("\(wrong == 0 ? "ok  " : "FAIL") a clip in 30 pieces on \(what), played from \(startAt) s: \(wrong) samples that don't follow on")
      if wrong > 0 { failed = true }
    }
  }

  // A fade in over 1.1113 s and out over 1.2007 s, in the eight straight ramps `withFades` cuts each into.
  let steady = try recording(level: 0.5)
  defer { try? FileManager.default.removeItem(at: steady.url) }
  let curve = { (k: Int) in sin(Double(k) / 8 * Double.pi / 2) }
  var fade: [PlayedSegment] = []
  for k in 0..<8 { fade.append(PlayedSegment(at: 0.1237 + 1.1113 / 8 * Double(k), offset: 0.0711 + 1.1113 / 8 * Double(k), length: 1.1113 / 8, gainFrom: curve(k), gainTo: curve(k + 1))) }
  fade.append(PlayedSegment(at: 0.1237 + 1.1113, offset: 0.0711 + 1.1113, length: 0.75))
  for k in 0..<8 { fade.append(PlayedSegment(at: 0.1237 + 1.8613 + 1.2007 / 8 * Double(k), offset: 0.0711 + 1.8613 + 1.2007 / 8 * Double(k), length: 1.2007 / 8, gainFrom: curve(8 - k), gainTo: curve(7 - k))) }
  for startAt in [0.0, 0.0417, 0.7] {
    let out = try heard([fade], from: steady, startAt: startAt, seconds: 3.4 - startAt)
    // At its steepest the fade moves 0.000018 a sample. Playback from partway in starts at the fade's level there.
    let from = max(0, Int((0.1237 - startAt) * rate)) + 4
    var worst: Float = 0
    for n in from..<(out.count - 1) { worst = max(worst, abs(out[n + 1] - out[n])) }
    print("\(worst < 0.0002 ? "ok  " : "FAIL") a fade in and out, played from \(startAt) s: the largest step between samples is \(worst)")
    if worst >= 0.0002 { failed = true }
  }
}
do { try piecesFollowOn() } catch {
  print("FAIL pieces that follow on: \(error)")
  failed = true
}

/// A track's volume and pan (TrackLevel.swift): what each side of a sound is heard as at a pan, held to the same table
/// src/core/trackLevel.ts is tested against (tests/core/trackLevel.test.ts).
let panTable: [(pan: Double, left: Double, right: Double, outLeft: Double, outRight: Double)] = [
  (-1, 0.8, 0, 0.4, 0),
  (-1, 0, 0.8, 0.4, 0),
  (-0.5, 0.6, 0.2, 0.5, 0.1),
  (0, 0.6, 0.2, 0.6, 0.2),
  (0.25, 0.8, 0, 0.6, 0.1),
  (0.5, 0.5, 0.5, 0.25, 0.5),
  (0.5, 0.6, 0.2, 0.3, 0.3),
  (1, 0.8, 0, 0, 0.4),
  (1, 0, 0.8, 0, 0.4),
  (1, 0.6, 0.6, 0, 0.6),
]

/// What's in `x` above 4 kHz, in dB: the steps' own sound, when the tone under them is low.
func above4k(_ x: [Double], rate: Double) -> Double {
  var y = x
  let w = 2 * Double.pi * 4000 / rate, a = sin(w) / (2 * 0.7071), c = cos(w)
  let b0 = (1 + c) / 2, b1 = -(1 + c), a0 = 1 + a, a1 = -2 * c, a2 = 1 - a
  for _ in 0..<4 {
    var x1 = 0.0, x2 = 0.0, y1 = 0.0, y2 = 0.0
    for n in 0..<y.count {
      let v = (b0 * y[n] + b1 * x1 + b0 * x2 - a1 * y1 - a2 * y2) / a0
      x2 = x1
      x1 = y[n]
      y2 = y1
      y1 = v
      y[n] = v
    }
  }
  let kept = y.dropFirst(Int(rate / 10))
  return 20 * log10(max(1e-9, (kept.reduce(0) { $0 + $1 * $1 } / Double(max(1, kept.count))).squareRoot()))
}

func volumeAndPan() throws {
  let rate = 48000.0
  /// What's heard of `sound` (left and right at each sample) through a unit, rendered 480 samples at a time, as often as a line moves it.
  func heard(channels: AVAudioChannelCount = 2, glide: Double = TrackLevelKernel.glide, frames: Int, sound: @escaping (Int) -> (Double, Double), move: (AVAudioUnit, Int) -> Void) throws -> ([Double], [Double]) {
    let engine = AVAudioEngine()
    let format = AVAudioFormat(standardFormatWithSampleRate: rate, channels: channels)!
    try engine.enableManualRenderingMode(.offline, format: format, maximumFrameCount: 480)
    var at = 0
    let source = AVAudioSourceNode(format: format) { _, _, count, list in
      let sides = UnsafeMutableAudioBufferListPointer(list)
      for n in 0..<Int(count) {
        let (l, r) = sound(at)
        at += 1
        for (ch, side) in sides.enumerated() { side.mData?.assumingMemoryBound(to: Float.self)[n] = Float(ch == 0 ? l : r) }
      }
      return noErr
    }
    let unit = TrackLevelUnit.make(glide: glide)
    let output = AVAudioMixerNode()
    engine.attach(source)
    engine.attach(unit)
    engine.attach(output)
    engine.connect(source, to: unit, format: format)
    engine.connect(unit, to: output, format: format)
    engine.connect(output, to: engine.mainMixerNode, format: format)
    move(unit, 0)
    try engine.start()
    defer { engine.stop() }
    let buffer = AVAudioPCMBuffer(pcmFormat: engine.manualRenderingFormat, frameCapacity: 480)!
    var l: [Double] = [], r: [Double] = []
    while l.count < frames {
      move(unit, l.count)
      guard try engine.renderOffline(480, to: buffer) == .success else { throw NSError(domain: "render", code: 0) }
      for n in 0..<Int(buffer.frameLength) {
        l.append(Double(buffer.floatChannelData![0][n]))
        r.append(Double(buffer.floatChannelData![Int(channels) - 1][n]))
      }
    }
    return (l, r)
  }
  func say(_ ok: Bool, _ what: String) {
    print("\(ok ? "ok  " : "FAIL") \(what)")
    if !ok { failed = true }
  }
  for row in panTable {
    let (l, r) = try heard(frames: 2400, sound: { _ in (row.left, row.right) }, move: { unit, _ in TrackLevelUnit.setPan(unit, row.pan) })
    say(abs(l[2399] - row.outLeft) < 1e-4 && abs(r[2399] - row.outRight) < 1e-4, "pan \(row.pan) of \(row.left) and \(row.right): \(String(format: "%.4f and %.4f", l[2399], r[2399])), should be \(row.outLeft) and \(row.outRight)")
  }
  for channels in [AVAudioChannelCount(1), 2] {
    // Up past 0 dB at once, and down to nothing: a glide each time, and exactly there after it.
    for (name, glide) in [("a track's", TrackLevelKernel.glide), ("a clip's", TrackLevelKernel.clipGlide)] {
      let (l, _) = try heard(channels: channels, glide: glide, frames: 14400, sound: { _ in (0.25, 0.25) }, move: { unit, done in TrackLevelUnit.setGain(unit, done < 4800 ? 1 : done < 9600 ? 3 : 0) })
      let largest = zip(l, l.dropFirst()).map { abs($1 - $0) }.max() ?? 1
      let steepest = 0.75 / (glide * rate)
      say(abs(l[4799] - 0.25) < 1e-4 && abs(l[9599] - 0.75) < 1e-4 && l[14399] == 0 && largest < steepest * 1.05, "\(name) volume, \(channels) channel\(channels == 1 ? "" : "s"), to 3 times and to nothing: \(String(format: "%.4f, %.4f, %.4f", l[4799], l[9599], l[14399])), largest step \(String(format: "%.6f", largest))")
    }
  }
  // A line up and down across 0 dB, and a pan from side to side, twice a second under a low tone.
  let low: (Int) -> (Double, Double) = { n in let s = 0.25 * sin(2 * Double.pi * 220 * Double(n) / rate); return (s, s) }
  let volume = try heard(frames: 96000, sound: low) { unit, done in TrackLevelUnit.setGain(unit, pow(10, 9 * sin(4 * Double.pi * Double(done) / rate) / 20)) }
  let pan = try heard(frames: 96000, sound: low) { unit, done in TrackLevelUnit.setPan(unit, sin(4 * Double.pi * Double(done) / rate)) }
  for (name, sound) in [("a volume line across 0 dB", volume.0), ("a pan line", pan.0)] {
    let buzz = above4k(sound, rate: rate)
    say(buzz < -90, "\(name) under a 220 Hz tone: \(String(format: "%.1f", buzz)) dB above 4 kHz, should be under -90")
  }
}
do { try volumeAndPan() } catch {
  print("FAIL volume and pan: \(error)")
  failed = true
}

// Apple's echo, reverb and distortion with the app's own mix (BlendedEffect.swift): the same sound as Apple's mix at a
// steady amount, and no step when the amount changes, which Apple's makes however it's asked (issue 458).
func effectAmounts() throws {
  let rate = 48000.0
  let format = AVAudioFormat(standardFormatWithSampleRate: rate, channels: 2)!
  /// What's heard on the left of `sound` through a unit, rendered 480 samples at a time, as often as a line moves it.
  func heard(_ unit: AVAudioUnit, frames: Int, sound: @escaping (Int) -> Double, move: (Int) -> Void) throws -> [Double] {
    let engine = AVAudioEngine()
    try engine.enableManualRenderingMode(.offline, format: format, maximumFrameCount: 480)
    var at = 0
    let source = AVAudioSourceNode(format: format) { _, _, count, list in
      for n in 0..<Int(count) {
        let s = Float(sound(at))
        at += 1
        for side in UnsafeMutableAudioBufferListPointer(list) { side.mData?.assumingMemoryBound(to: Float.self)[n] = s }
      }
      return noErr
    }
    engine.attach(source)
    engine.attach(unit)
    engine.connect(source, to: unit, format: format)
    engine.connect(unit, to: engine.mainMixerNode, format: format)
    move(0)
    try engine.start()
    defer { engine.stop() }
    let buffer = AVAudioPCMBuffer(pcmFormat: engine.manualRenderingFormat, frameCapacity: 480)!
    var out: [Double] = []
    while out.count < frames {
      move(out.count)
      guard try engine.renderOffline(480, to: buffer) == .success else { throw NSError(domain: "render", code: 0) }
      for n in 0..<Int(buffer.frameLength) { out.append(Double(buffer.floatChannelData![0][n])) }
    }
    return out
  }
  func say(_ ok: Bool, _ what: String) {
    print("\(ok ? "ok  " : "FAIL") \(what)")
    if !ok { failed = true }
  }
  func db(_ x: [Double]) -> Double { 20 * log10(max(1e-9, (x.reduce(0) { $0 + $1 * $1 } / Double(max(1, x.count))).squareRoot())) }
  func largestStep(_ x: [Double]) -> Double { zip(x, x.dropFirst()).map { abs($1 - $0) }.max() ?? 1 }
  func text(_ x: Double) -> String { String(format: "%.1f", x) }
  /// Noise, the same every time.
  let noise: (Int) -> Double = { n in
    var x = UInt64(n &+ 1) &* 0x9E3779B97F4A7C15
    x ^= x >> 30; x = x &* 0xBF58476D1CE4E5B9; x ^= x >> 27; x = x &* 0x94D049BB133111EB; x ^= x >> 31
    return (Double(x % 1_000_000) / 1_000_000 - 0.5) * 0.5
  }
  let low: (Int) -> Double = { 0.25 * sin(2 * Double.pi * 220 * Double($0) / rate) }

  /// Apple's own set as a track sets it, and the app's set the same.
  struct Pair {
    let name: String
    let kind: BlendedEffectUnit.Kind
    let apples: () -> AVAudioUnitEffect
    let ours: () -> AVAudioUnit
  }
  let echo: [(AudioUnitParameterID, Double)] = [(1, 0.05), (2, 40), (3, 9000)]
  let reverb: [(AudioUnitParameterID, Double)] = [(3, 1), (2, 0.008), (3, 0.05), (4, 1.5), (5, 0.8)]
  func plain(_ subType: OSType, _ settings: [(AudioUnitParameterID, Double)]) -> AVAudioUnitEffect {
    let unit = AVAudioUnitEffect(audioComponentDescription: AudioComponentDescription(componentType: kAudioUnitType_Effect, componentSubType: subType, componentManufacturer: kAudioUnitManufacturer_Apple, componentFlags: 0, componentFlagsMask: 0))
    for (id, value) in settings { AudioUnitSetParameter(unit.audioUnit, id, kAudioUnitScope_Global, 0, AudioUnitParameterValue(value), 0) }
    return unit
  }
  func own(_ kind: BlendedEffectUnit.Kind, _ settings: [(AudioUnitParameterID, Double)]) -> AVAudioUnit {
    let unit = BlendedEffectUnit.make(kind)
    for (id, value) in settings { BlendedEffectUnit.set(unit, id, value) }
    return unit
  }
  func distortion(_ name: String, _ preset: AVAudioUnitDistortionPreset) -> Pair {
    Pair(name: "distortion (\(name))", kind: .distortion, apples: {
      let unit = AVAudioUnitDistortion()
      unit.loadFactoryPreset(preset)
      return unit
    }, ours: {
      let unit = BlendedEffectUnit.make(.distortion)
      BlendedEffectUnit.load(unit, preset: preset)
      return unit
    })
  }
  let pairs = [
    Pair(name: "echo", kind: .echo, apples: { plain(kAudioUnitSubType_Delay, echo) }, ours: { own(.echo, echo) }),
    Pair(name: "reverb", kind: .reverb, apples: { plain(kAudioUnitSubType_Reverb2, reverb) }, ours: { own(.reverb, reverb) }),
    distortion("squared", .multiDistortedSquared), distortion("cubed", .multiDistortedCubed), distortion("radio", .speechRadioTower), distortion("tight echo", .multiEchoTight1), distortion("bit brush", .drumsBitBrush),
  ]
  for pair in pairs {
    for percent in [0.0, 10, 50, 100] {
      let apples = pair.apples()
      AudioUnitSetParameter(apples.audioUnit, pair.kind.mix, kAudioUnitScope_Global, 0, AudioUnitParameterValue(percent), 0)
      let was = try heard(apples, frames: 48000, sound: noise) { _ in }
      let ours = pair.ours()
      BlendedEffectUnit.setMix(ours, percent)
      BlendedEffectUnit.set(ours, on: true)
      let now = try heard(ours, frames: 48000, sound: noise) { _ in }
      let apart = db(zip(was, now).map { $0 - $1 }) - db(was)
      say(apart < -80, "\(pair.name) at \(Int(percent))%: \(text(apart)) dB from Apple's own mix, should be under -80; level \(text(db(now))) and \(text(db(was))), failure \((ours.auAudioUnit as? BlendedEffectUnit)?.failure ?? -1)")
    }
    // Off, on, off, on: the sound going in while off.
    let switching = pair.ours()
    BlendedEffectUnit.setMix(switching, 60)
    let steady = try heard(switching, frames: 57600, sound: { _ in 0.25 }) { done in BlendedEffectUnit.set(switching, on: (done / 14400) % 2 == 1) }
    let off = (steady[0..<14400] + steady[(28800 + 960)..<43200]).allSatisfy { abs($0 - 0.25) < 1e-6 }
    say(off, "\(pair.name) off: the sound going in, as it is")
  }
  for pair in pairs.prefix(4) {
    // Not the kinds that crush the sound, which are above 4 kHz however still they are.
    let still = pair.ours()
    BlendedEffectUnit.setMix(still, 50)
    BlendedEffectUnit.set(still, on: true)
    let quiet = above4k(try heard(still, frames: 96000, sound: low) { _ in }, rate: rate)
    let moving = pair.ours()
    BlendedEffectUnit.set(moving, on: true)
    let buzz = above4k(try heard(moving, frames: 96000, sound: low) { done in BlendedEffectUnit.setMix(moving, 30 + 25 * sin(4 * Double.pi * Double(done) / rate)) }, rate: rate)
    say(buzz < max(-90, quiet + 6), "\(pair.name), its amount moving twice a second under a 220 Hz tone: \(text(buzz)) dB above 4 kHz, should be under -90 or what it makes held still (\(text(quiet)))")
  }
  // From a tenth to six tenths at once, at the top of a slow wave (a steady sound comes out of a distortion as nothing). Apple's own makes the same change, to show the step this would catch.
  let slow: (Int) -> Double = { 0.25 * cos(2 * Double.pi * 20 * Double($0 - 72000) / rate) }
  for pair in pairs.prefix(4) {
    let ours = pair.ours()
    BlendedEffectUnit.set(ours, on: true)
    let glided = try heard(ours, frames: 96000, sound: slow) { done in BlendedEffectUnit.setMix(ours, done < 72000 ? 10 : 60) }
    let apples = pair.apples()
    let jumped = try heard(apples, frames: 96000, sound: slow) { done in AudioUnitSetParameter(apples.audioUnit, pair.kind.mix, kAudioUnitScope_Global, 0, done < 72000 ? 10 : 60, 0) }
    let step = largestStep(Array(glided[71900..<73000])), was = largestStep(Array(jumped[71900..<73000]))
    // How loud a turn of the wave gets, before the change and once it's done.
    let before = glided[69000..<71400].map(abs).max() ?? 0, after = glided[90000..<92400].map(abs).max() ?? 0
    let level = { (x: Double) in String(format: "%.4f", x) }
    say(step < 0.005 && abs(after - before) > 0.005, "\(pair.name) from 10% to 60% at once: the largest step between samples is \(level(step)), should be under 0.005 (Apple's own mix: \(level(was))); level \(level(before)) to \(level(after)), should change")
  }
}
do { try effectAmounts() } catch {
  print("FAIL effect amounts: \(error)")
  failed = true
}

// The metronome's clicks changed while they play (Clicks.swift): four a second, then two of its own later on.
func clicksChangedWhilePlaying() throws {
  let engine = AVAudioEngine()
  let format = AVAudioFormat(standardFormatWithSampleRate: 48000, channels: 1)!
  try engine.enableManualRenderingMode(.offline, format: format, maximumFrameCount: 480)
  let clicks = ClickTrack()
  clicks.prepare(engine: engine, into: engine.mainMixerNode, rate: 48000)
  try engine.start()
  let buffer = AVAudioPCMBuffer(pcmFormat: engine.manualRenderingFormat, frameCapacity: 480)!
  var samples: [Float] = []
  func render(to seconds: Double) throws {
    while Double(samples.count) < seconds * 48000 {
      _ = try engine.renderOffline(480, to: buffer)
      for n in 0..<Int(buffer.frameLength) { samples.append(buffer.floatChannelData![0][n]) }
    }
  }
  clicks.start((0..<8).map { Click(time: Double($0) * 0.25, accent: $0 % 4 == 0, medium: false) }, from: 0, at: AVAudioTime(sampleTime: 0, atRate: 48000))
  try render(to: 0.3)
  let host = AVAudioTime.seconds(forHostTime: mach_absolute_time()) + 0.05
  clicks.change(to: [0.25, 0.6, 0.9].map { Click(time: $0, accent: false, medium: false) }, from: 0.4, at: AVAudioTime(sampleTime: 19200, atRate: 48000), host: host)
  try render(to: 0.4)
  // Past the moment on the host clock, which is what the old clicks go quiet by.
  RunLoop.main.run(until: Date(timeIntervalSinceNow: 0.2))
  try render(to: 1.2)
  for (time, wanted) in [(0.0, true), (0.25, true), (0.5, false), (0.6, true), (0.75, false), (0.9, true), (1.0, false)] {
    let from = Int(time * 48000)
    let peak = samples[from..<(from + 1920)].map(abs).max() ?? 0
    let ok = (peak > 0.1) == wanted && (wanted || peak < 0.001)
    print("\(ok ? "ok  " : "FAIL") clicks changed while playing, at \(time) s: peak \(String(format: "%.3f", peak)), \(wanted ? "a click" : "none") expected")
    if !ok { failed = true }
  }
  engine.stop()
}
do { try clicksChangedWhilePlaying() } catch {
  print("FAIL clicks changed while playing: \(error)")
  failed = true
}

// The live monitor's ring (LiveMonitor.swift): what goes in comes out in order, silent before there's a buffer and once it runs dry, and caught up when it falls behind.
do {
  let ring = MonitorRing(channels: 1, size: 2048, most: 512)
  var next: Float = 1
  func write(_ frames: Int) {
    let samples = (0..<frames).map { next + Float($0) }
    next += Float(frames)
    samples.withUnsafeBufferPointer { from in ring.write(frames) { _ in from.baseAddress } }
  }
  func read(_ frames: Int) -> [Float] {
    var out = [Float](repeating: -1, count: frames)
    out.withUnsafeMutableBufferPointer { to in ring.read(frames) { _ in to.baseAddress } }
    return out
  }
  func say(_ what: String, _ ok: Bool) {
    print("\(ok ? "ok  " : "FAIL") live monitor, \(what)")
    if !ok { failed = true }
  }
  say("silent before anything is sung", read(256).allSatisfy { $0 == 0 })
  write(128)
  say("silent until there's a whole buffer", read(256).allSatisfy { $0 == 0 })
  write(128)
  let first = read(256)
  say("then plays it from the start", first.first == 1 && first.last == 256)
  var inOrder = true
  var last: Float = 256
  for _ in 0..<40 {
    write(256)
    for v in read(256) {
      if v != last + 1 { inOrder = false }
      last = v
    }
  }
  say("and goes on in order round the ring", inOrder)
  for _ in 0..<6 { write(256) }
  let caught = read(256)
  say("catches up when it falls behind", caught.last == next - 1)
  say("silent once it runs dry", read(256).allSatisfy { $0 == 0 })
}

// The same ring kept as short as the guitar's (Guitar.swift), which takes one of an interface's inputs across it. Two of the
// microphone's buffers can come before the speaker asks for one, and nothing may be dropped then; it's never further behind than that.
do {
  let ring = MonitorRing(channels: 1, most: 256)
  var next: Float = 1
  var last: Float = 0
  var inOrder = true
  func write(_ frames: Int) {
    let samples = (0..<frames).map { next + Float($0) }
    next += Float(frames)
    samples.withUnsafeBufferPointer { from in ring.write(frames) { _ in from.baseAddress } }
  }
  func read(_ frames: Int) {
    var out = [Float](repeating: -1, count: frames)
    out.withUnsafeMutableBufferPointer { to in ring.read(frames) { _ in to.baseAddress } }
    for v in out {
      if v != last + 1 { inOrder = false }
      last = v
    }
  }
  for frames in [128, 256, 512] {
    for _ in 0..<20 {
      write(frames)
      read(frames)
      write(frames)
      write(frames)
      read(frames)
      read(frames)
    }
  }
  print("\(inOrder ? "ok  " : "FAIL") guitar, one input of several, nothing dropped when two buffers come at once")
  if !inOrder { failed = true }
  for _ in 0..<6 { write(128) }
  var out = [Float](repeating: -1, count: 128)
  out.withUnsafeMutableBufferPointer { to in ring.read(128) { _ in to.baseAddress } }
  let caught = out.last == next - 1
  print("\(caught ? "ok  " : "FAIL") guitar, one input of several, catches up when it falls behind")
  if !caught { failed = true }
}

// A fitted version (Stretch.swift): a 440 Hz tone that starts 0.25 s into a recording written as the app
// writes one (TakeFile), rendered through the time-pitch. Fails when the result isn't as long as asked,
// when the tone doesn't start where it should (the time-pitch's delay not cut off), or when it isn't at
// the pitch asked for.

/// A recording of `seconds`, silent for its first `silence`, then a 440 Hz tone, in `channels` channels.
func toneFile(channels: Int, rate: Double, seconds: Double, silence: Double) throws -> String {
  let made = try TakeFile.create(prefix: "check", rate: rate, channels: channels)
  let format = AVAudioFormat(standardFormatWithSampleRate: rate, channels: AVAudioChannelCount(channels))!
  let frames = Int(seconds * rate)
  let buffer = AVAudioPCMBuffer(pcmFormat: format, frameCapacity: AVAudioFrameCount(frames))!
  buffer.frameLength = AVAudioFrameCount(frames)
  for ch in 0..<channels {
    for n in 0..<frames {
      let t = Double(n) / rate
      buffer.floatChannelData![ch][n] = t < silence ? 0 : Float(0.4 * sin(2 * Double.pi * 440 * (t - silence)))
    }
  }
  try made.file.write(from: buffer)
  return made.path
}

for (channels, rate, cents) in [(1, 0.8, 0.0), (1, 1.25, 0.0), (1, 1.0, 200.0), (2, 0.92, -300.0), (2, 1.04, 100.0)] {
  let fileRate = 44100.0
  let label = "stretch \(channels == 2 ? "stereo" : "mono") rate \(rate) cents \(Int(cents))"
  do {
    let silence = 0.25
    let path = try toneFile(channels: channels, rate: fileRate, seconds: 2, silence: silence)
    defer { try? FileManager.default.removeItem(atPath: path) }
    // The clip is 1.75 s from 0.05 s in, so the tone starts 0.2 s into the clip.
    let from = 0.05, length = 1.75
    let outLength = length / rate
    var samples: [Float] = []
    var outChannels = 0
    try Stretch.render(path: path, from: from, length: length, rate: rate, cents: cents, outLength: outLength) { buffer in
      outChannels = Int(buffer.format.channelCount)
      let d = buffer.floatChannelData![0]
      samples.append(contentsOf: UnsafeBufferPointer(start: d, count: Int(buffer.frameLength)))
    }
    let wantFrames = Int((outLength * fileRate).rounded())
    let onset = samples.firstIndex(where: { abs($0) > 0.05 }).map { Double($0) / fileRate } ?? -1
    let wantOnset = (silence - from) / rate
    // Rising zero crossings over the steady middle of the tone.
    let a = Int((wantOnset + 0.2) * fileRate), b = samples.count - Int(0.2 * fileRate)
    var rises = 0
    if a < b { for n in (a + 1)..<b where samples[n - 1] < 0 && samples[n] >= 0 { rises += 1 } }
    let pitch = a < b ? Double(rises) / (Double(b - a) / fileRate) : 0
    let wantPitch = 440 * pow(2, cents / 1200)
    let lengthOk = abs(samples.count - wantFrames) <= 1
    // A time-pitch fades each sound in over its window, so the start is placed to within 30 ms.
    let onsetOk = abs(onset - wantOnset) < 0.03
    let pitchOk = abs(pitch - wantPitch) / wantPitch < 0.02
    let channelsOk = outChannels == channels
    let ok = lengthOk && onsetOk && pitchOk && channelsOk
    print("\(ok ? "ok  " : "FAIL") \(label): frames \(samples.count) of \(wantFrames), channels \(outChannels), tone starts at \(String(format: "%.4f", onset)) s (want \(String(format: "%.4f", wantOnset))), pitch \(String(format: "%.1f", pitch)) Hz (want \(String(format: "%.1f", wantPitch)))")
    if !ok { failed = true }
  } catch {
    print("FAIL \(label): \(error)")
    failed = true
  }
}

// The live synth (Synth.swift): wired in through `LiveKeys` as the app does, sent a note by MIDI, rendered
// offline. Each voice must sound while the note is held and fall silent after its release.

/// RMS of `seconds` rendered offline.
func renderFor(_ engine: AVAudioEngine, _ seconds: Double, rate: Double) throws -> (mean: Double, last: Double) {
  let buffer = AVAudioPCMBuffer(pcmFormat: engine.manualRenderingFormat, frameCapacity: engine.manualRenderingMaximumFrameCount)!
  var rendered = 0
  var total = 0.0
  var blocks = 0
  var last = 0.0
  let want = Int(seconds * rate)
  while rendered < want {
    let status = try engine.renderOffline(AVAudioFrameCount(min(1024, want - rendered)), to: buffer)
    guard status == .success else { throw NSError(domain: "render", code: status.rawValue) }
    rendered += Int(buffer.frameLength)
    last = rms(buffer)
    total += last
    blocks += 1
  }
  return (total / Double(max(1, blocks)), last)
}

for rate in [48000.0, 44100.0] {
  for (program, name) in ["bright", "hollow", "soft", "warm", "organ", "electricPiano", "piano", "noiseUp", "noiseDown"].enumerated() {
    let label = "\(Int(rate)) synth \(name)"
    let engine = AVAudioEngine()
    let format = AVAudioFormat(standardFormatWithSampleRate: rate, channels: 2)!
    do {
      try engine.enableManualRenderingMode(.offline, format: format, maximumFrameCount: 4096)
      let keys = LiveKeys()
      keys.arm(trackId: "t", voice: program, instrument: nil, clock: PluginClock(), engine: engine, destination: engine.mainMixerNode)
      guard keys.unit?.auAudioUnit is SynthUnit else {
        print("FAIL \(label): made as \(type(of: keys.unit?.auAudioUnit)), not the app's own class")
        failed = true
        continue
      }
      try engine.start()
      _ = try renderFor(engine, 0.05, rate: rate)
      keys.note(0x90, 60, 100)
      let early = try renderFor(engine, 0.1, rate: rate)
      let held = try renderFor(engine, 0.5, rate: rate)
      keys.note(0x80, 60, 0)
      let after = try renderFor(engine, 1.0, rate: rate)
      // A sweep up starts dark and quiet, and swells.
      let heard = held.mean.isFinite && held.mean > (name == "noiseUp" ? 0.004 : 0.01)
      let quiet = after.last.isFinite && after.last < 0.0005
      // Only Warm swells in: any other voice that does is being played as Warm (Organ was, while `LiveKeys` held
      // the voice to the first four).
      let swells = early.mean < 0.5 * held.mean
      let own = name == "noiseUp" || swells == (name == "warm")
      print("\(heard && quiet && own ? "ok  " : "FAIL") \(label): \(swells ? "swells" : "starts at once"), held \(String(format: "%.4f", held.mean)), after release \(String(format: "%.5f", after.last))")
      if !(heard && quiet && own) { failed = true }
      engine.stop()
      keys.disarm(engine: engine)
    } catch {
      print("FAIL \(label): \(error)")
      failed = true
    }
  }
}

// Struck.swift against src/core/struck.ts: samples that made there (tests/core/struck.test.ts checks this table),
// asked for in blocks as the engine does.
let struckSamples: [(piano: Bool, pitch: Int, velocity: Double, rate: Double, sample: Int, value: Double)] = [
  (false, 60, 100, 48000, 700, -1.06240525),
  (false, 60, 100, 48000, 9001, 0.56569941),
  (false, 60, 100, 48000, 60000, 0.11948868),
  (false, 36, 45, 44100, 700, 0.36280698),
  (false, 36, 45, 44100, 9001, 0.62767166),
  (false, 36, 45, 44100, 60000, -0.06029670),
  (false, 91, 127, 44100, 700, -0.84577839),
  (false, 91, 127, 44100, 9001, 0.26991659),
  (false, 91, 127, 44100, 60000, 0.16950744),
  (true, 60, 100, 48000, 700, -1.22067419),
  (true, 60, 100, 48000, 9001, 0.88153914),
  (true, 60, 100, 48000, 60000, 0.13457579),
  (true, 36, 45, 44100, 700, 1.04835848),
  (true, 36, 45, 44100, 9001, 0.51148506),
  (true, 36, 45, 44100, 60000, 0.25009037),
  (true, 91, 127, 44100, 700, -2.01909320),
  (true, 91, 127, 44100, 9001, 0.20640523),
  (true, 91, 127, 44100, 60000, -0.10481486),
]
do {
  let out = UnsafeMutablePointer<Double>.allocate(capacity: 512)
  defer { out.deallocate() }
  // One, started again for each note, as the synth does.
  let struck = Struck()
  var worst = 0.0
  for s in struckSamples {
    struck.start(piano: s.piano, f: 440 * pow(2, (Double(s.pitch) - 69) / 12), velocity: s.velocity, rate: s.rate)
    var at = 0
    while at + 512 <= s.sample {
      struck.fill(out, 512)
      at += 512
    }
    struck.fill(out, s.sample - at + 1)
    let off = abs(out[s.sample - at] - s.value)
    worst = off.isFinite ? max(worst, off) : .infinity
  }
  let same = worst < 0.000001
  print("\(same ? "ok  " : "FAIL") struck voices: the same samples as src/core/struck.ts, within \(worst)")
  if !same { failed = true }
}

// Sweep.swift against src/core/sweep.ts, likewise (tests/core/sweep.test.ts checks this table). `length` is in samples.
let sweepSamples: [(up: Bool, pitch: Int, length: Int, rate: Double, sample: Int, value: Double)] = [
  (true, 60, 96000, 48000, 700, -0.01788895),
  (true, 60, 96000, 48000, 9001, 0.01904472),
  (true, 60, 96000, 48000, 60000, 0.08976822),
  (true, 36, 88200, 44100, 700, 0.00844107),
  (true, 36, 88200, 44100, 9001, -0.03095337),
  (true, 36, 88200, 44100, 60000, -0.11000723),
  (true, 96, 20000, 44100, 700, 0.04055565),
  (true, 96, 20000, 44100, 9001, 0.02711625),
  (true, 96, 20000, 44100, 60000, 0.67566715),
  (false, 60, 96000, 48000, 700, -0.46815016),
  (false, 60, 96000, 48000, 9001, 0.00273591),
  (false, 60, 96000, 48000, 60000, 0.01780999),
  (false, 36, 88200, 44100, 700, 0.14040321),
  (false, 36, 88200, 44100, 9001, 0.18875805),
  (false, 36, 88200, 44100, 60000, 0.06620040),
  (false, 96, 20000, 44100, 700, -0.73921460),
  (false, 96, 20000, 44100, 9001, 0.16865261),
  (false, 96, 20000, 44100, 60000, -0.06699218),
]
do {
  let out = UnsafeMutablePointer<Double>.allocate(capacity: 512)
  defer { out.deallocate() }
  let sweep = Sweep()
  var worst = 0.0
  for s in sweepSamples {
    sweep.start(up: s.up, pitch: s.pitch, length: s.length, rate: s.rate)
    var at = 0
    while at + 512 <= s.sample {
      sweep.fill(out, 512)
      at += 512
    }
    sweep.fill(out, s.sample - at + 1)
    let off = abs(out[s.sample - at] - s.value)
    worst = off.isFinite ? max(worst, off) : .infinity
  }
  let same = worst < 0.000001
  print("\(same ? "ok  " : "FAIL") noise sweeps: the same samples as src/core/sweep.ts, within \(worst)")
  if !same { failed = true }
}

// The sustain pedal: a note let go while it's down keeps sounding until it comes up, lifted by the pedal
// itself (64) or by reset all controllers (121).
for (rate, lift) in [(48000.0, UInt8(64)), (44100.0, UInt8(121))] {
  let label = "\(Int(rate)) synth pedal lifted by \(lift)"
  let engine = AVAudioEngine()
  let format = AVAudioFormat(standardFormatWithSampleRate: rate, channels: 2)!
  do {
    try engine.enableManualRenderingMode(.offline, format: format, maximumFrameCount: 4096)
    let keys = LiveKeys()
    keys.arm(trackId: "t", voice: 0, instrument: nil, clock: PluginClock(), engine: engine, destination: engine.mainMixerNode)
    try engine.start()
    _ = try renderFor(engine, 0.05, rate: rate)
    keys.note(0xB0, 64, 127)
    keys.note(0x90, 60, 100)
    _ = try renderFor(engine, 0.2, rate: rate)
    keys.note(0x80, 60, 0)
    let held = try renderFor(engine, 1.0, rate: rate)
    keys.note(0xB0, lift, 0)
    let after = try renderFor(engine, 1.0, rate: rate)
    let heard = held.last.isFinite && held.last > 0.01
    let quiet = after.last.isFinite && after.last < 0.0005
    print("\(heard && quiet ? "ok  " : "FAIL") \(label): held by the pedal \(String(format: "%.4f", held.last)), after pedal up \(String(format: "%.5f", after.last))")
    if !(heard && quiet) { failed = true }
    engine.stop()
    keys.disarm(engine: engine)
  } catch {
    print("FAIL \(label): \(error)")
    failed = true
  }
}

// More notes than the synth has voices (SynthKernel.maxVoices): the oldest fall away to make room, and
// every one still falls silent after its release.
do {
  let label = "synth more notes than voices"
  let engine = AVAudioEngine()
  let format = AVAudioFormat(standardFormatWithSampleRate: 48000, channels: 2)!
  do {
    try engine.enableManualRenderingMode(.offline, format: format, maximumFrameCount: 4096)
    let keys = LiveKeys()
    keys.arm(trackId: "t", voice: 0, instrument: nil, clock: PluginClock(), engine: engine, destination: engine.mainMixerNode)
    try engine.start()
    _ = try renderFor(engine, 0.05, rate: 48000)
    for p in 30..<70 { keys.note(0x90, UInt8(p), 20) }
    let held = try renderFor(engine, 0.3, rate: 48000)
    for p in 30..<70 { keys.note(0x80, UInt8(p), 0) }
    let after = try renderFor(engine, 1.0, rate: 48000)
    let heard = held.mean.isFinite && held.mean > 0.01
    let quiet = after.last.isFinite && after.last < 0.0005
    print("\(heard && quiet ? "ok  " : "FAIL") \(label): held \(String(format: "%.4f", held.mean)), after release \(String(format: "%.5f", after.last))")
    if !(heard && quiet) { failed = true }
    engine.stop()
    keys.disarm(engine: engine)
  } catch {
    print("FAIL \(label): \(error)")
    failed = true
  }
}

// An instrument from another app (Instrument.swift), with Apple's own DLS synth in its place, since nothing
// else is installed here, and Tinpan's synth through the same path: notes sent as the app sends them and
// written to a file. Fails when the file isn't as long as asked, a note doesn't start where it should or
// is missing, the sound doesn't end, or goes over the top. Then the keys (`LiveKeys`) played on one.
func dlsSynth() -> AVAudioUnit {
  AVAudioUnitMIDIInstrument(audioComponentDescription: AudioComponentDescription(
    componentType: kAudioUnitType_MusicDevice, componentSubType: kAudioUnitSubType_DLSSynth, componentManufacturer: kAudioUnitManufacturer_Apple, componentFlags: 0, componentFlagsMask: 0))
}

let instruments: [(String, () -> AVAudioUnit)] = [("Apple's synth", dlsSynth), ("Tinpan's synth", { SynthUnit.make() })]
for (name, make) in instruments {
  let label = "instrument render, \(name)"
  do {
    let rate = 44100.0
    let seconds = 4.0
    // Two notes with a silence between, the second a chord hard enough to need rounding off.
    var flat: [Double] = [0.5, 0x90, 72, 100, 0.8, 0x80, 72, 0]
    for p in [60.0, 64, 67, 72, 76, 79] { flat += [2.0, 0x90, p, 127] }
    for p in [60.0, 64, 67, 72, 76, 79] { flat += [2.4, 0x80, p, 0] }
    var last = 0.0
    guard let path = try InstrumentRender.write(unit: make(), events: InstrumentRender.events(flat), seconds: seconds, rate: rate, knee: 0.9, top: 0.98, beat: nil, cancelled: { false }, progress: { last = $0 }) else {
      print("FAIL \(label): stopped by itself")
      failed = true
      continue
    }
    defer { try? FileManager.default.removeItem(atPath: path) }
    let file = try AVAudioFile(forReading: URL(fileURLWithPath: path))
    let buffer = AVAudioPCMBuffer(pcmFormat: file.processingFormat, frameCapacity: AVAudioFrameCount(file.length))!
    try file.read(into: buffer)
    let data = buffer.floatChannelData![0]
    let count = Int(buffer.frameLength)
    func peak(_ from: Double, _ to: Double) -> Float {
      var top: Float = 0
      for n in max(0, Int(from * rate))..<min(count, Int(to * rate)) { top = max(top, abs(data[n])) }
      return top
    }
    let onset = (0..<count).first { abs(data[$0]) > 0.002 }.map { Double($0) / rate } ?? -1
    let lengthOk = abs(count - Int(seconds * rate)) <= 1 && file.processingFormat.channelCount == 2
    let onsetOk = abs(onset - 0.5) < 0.03
    let gapOk = peak(1.8, 1.98) < 0.1 * peak(0.5, 0.8)
    let secondOk = peak(2.0, 2.05) > 0.05
    let endOk = peak(3.9, 4.0) < 0.02
    let topOk = peak(0, seconds) <= 0.981
    let ok = lengthOk && onsetOk && gapOk && secondOk && endOk && topOk && last == 1
    print("\(ok ? "ok  " : "FAIL") \(label): \(count) frames, first note at \(String(format: "%.4f", onset)) s (want 0.5), between the notes \(peak(1.8, 1.98)), second \(peak(2.0, 2.05)), end \(peak(3.9, 4.0)), loudest \(peak(0, seconds)), progress \(last)")
    if !ok { failed = true }
  } catch {
    print("FAIL \(label): \(error)")
    failed = true
  }
}

do {
  let label = "keys on an instrument"
  let engine = AVAudioEngine()
  let format = AVAudioFormat(standardFormatWithSampleRate: 48000, channels: 2)!
  do {
    try engine.enableManualRenderingMode(.offline, format: format, maximumFrameCount: 4096)
    let keys = LiveKeys()
    let clock = PluginClock()
    let other = dlsSynth()
    keys.arm(trackId: "t", voice: 0, instrument: nil, clock: clock, engine: engine, destination: engine.mainMixerNode)
    try engine.start()
    _ = try renderFor(engine, 0.05, rate: 48000)
    // Each change of sound is made with the engine running, as picking one from the list makes it.
    let turns: [(String, AVAudioUnit?)] = [("the instrument", other), ("back to Tinpan's", nil), ("the instrument again", other)]
    for (what, unit) in turns {
      let armed = keys.arm(trackId: "t", voice: 0, instrument: unit, clock: clock, engine: engine, destination: engine.mainMixerNode)
      let own = keys.unit?.auAudioUnit is SynthUnit
      _ = try renderFor(engine, 0.05, rate: 48000)
      keys.note(0x90, 60, 110)
      let held = try renderFor(engine, 0.3, rate: 48000)
      keys.note(0x80, 60, 0)
      let after = try renderFor(engine, 2.0, rate: 48000)
      let ok = armed && own == (unit == nil) && held.mean.isFinite && held.mean > 0.005 && after.last < 0.1 * held.mean
      print("\(ok ? "ok  " : "FAIL") \(label), \(what): held \(String(format: "%.4f", held.mean)), after release \(String(format: "%.5f", after.last))")
      if !ok { failed = true }
    }
    engine.stop()
    keys.disarm(engine: engine)
  } catch {
    print("FAIL \(label): \(error)")
    failed = true
  }
}

// The song's tempo told to a plugin (PluginClock.swift): an instrument made here that writes down what it's
// told at each render, as another app's would ask. Rendered offline as Share mix and a Keys track's sound are,
// then following a transport as playback does.
final class ListeningUnit: AUAudioUnit {
  static let componentDescription = AudioComponentDescription(
    componentType: kAudioUnitType_MusicDevice, componentSubType: PluginHost.code("lstn"), componentManufacturer: PluginHost.code("Tinp"), componentFlags: 0, componentFlagsMask: 0)
  static let registered: Void = { AUAudioUnit.registerSubclass(ListeningUnit.self, as: componentDescription, name: "Tinpan: Listening", version: 1) }()

  struct Told { var tempo = 0.0; var beats = 0.0; var unit = 0; var at = 0.0; var next = 0; var bar = 0.0; var answered = false; var moving = false; var frames = 0 }
  final class Log {
    var told: [Told] = []
    var context: AUHostMusicalContextBlock?
    var transport: AUHostTransportStateBlock?
  }
  let log = Log()
  private var outputs: AUAudioUnitBusArray!
  private var inputs: AUAudioUnitBusArray!

  override init(componentDescription: AudioComponentDescription, options: AudioComponentInstantiationOptions = []) throws {
    let bus = try AUAudioUnitBus(format: AVAudioFormat(standardFormatWithSampleRate: 48000, channels: 2)!)
    try super.init(componentDescription: componentDescription, options: options)
    inputs = AUAudioUnitBusArray(audioUnit: self, busType: .input, busses: [])
    outputs = AUAudioUnitBusArray(audioUnit: self, busType: .output, busses: [bus])
    maximumFramesToRender = 4096
  }

  override var inputBusses: AUAudioUnitBusArray { inputs }
  override var outputBusses: AUAudioUnitBusArray { outputs }

  // Taken here and not at each render, as Apple tells plugins to.
  override func allocateRenderResources() throws {
    try super.allocateRenderResources()
    log.context = musicalContextBlock
    log.transport = transportStateBlock
  }

  override var internalRenderBlock: AUInternalRenderBlock {
    let log = self.log
    return { _, _, frames, _, output, _, _ in
      var t = Told()
      t.frames = Int(frames)
      t.answered = log.context?(&t.tempo, &t.beats, &t.unit, &t.at, &t.next, &t.bar) ?? false
      var flags: AUHostTransportStateFlags = []
      _ = log.transport?(&flags, nil, nil, nil)
      t.moving = flags.contains(.moving)
      log.told.append(t)
      for buffer in UnsafeMutableAudioBufferListPointer(output) {
        if let data = buffer.mData { memset(data, 0, Int(buffer.mDataByteSize)) }
      }
      return noErr
    }
  }
}

do {
  _ = ListeningUnit.registered
  // 6/8 at 180 eighth notes a minute, bar 1 at 0.5 s (src/core/songBeat.ts, tests/core/songBeat.test.ts).
  let beat = SongBeat(tempo: 90, beats: 6, unit: 8, barOne: 0.5)
  let p = beat.position(at: 4.5)
  let early = beat.position(at: 0)
  let sums = abs(p.at - 6) < 1e-9 && abs(p.bar - 6) < 1e-9 && abs(early.at + 0.75) < 1e-9 && abs(early.bar + 3) < 1e-9
  print("\(sums ? "ok  " : "FAIL") plugin clock, the sums: \(p), \(early)")
  if !sums { failed = true }

  let rate = 48000.0
  func listen(_ label: String, clock: PluginClock, each: (Double) -> Void, want: (Double) -> Double, moving: Bool, slack: Double) throws {
    let engine = AVAudioEngine()
    let format = AVAudioFormat(standardFormatWithSampleRate: rate, channels: 2)!
    try engine.enableManualRenderingMode(.offline, format: format, maximumFrameCount: 4096)
    let node = AVAudioUnitMIDIInstrument(audioComponentDescription: ListeningUnit.componentDescription)
    guard let listener = node.auAudioUnit as? ListeningUnit else {
      print("FAIL plugin clock, \(label): the listening unit isn't the one made here")
      failed = true
      return
    }
    clock.follow(node, rate: rate)
    engine.attach(node)
    engine.connect(node, to: engine.mainMixerNode, format: format)
    try engine.start()
    let buffer = AVAudioPCMBuffer(pcmFormat: engine.manualRenderingFormat, frameCapacity: 4096)!
    listener.log.told.removeAll()
    for _ in 0..<40 {
      each(Double(engine.manualRenderingSampleTime) / rate)
      guard try engine.renderOffline(1024, to: buffer) == .success else { throw NSError(domain: "listen", code: 1) }
    }
    engine.stop()
    var done = 0
    var worst = 0.0
    var ok = !listener.log.told.isEmpty
    for t in listener.log.told {
      let expected = beat.position(at: want(Double(done) / rate))
      worst = max(worst, abs(t.at - expected.at))
      if !t.answered || t.tempo != 90 || t.beats != 6 || t.unit != 8 || t.moving != moving { ok = false }
      done += t.frames
    }
    ok = ok && worst < slack && done == 40 * 1024
    let last = listener.log.told.last
    print("\(ok ? "ok  " : "FAIL") plugin clock, \(label): asked \(listener.log.told.count) times over \(done) frames, furthest out \(String(format: "%.5f", worst)) beats, last \(last.map { "\($0)" } ?? "none")")
    if !ok { failed = true }
  }
  do {
    let offline = PluginClock()
    offline.set(beat: beat)
    try listen("a mix from 2 s", clock: offline, each: { offline.move(to: 2 + $0) }, want: { 2 + $0 }, moving: true, slack: 0.001)

    let still = PluginClock()
    still.set(beat: beat)
    still.set(transport: PluginClock.Transport(running: false, startAt: 3))
    try listen("stopped at 3 s", clock: still, each: { _ in }, want: { _ in 3 }, moving: false, slack: 0.001)

    // Following the transport's own clock, which here is real time while the render goes faster: held to it, and
    // round a loop never past its end.
    let playing = PluginClock()
    playing.set(beat: beat)
    playing.set(transport: PluginClock.Transport(running: true, startAt: 10, startHost: mach_absolute_time(), rate: 1, loopStart: 2, loopLength: 1))
    try listen("playing round a loop", clock: playing, each: { _ in }, want: { _ in 2.5 }, moving: true, slack: 0.76)
  } catch {
    print("FAIL plugin clock: \(error)")
    failed = true
  }
}

// MIDI keyboards (MidiInput.swift): reading a packet's words, and a note sent from a source arriving.
do {
  let found = MidiInput.messages([0x10F8_0000, 0x4090_3C00, 0xFFFF_0000, 0x2080_3C00, 0x20B0_4040])
  let want: [(UInt8, UInt8, UInt8)] = [(0x80, 0x3C, 0x00), (0xB0, 0x40, 0x40)]
  let read = found.count == want.count && zip(found, want).allSatisfy { $0.0 == $0.1 }
  let kept = MidiInput.forwards(0x93, 60, 1) && MidiInput.forwards(0xB0, 64, 0) && MidiInput.forwards(0xB0, 121, 0) && !MidiInput.forwards(0xC0, 1, 0) && !MidiInput.forwards(0xB0, 1, 9)
  print("\(read && kept ? "ok  " : "FAIL") midi: reads a packet's channel messages and forwards only notes and the pedal")
  if !(read && kept) { failed = true }

  let input = MidiInput()
  let lock = NSLock()
  var got: [(UInt8, UInt8, UInt8)] = []
  var played: [(UInt8, UInt8, UInt8)] = []
  input.forward = { s, a, b in lock.lock(); played.append((s, a, b)); lock.unlock() }
  input.onMessage = { s, a, b, _ in lock.lock(); got.append((s, a, b)); lock.unlock() }
  if input.start() {
    var client = MIDIClientRef()
    var source = MIDIEndpointRef()
    MIDIClientCreateWithBlock("Tinpan check" as CFString, &client, nil)
    MIDISourceCreateWithProtocol(client, "Tinpan check keyboard" as CFString, ._1_0, &source)
    // The new source is picked up from CoreMIDI's notification, on the main queue.
    RunLoop.main.run(until: Date().addingTimeInterval(1))
    var list = MIDIEventList()
    let packet = MIDIEventListInit(&list, ._1_0)
    var words: [UInt32] = [0x2090_3C64, 0x20C0_0500]
    MIDIEventListAdd(&list, MemoryLayout<MIDIEventList>.size, packet, 0, 2, &words)
    MIDIReceivedEventList(source, &list)
    let until = Date().addingTimeInterval(2)
    while Date() < until {
      RunLoop.main.run(until: Date().addingTimeInterval(0.05))
      lock.lock(); let n = got.count; lock.unlock()
      if n > 0 { break }
    }
    lock.lock()
    let heard = got.count == 1 && got[0] == (0x90, 0x3C, 0x64) && played.count == 1
    lock.unlock()
    let named = MidiInput.sourceNames().contains { $0.contains("Tinpan check keyboard") }
    print("\(heard && named ? "ok  " : "FAIL") midi: a note from a source plugged in after starting is heard and played, a program change isn't (\(got.count) heard)")
    if !(heard && named) { failed = true }
    // The network session iOS always lists isn't named while nothing is connected to it. The keyboard stands in
    // for it too, since a Mac may have no session of its own to leave out.
    let idle = MidiInput.idleNetworkSource()
    let quiet = !MidiInput.sourceNames(leavingOut: source).contains { $0.contains("Tinpan check keyboard") }
      && MidiInput.sourceNames(leavingOut: nil).contains { $0.contains("Tinpan check keyboard") }
      && MidiInput.sourceNames() == MidiInput.sourceNames(leavingOut: idle)
    print("\(quiet ? "ok  " : "FAIL") midi: the network session isn't named while nothing is connected to it (\(idle.map { "source \($0)" } ?? "something is connected"), all named: \(MidiInput.sourceNames(leavingOut: nil)))")
    if !quiet { failed = true }
    input.stop()
    MIDIEndpointDispose(source)
    MIDIClientDispose(client)
  } else {
    print("skip midi: no MIDI server here")
  }
}

// Joining (Join.swift): two renders of steady levels, one stereo and one mono, joined with a crossfade
// and silence after, written as float WAV and read back. Fails when the file isn't as long as asked, a
// piece isn't where it should be, the ramps don't add up across the crossfade, or the mono piece isn't
// in both channels. Then the same as AAC, which only has to be written and about as long.

/// `seconds` of a steady `level` in `channels` channels at 48 kHz, as a float WAV render is written.
func levelFile(level: Float, channels: Int, seconds: Double) throws -> String {
  let rate = 48000.0
  let path = (NSTemporaryDirectory() as NSString).appendingPathComponent("join-check-\(UUID().uuidString).wav")
  let settings: [String: Any] = [AVFormatIDKey: kAudioFormatLinearPCM, AVSampleRateKey: rate, AVNumberOfChannelsKey: channels, AVLinearPCMBitDepthKey: 32, AVLinearPCMIsFloatKey: true, AVLinearPCMIsBigEndianKey: false, AVLinearPCMIsNonInterleaved: false]
  let file = try AVAudioFile(forWriting: URL(fileURLWithPath: path), settings: settings, commonFormat: .pcmFormatFloat32, interleaved: false)
  let format = AVAudioFormat(standardFormatWithSampleRate: rate, channels: AVAudioChannelCount(channels))!
  let frames = Int(seconds * rate)
  let buffer = AVAudioPCMBuffer(pcmFormat: format, frameCapacity: AVAudioFrameCount(frames))!
  buffer.frameLength = AVAudioFrameCount(frames)
  for ch in 0..<channels { for n in 0..<frames { buffer.floatChannelData![ch][n] = level } }
  try file.write(from: buffer)
  return path
}

do {
  let a = try levelFile(level: 0.5, channels: 2, seconds: 1)
  let b = try levelFile(level: 0.25, channels: 1, seconds: 1.5)
  defer { for path in [a, b] { try? FileManager.default.removeItem(atPath: path) } }
  // A for a second, fading out over its last half; B from 0.2 s in, fading in under it from 0.5 s; silence from 1.5 s.
  let pieces = [
    JoinPiece(path: a, from: 0, length: 1, at: 0, fadeIn: 0, fadeOut: 0.5),
    JoinPiece(path: b, from: 0.2, length: 1, at: 0.5, fadeIn: 0.5, fadeOut: 0),
  ]
  let path = try Join.write(pieces: pieces, length: 2, name: "join-check", format: "wav", rate: 48000)
  defer { try? FileManager.default.removeItem(atPath: path) }
  let file = try AVAudioFile(forReading: URL(fileURLWithPath: path))
  let buffer = AVAudioPCMBuffer(pcmFormat: file.processingFormat, frameCapacity: AVAudioFrameCount(file.length))!
  try file.read(into: buffer)
  let data = buffer.floatChannelData!
  func at(_ t: Double, _ ch: Int) -> Float { data[ch][Int(t * 48000)] }
  let wants: [(Double, Float)] = [(0.25, 0.5), (0.75, 0.375), (1.25, 0.25), (1.75, 0)]
  var ok = file.length == 96000 && file.processingFormat.channelCount == 2
  var seen: [String] = []
  for (t, want) in wants {
    for ch in 0..<2 {
      let got = at(t, ch)
      if abs(got - want) > 0.002 { ok = false }
      seen.append(String(format: "%.2fs ch%d %.3f", t, ch, got))
    }
  }
  print("\(ok ? "ok  " : "FAIL") join wav: \(file.length) frames, \(seen.joined(separator: ", "))")
  if !ok { failed = true }
  let aac = try Join.write(pieces: pieces, length: 2, name: "join-check-aac", format: "aac", rate: 48000)
  defer { try? FileManager.default.removeItem(atPath: aac) }
  let encoded = try AVAudioFile(forReading: URL(fileURLWithPath: aac))
  let long = abs(Double(encoded.length) / encoded.processingFormat.sampleRate - 2) < 0.1
  print("\(long ? "ok  " : "FAIL") join aac: \(encoded.length) frames at \(encoded.processingFormat.sampleRate)")
  if !long { failed = true }
} catch {
  print("FAIL join: \(error)")
  failed = true
}

// A take the app makes (TakeFile: a tuned, cleaned or louder version, a fitted one) is written at 24 bits,
// as a recording is: a level well under 16-bit's smallest step (1/32768) comes back, where a 16-bit file
// would have rounded it to silence.

// The drum sounds a tap plays (Hits.swift): held by `LiveHits` and wired in as the app does, played offline.
// A hit must sound at once, a second hit must ring on under the first rather than cut it off, both must
// end, a hit at half must be half as loud, and a hit before the engine runs must do nothing rather than raise an exception.
do {
  let label = "drum hits"
  let engine = AVAudioEngine()
  let format = AVAudioFormat(standardFormatWithSampleRate: 48000, channels: 2)!
  do {
    try engine.enableManualRenderingMode(.offline, format: format, maximumFrameCount: 4096)
    // Two 0.3 s bursts falling away, as a drum's samples do, written mono as the app writes them; at two
    // pitches, so one heard over the other can't cancel it. The second isn't armed: `hit` reads it, as an 808 note is.
    let mono = AVAudioFormat(standardFormatWithSampleRate: 48000, channels: 1)!
    func burst(_ step: Float) throws -> String {
      let made = try TakeFile.create(prefix: "check-hit", rate: 48000, channels: 1)
      let sound = AVAudioPCMBuffer(pcmFormat: mono, frameCapacity: 14400)!
      sound.frameLength = 14400
      for n in 0..<14400 { sound.floatChannelData![0][n] = sin(Float(n) * step) * 0.8 * (1 - Float(n) / 14400) }
      try made.file.write(from: sound)
      return made.path
    }
    let low = try burst(0.06)
    let high = try burst(0.11)
    defer {
      try? FileManager.default.removeItem(atPath: low)
      try? FileManager.default.removeItem(atPath: high)
    }
    let hits = LiveHits()
    try hits.hit(low, engine: engine)
    try hits.arm(paths: [low], engine: engine)
    try hits.hit(low, engine: engine)
    try engine.start()
    let before = try renderFor(engine, 0.05, rate: 48000)
    try hits.hit(low, engine: engine)
    let first = try renderFor(engine, 0.01, rate: 48000)
    _ = try renderFor(engine, 0.1, rate: 48000)
    try hits.hit(high, engine: engine)
    let both = try renderFor(engine, 0.05, rate: 48000)
    let after = try renderFor(engine, 0.5, rate: 48000)
    // Hit softer, as a soft MIDI pad or a row turned down is: half as loud, over the same first 10 ms.
    try hits.hit(low, gain: 0.5, engine: engine)
    let soft = try renderFor(engine, 0.01, rate: 48000)
    _ = try renderFor(engine, 0.4, rate: 48000)
    let half = soft.mean.isFinite && abs(soft.mean / first.mean - 0.5) < 0.1
    let quietBefore = before.last.isFinite && before.last < 0.0005
    let heard = first.mean.isFinite && first.mean > 0.05
    let ringsOn = both.mean.isFinite && both.mean > first.mean
    let quiet = after.last.isFinite && after.last < 0.0005
    let ok = quietBefore && heard && ringsOn && quiet && half
    print("\(ok ? "ok  " : "FAIL") \(label): before \(String(format: "%.5f", before.last)), first 10 ms \(String(format: "%.4f", first.mean)), with a second over it \(String(format: "%.4f", both.mean)), after \(String(format: "%.5f", after.last)), at half \(String(format: "%.4f", soft.mean))")
    if !ok { failed = true }
    engine.stop()
    hits.disarm(engine: engine)
  } catch {
    print("FAIL \(label): \(error)")
    failed = true
  }
}

/// A recording of a tenth of a second at 48 kHz, every sample `level` with its sign turning each sample.
func quietFile(level: Float) throws -> String {
  let made = try TakeFile.create(prefix: "check-depth", rate: 48000, channels: 1)
  let format = AVAudioFormat(standardFormatWithSampleRate: 48000, channels: 1)!
  let buffer = AVAudioPCMBuffer(pcmFormat: format, frameCapacity: 4800)!
  buffer.frameLength = 4800
  for n in 0..<4800 { buffer.floatChannelData![0][n] = n % 2 == 0 ? level : -level }
  try made.file.write(from: buffer)
  return made.path
}

do {
  // About a seventh of 16-bit's smallest step, and 33 of 24-bit's.
  let level: Float = 4e-6
  let path = try quietFile(level: level)
  defer { try? FileManager.default.removeItem(atPath: path) }
  let file = try AVAudioFile(forReading: URL(fileURLWithPath: path))
  let buffer = AVAudioPCMBuffer(pcmFormat: file.processingFormat, frameCapacity: AVAudioFrameCount(file.length))!
  try file.read(into: buffer)
  let got = buffer.frameLength > 100 ? buffer.floatChannelData![0][100] : 0
  let ok = abs(got - level) < level * 0.1
  print("\(ok ? "ok  " : "FAIL") take file depth: \(file.fileFormat.settings[AVLinearPCMBitDepthKey] ?? "?") bits, a sample of \(level) reads back \(got)")
  if !ok { failed = true }
} catch {
  print("FAIL take file depth: \(error)")
  failed = true
}

if !checkPluginSettings() { failed = true }
if !checkNewClip() { failed = true }
if !checkSongRemoval() { failed = true }
if !checkSongRemovalFile() { failed = true }
if !checkInputTap() { failed = true }

exit(failed ? 1 : 0)
