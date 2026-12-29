import AVFoundation
// AUAudioUnit's requestViewController, for a plugin's own controls.
import CoreAudioKit
import ExpoModulesCore
import MediaPlayer
import UIKit

/// One clip of the timeline, as src/core/timeline.ts `scheduleOf` lists it, with an absolute path.
struct ClipRecord: Record {
  @Field var trackId: String = ""
  @Field var path: String = ""
  @Field var start: Double = 0
  @Field var offset: Double = 0
  @Field var length: Double = 0
  /// The clip's own volume as a gain (src/core/timeline.ts `clipGain`), up to +12 dB; 1 is as recorded.
  @Field var gain: Double = 1
}

/// A track's level, from `mixOf`: gain 0 to 1 (0 when muted or not soloed), pan -1 to 1, and its
/// effects as src/core/effects.ts `nativeEffects` works them out. An effect is bypassed unless its
/// `...On` is true, so a record with only the first three fields plays the track as recorded.
struct MixRecord: Record {
  @Field var trackId: String = ""
  /// Up to src/core/volume.ts `MOST_VOLUME` (+12 dB): past 1 is louder than recorded.
  @Field var gain: Double = 1
  @Field var pan: Double = 0
  /// src/core/duck.ts `trackLines`: time and dB, point after point, in song time, with any dips; empty for none.
  @Field var volumeLine: [Double] = []
  /// How much goes to the song reverb, 0 to 1, after the level and pan (src/core/songReverb.ts).
  @Field var send: Double = 0
  /// src/core/lines.ts `panLineOf`: time and pan, point after point, in song time, in place of `pan`; empty for none.
  @Field var panLine: [Double] = []
  /// src/core/lines.ts `sendLineOf`: time and send, point after point, in song time, in place of `send`; empty for none.
  @Field var sendLine: [Double] = []
  /// How much goes to the song echo, 0 to 1, after the level and pan (src/core/songEcho.ts).
  @Field var echoSend: Double = 0
  /// src/core/lines.ts `echoSendLineOf`: time and send, point after point, in song time, in place of `echoSend`; empty for none.
  @Field var echoSendLine: [Double] = []
  @Field var reverbOn: Bool = false
  @Field var reverbMix: Double = 0
  /// src/core/effects.ts `reverbShape`: seconds the low and high end ring on, when reflections start and end.
  @Field var reverbDecay: Double = 1
  @Field var reverbDecayHigh: Double = 0.5
  @Field var reverbFirstReflection: Double = 0.008
  @Field var reverbLastReflection: Double = 0.05
  @Field var echoOn: Bool = false
  @Field var echoTime: Double = 0.25
  @Field var echoFeedback: Double = 0
  @Field var echoMix: Double = 0
  @Field var echoLowPass: Double = 6000
  @Field var eqOn: Bool = false
  @Field var eqLowCut: Bool = false
  /// The EQ's bands (src/core/eq.ts `nativeEq`), at most `ToneEq.mostBands`.
  @Field var eqBands: [EqBandRecord] = []
  @Field var compOn: Bool = false
  @Field var compThreshold: Double = -20
  @Field var compHeadroom: Double = 5
  @Field var compGain: Double = 0
  @Field var compAttack: Double = 0.005
  @Field var compRelease: Double = 0.15
  /// The de-esser (src/core/deess.ts `deEssSettings`, run by DeEsser.swift).
  @Field var deEssOn: Bool = false
  @Field var deEssFrequency: Double = 6000
  @Field var deEssThreshold: Double = -10.5
  @Field var deEssRange: Double = 6.5
  @Field var deEssRatio: Double = 4
  @Field var deEssAttack: Double = 0.001
  @Field var deEssRelease: Double = 0.06
  /// The gate: a dynamics processor of its own, expanding downward under `gateThreshold` dB by `gateRatio`,
  /// opening in `gateAttack` seconds and closing over `gateRelease` (src/core/effects.ts `GATE_ATTACK`).
  @Field var gateOn: Bool = false
  @Field var gateThreshold: Double = -50
  @Field var gateRatio: Double = 20
  @Field var gateAttack: Double = 0.001
  @Field var gateRelease: Double = 0.12
  @Field var distortionOn: Bool = false
  @Field var distortionPreset: String = "multiDistortedSquared"
  @Field var distortionMix: Double = 50
  /// Saturation (src/core/saturation.ts `nativeSaturation`, run by Saturation.swift): its drive in dB.
  @Field var saturationOn: Bool = false
  @Field var saturationDrive: Double = 3.6
  /// The amp (src/core/amp.ts `nativeAmp`, run by Amp.swift): its numbers in the order of `AmpUnit.Value`.
  @Field var ampOn: Bool = false
  @Field var ampValues: [Double] = []
  /// Bitcrusher (src/core/bitcrusher.ts `nativeBitcrusher`, run by Bitcrusher.swift): the bits kept, how many samples each reading is held for, and the mix from 0 to 1.
  @Field var bitcrusherOn: Bool = false
  @Field var bitcrusherBits: Double = 10
  @Field var bitcrusherHold: Double = 5
  @Field var bitcrusherMix: Double = 0.6
  /// Transient shaper (src/core/transientShaper.ts `nativeTransientShaper`, run by TransientShaper.swift): attack and sustain from -1 to 1.
  @Field var transientShaperOn: Bool = false
  @Field var transientShaperAttack: Double = 0.5
  @Field var transientShaperSustain: Double = 0
  /// Auto-wah (src/core/autoWah.ts `nativeAutoWah`, run by AutoWah.swift): the follower's drive in dB, the low-pass's Q, whether louder opens it, and the mix from 0 to 1.
  @Field var autoWahOn: Bool = false
  @Field var autoWahDrive: Double = 15
  @Field var autoWahQ: Double = 2.35
  @Field var autoWahUp: Bool = true
  @Field var autoWahMix: Double = 0.8
  @Field var filterOn: Bool = false
  @Field var filterFrequency: Double = 1300
  @Field var filterBandwidth: Double = 1
  @Field var filterSweepPeriod: Double = 0
  @Field var filterSweepLow: Double = 150
  /// Stereo width (src/core/width.ts `nativeWidth`, run by Width.swift): how loud the sides are, 1 as recorded.
  @Field var widthOn: Bool = false
  @Field var widthSides: Double = 1
  /// Chorus, Doubler, Tremolo and Phaser (src/core/modulation.ts, through `nativeEffects`, run by
  /// Modulation.swift): each on or off, its amount 0 to 1, and seconds per cycle at the song's tempo.
  @Field var chorusOn: Bool = false
  @Field var chorusAmount: Double = 0.5
  @Field var chorusPeriod: Double = 2
  @Field var doublerOn: Bool = false
  @Field var doublerAmount: Double = 0.5
  @Field var doublerSpread: Bool = true
  @Field var tremoloOn: Bool = false
  @Field var tremoloAmount: Double = 0.5
  @Field var tremoloPeriod: Double = 0.25
  @Field var tremoloChoppy: Bool = false
  @Field var phaserOn: Bool = false
  @Field var phaserAmount: Double = 0.5
  @Field var phaserPeriod: Double = 4
  /// Where bar 1 starts, in song seconds (src/core/effects.ts `NativeEffects.cycleStart`): the filter's sweep
  /// and the chorus's, tremolo's and phaser's cycles count from it (`cycleTime`), so they start on bar 1.
  @Field var cycleStart: Double = 0
  /// The effect lines (src/core/effects.ts `nativeEffectLines`): time and value, point after point, in
  /// song time, each in place of its setting while it has points. The reverb's, echo's and distortion's
  /// mix in percent, saturation's drive in dB, the moving effects' amount 0 to 1, and the filter's cutoff as log2 of Hz.
  @Field var reverbLine: [Double] = []
  @Field var echoLine: [Double] = []
  @Field var distortionLine: [Double] = []
  @Field var saturationLine: [Double] = []
  @Field var chorusLine: [Double] = []
  @Field var doublerLine: [Double] = []
  @Field var tremoloLine: [Double] = []
  @Field var phaserLine: [Double] = []
  @Field var filterLine: [Double] = []
  /// While the filter follows its line and sweeps: the sweep's bottom is this many octaves under the line, no lower than `filterLowest` Hz.
  @Field var filterSweepOctaves: Double = 3
  @Field var filterLowest: Double = 150
  /// Its effect plugins (src/core/plugins.ts `nativePlugins`), wired in where `order` puts them.
  @Field var plugins: [PluginRecord] = []
  /// Every step of the chain in the order it plays (src/core/effectOrder.ts `effectOrderOf`): effects by
  /// name, plugins as `plugin:` and their id. Empty is the usual order (`TrackChain.usualSteps`).
  @Field var order: [String] = []
  /// The track id of the group it plays through (src/core/groups.ts): that group's chain, rather than the
  /// whole mix, is where its output goes. Empty is straight into the whole mix.
  @Field var into: String = ""
}

/// The chains in the order they can be built: everything that goes into the whole mix (groups among
/// them) first, then the tracks that go into a group, whose chain is there by then. Groups aren't put
/// inside groups (src/core/groups.ts), so one pass of each is enough.
func wiringOrder(_ mix: [MixRecord]) -> [MixRecord] {
  mix.filter { $0.into.isEmpty } + mix.filter { !$0.into.isEmpty }
}

/// The song reverb, from src/core/songReverb.ts `nativeSongReverb`: off when no track sends to it, and
/// the shape of its space (src/core/effects.ts `reverbShape`). The song echo rides along (src/core/songEcho.ts
/// `nativeSongEcho`): off when no track sends to it, the seconds between echoes, feedback in percent and
/// where its top end goes, in Hz. `level` and `echoLevel` are how loud each comes back into the mix, 0 to 1
/// (src/core/songReverb.ts `songReverbLevelOf`, src/core/songEcho.ts `songEchoLevelOf`).
struct SongReverbRecord: Record {
  @Field var on: Bool = false
  @Field var level: Double = 1
  @Field var decay: Double = 2.4
  @Field var decayHigh: Double = 1.2
  @Field var firstReflection: Double = 0.025
  @Field var lastReflection: Double = 0.095
  @Field var echoOn: Bool = false
  @Field var echoTime: Double = 0.375
  @Field var echoFeedback: Double = 28
  @Field var echoLowPass: Double = 6000
  @Field var echoLevel: Double = 1
}

/// Which microphone records and how (src/core/recordingInput.ts `nativeInputOptions`): its id ('' for the
/// phone's own choice), stereo, measurement mode, and the level set for each microphone by id.
struct InputOptionsRecord: Record {
  @Field var uid: String = ""
  @Field var stereo: Bool = false
  @Field var raw: Bool = false
  @Field var gains: [String: Double] = [:]
  /// How many inputs to ask an audio interface for before recording several of them at once (src/core/recordingInput.ts
  /// `neededChannels`); 0 leaves the session's own choice alone.
  @Field var channels: Int = 0
}

/// One meter's loudest sample since its last report (`onMeters`). With nothing new heard since (a tap
/// handed a long buffer), the report repeats the last one rather than dropping to silence for a moment.
struct Meter {
  private var peak: Float = 0
  private var fresh = false
  private var last: Double = 0

  mutating func heard(_ p: Float) {
    peak = fresh ? max(peak, p) : p
    fresh = true
  }

  mutating func report() -> Double {
    if fresh {
      last = Double(min(1, peak))
      fresh = false
    }
    return last
  }
}

/// Apple's second reverb (`kAudioUnitSubType_Reverb2`), which, unlike `AVAudioUnitReverb`'s presets, has
/// settings for how long it rings and how dark it is. Parameter ids from AudioUnitParameters.h
/// (kReverb2Param_...), written as numbers as the dynamics processor's are: 0 dry/wet mix (%), 1 gain
/// (dB), 2 min and 3 max delay time (s), 4 decay time at 0 Hz and 5 at Nyquist (s), 6 randomized reflections.
/// Unconfirmed without a build and a listen: that the min delay time is heard as a wait before the
/// reverb (it sets where its delay lines start). If Wait before it starts changes little, this is why.
enum Reverb2 {
  static func make() -> AVAudioUnitEffect {
    AVAudioUnitEffect(audioComponentDescription: AudioComponentDescription(
      componentType: kAudioUnitType_Effect,
      componentSubType: kAudioUnitSubType_Reverb2,
      componentManufacturer: kAudioUnitManufacturer_Apple,
      componentFlags: 0,
      componentFlagsMask: 0
    ))
  }

  /// Fully wet, as the song reverb's is. A track's is a `BlendedEffectUnit`, given `settings` alone.
  static func set(_ effect: AVAudioUnitEffect, decay: Double, decayHigh: Double, first: Double, last: Double) {
    for (id, value) in [(0, 100)] + settings(decay: decay, decayHigh: decayHigh, first: first, last: last) {
      AudioUnitSetParameter(effect.audioUnit, id, kAudioUnitScope_Global, 0, AudioUnitParameterValue(value), 0)
    }
  }

  /// Everything but the mix, in the order to set it: the max delay first, at its top, so a min delay past the old max isn't held back by it.
  static func settings(decay: Double, decayHigh: Double, first: Double, last: Double) -> [(AudioUnitParameterID, Double)] {
    [
      (3, 1),
      (2, max(0.0001, min(1, first))),
      (3, max(0.0001, min(1, max(first, last)))),
      (4, max(0.001, min(20, decay))),
      (5, max(0.001, min(20, decayHigh))),
    ]
  }
}

/// One band of an EQ, from src/core/eq.ts `nativeEq`: `kind` "bell", "low" or "high", Hz, dB and (a
/// bell's) width in octaves.
struct EqBandRecord: Record {
  @Field var kind: String = "bell"
  @Field var frequency: Double = 1000
  @Field var gain: Double = 0
  @Field var bandwidth: Double = 1
}

/// The EQ a track has and the whole mix has (src/core/eq.ts): a low cut and up to `mostBands` bands,
/// each a bell, a low shelf or a high shelf, placed where TypeScript says. Bands it isn't given are left out.
enum ToneEq {
  static let mostBands = 8
  /// Apple's EQ with room for the low cut and every band.
  static func make() -> AVAudioUnitEQ {
    AVAudioUnitEQ(numberOfBands: mostBands + 1)
  }

  static func setUp(_ eq: AVAudioUnitEQ) {
    eq.bands[0].filterType = .highPass
    eq.bands[0].frequency = 80
    for band in eq.bands.dropFirst() {
      band.filterType = .parametric
      band.bypass = true
    }
  }

  static func set(_ eq: AVAudioUnitEQ, on: Bool, lowCut: Bool, bands: [EqBandRecord]) {
    eq.bypass = !on
    eq.bands[0].bypass = !lowCut
    for (i, band) in eq.bands.dropFirst().enumerated() {
      guard i < bands.count else {
        band.bypass = true
        continue
      }
      let b = bands[i]
      band.filterType = b.kind == "low" ? .lowShelf : b.kind == "high" ? .highShelf : .parametric
      band.frequency = Float(max(20, min(20000, b.frequency)))
      band.gain = Float(max(-24, min(24, b.gain)))
      band.bandwidth = Float(max(0.05, min(5, b.bandwidth)))
      band.bypass = false
    }
  }
}

/// The whole mix, from src/core/wholeMix.ts `nativeWholeMix`: the EQ, saturation, Glue (Apple's dynamics processor) and width.
struct WholeMixRecord: Record {
  @Field var eqOn: Bool = false
  @Field var eqLowCut: Bool = false
  /// The EQ's bands (src/core/eq.ts `nativeEq`), at most `ToneEq.mostBands`.
  @Field var eqBands: [EqBandRecord] = []
  /// Saturation on the whole mix, after the EQ (Saturation.swift).
  @Field var saturationOn: Bool = false
  @Field var saturationDrive: Double = 3.6
  @Field var glueOn: Bool = false
  @Field var glueThreshold: Double = -13
  @Field var glueHeadroom: Double = 7
  @Field var glueGain: Double = 0
  @Field var glueAttack: Double = 0.03
  @Field var glueRelease: Double = 0.15
  /// Stereo width on the whole mix, after the Glue (Width.swift).
  @Field var widthOn: Bool = false
  @Field var widthSides: Double = 1
  /// Its effect plugins (src/core/plugins.ts `nativePlugins`), after the width, in the order they play.
  @Field var plugins: [PluginRecord] = []
  /// The song's tempo and beat, told to every plugin in the mix (PluginClock.swift); nil without a tempo.
  @Field var beat: BeatRecord?
}

/// src/core/songBeat.ts `NativeBeat`.
struct BeatRecord: Record {
  @Field var tempo: Double = 120
  @Field var beats: Double = 4
  @Field var unit: Int = 4
  @Field var barOne: Double = 0

  var songBeat: SongBeat? {
    tempo > 0 && beats > 0 && unit > 0 ? SongBeat(tempo: tempo, beats: beats, unit: unit, barOne: barOne) : nil
  }
}

/// The whole mix: every track and the song reverb and echo go into `input`, then through the EQ, saturation, Glue and width,
/// then its effect plugins, into the destination the tracks went to before (the music mixer, where the click joins them, or a
/// render's bus, ahead of Share mix's limiter). Built before the song reverb and the tracks.
final class WholeMixBus {
  /// What `pluginDetails`, `setPluginPreset` and `showPlugin` take for a plugin here, where a track's id goes:
  /// src/core/plugins.ts `WHOLE_MIX_ID`. Change one, change the other (tests/core/plugins.test.ts reads this line).
  static let id = "wholeMix"
  let input = AVAudioMixerNode()
  let eq = ToneEq.make()
  let saturation = SaturationUnit.make()
  let glue = TrackChain.dynamics()
  let width = WidthUnit.make()
  /// Always the last stop, where the meters and the spectrum listen, whatever is in between.
  let output = AVAudioMixerNode()
  /// Silent, from `input` to `output`: keeps the players connected while `rewire` changes what's between.
  private let keep = AVAudioMixerNode()
  private let engine: AVAudioEngine
  private let format: AVAudioFormat
  /// Which of eq, saturation, glue and width are wired in now. Apple's EQ and Glue always are, bypassed
  /// while off; the app's own saturation and width only while on, so off they cost nothing. Wiring one
  /// in or out while the song plays is a change of the graph, made as `TrackChain.rewire` makes one.
  private var wired: [String] = ["none"]
  /// The units of its own wired in now (`apply`), and its plugins in the order they play (`setPlugins`).
  private var builtIn: [(String, AVAudioNode)] = []
  private(set) var plugins: [PluginSlot] = []
  /// What tells them the song's tempo (PluginClock.swift).
  private var clock: PluginClock?
  /// Told when a plugin couldn't be opened (its id and why), or opened (nil): set for playback only.
  var reported: ((String, String?) -> Void)?

  init(engine: AVAudioEngine, format: AVAudioFormat, destination: AVAudioMixerNode) {
    self.engine = engine
    self.format = format
    engine.attach(input)
    engine.attach(output)
    engine.attach(keep)
    keep.outputVolume = 0
    engine.connect(keep, to: output, fromBus: 0, toBus: output.nextAvailableInputBus, format: format)
    engine.connect(output, to: destination, fromBus: 0, toBus: destination.nextAvailableInputBus, format: format)
    ToneEq.setUp(eq)
    apply(WholeMixRecord())
  }

  /// input -> [eq] -> [saturation] -> [glue] -> [width] -> [plugins] -> output, with only the units that are on, and
  /// the plugins that are on and open. Unconfirmed without a build: that wiring a plugin in or out while the song
  /// plays is heard as no more than a moment's gap, as for a track's (`TrackChain.rewire`).
  private func rewire() {
    // Each stop with the format it takes: a plugin takes what it settled on, and gives the format of the
    // mixer after it, which turns it back into the chain's.
    var stops: [(name: String, node: AVAudioNode, input: AVAudioFormat)] = []
    for (name, node) in builtIn { stops.append((name, node, format)) }
    for slot in plugins where slot.on {
      guard let unit = slot.unit, let formats = slot.formats else { continue }
      let key = "plugin:\(slot.id) \(ObjectIdentifier(slot).hashValue)"
      stops.append((key, unit, formats.input))
      stops.append((key + " after", slot.after, formats.output))
    }
    let names = stops.map { $0.name }
    if names == wired { return }
    wired = names
    let optional: [AVAudioNode] = [eq, saturation, glue, width]
    LiveWiring.hold(input, on: keep, engine: engine, format: format)
    for node in optional where node.engine != nil {
      engine.disconnectNodeOutput(node)
      engine.disconnectNodeInput(node)
      engine.detach(node)
    }
    for slot in plugins {
      for node in [slot.unit, slot.after] {
        if let node = node, node.engine != nil {
          engine.disconnectNodeOutput(node)
          engine.disconnectNodeInput(node)
        }
      }
    }
    var path: [(node: AVAudioNode, input: AVAudioFormat)] = []
    for stop in stops { path.append((stop.node, stop.input)) }
    path.append((output, format))
    for stop in path where stop.node.engine == nil { engine.attach(stop.node) }
    for i in 0..<(path.count - 1) { engine.connect(path[i].node, to: path[i + 1].node, format: path[i + 1].input) }
    let bus = path[0].node === output ? output.nextAvailableInputBus : 0
    LiveWiring.join(input, to: [AVAudioConnectionPoint(node: path[0].node, bus: bus)], keeping: keep, engine: engine, format: path[0].input)
  }

  func apply(_ r: WholeMixRecord) {
    var used: [(String, AVAudioNode)] = [("eq", eq)]
    if r.saturationOn { used.append(("saturation", saturation)) }
    used.append(("glue", glue))
    if r.widthOn { used.append(("width", width)) }
    builtIn = used
    rewire()
    ToneEq.set(eq, on: r.eqOn, lowCut: r.eqLowCut, bands: r.eqBands)
    SaturationUnit.set(saturation, on: r.saturationOn, drive: r.saturationDrive)
    glue.bypass = !r.glueOn
    // The dynamics processor's parameters, as `TrackChain.apply` sets them: 0 threshold, 1 headroom,
    // 2 expansion ratio (1: no gate), 3 expansion threshold, 4 attack, 5 release, 6 output gain.
    let unit = glue.audioUnit
    func put(_ id: UInt32, _ value: Double) {
      AudioUnitSetParameter(unit, AudioUnitParameterID(id), kAudioUnitScope_Global, 0, AudioUnitParameterValue(value), 0)
    }
    put(0, max(-40, min(20, r.glueThreshold)))
    put(1, max(0.1, min(40, r.glueHeadroom)))
    put(2, 1)
    put(3, -100)
    put(4, max(0.0001, min(0.2, r.glueAttack)))
    put(5, max(0.01, min(3, r.glueRelease)))
    put(6, max(-40, min(40, r.glueGain)))
    WidthUnit.set(width, on: r.widthOn, sides: r.widthSides)
  }

  func detach(from engine: AVAudioEngine) {
    for slot in plugins { detach(slot, from: engine) }
    for node in [output, keep, width, glue, saturation, eq, input] where node.engine != nil { engine.detach(node) }
  }

  /// `detach`, giving back the plugins that were open: still open, for the next `load` to wire in again
  /// (`setPlugins`' `kept`) instead of opening each afresh, as `TrackChain.release` does.
  func release(from engine: AVAudioEngine) -> [PluginSlot] {
    let open = plugins.filter { $0.isOpen }
    detach(from: engine)
    return open
  }

  private func detach(_ slot: PluginSlot, from engine: AVAudioEngine) {
    if let unit = slot.unit, unit.engine != nil { engine.detach(unit) }
    if slot.after.engine != nil { engine.detach(slot.after) }
  }

  /// Seconds the plugins that are on delay the whole mix by, all told.
  var latency: Double { plugins.reduce(0) { $0 + $1.latency } }

  /// The plugin open here as `id`, if it's this Audio Unit and open.
  func plugin(_ id: String, component: String) -> PluginSlot? {
    plugins.first { $0.id == id && $0.component == component && $0.unit != nil }
  }

  /// Makes the plugins `records`, in that order, as `TrackChain.setPlugins` does for a track: ones already open are
  /// kept (with a newer settings file applied), ones the last `load` left open (`kept`) are wired in again, new ones
  /// are opened, and the rest are taken out. Asynchronous for playback (`opening` is left when each is done) and
  /// waited for in a mixdown (`now`).
  func setPlugins(_ records: [PluginRecord], clock: PluginClock, opening: DispatchGroup?, now: Bool = false, kept reusable: ((PluginRecord) -> PluginSlot?)? = nil) {
    self.clock = clock
    var next: [PluginSlot] = []
    for r in records where !r.id.isEmpty {
      if let kept = plugins.first(where: { $0.id == r.id && $0.component == PluginHost.key(r) }) ?? reusable?(r).flatMap({ self.adopt($0) ? $0 : nil }) {
        kept.on = r.on
        kept.settings.apply(r.state, to: kept.unit?.auAudioUnit)
        next.append(kept)
        continue
      }
      let slot = PluginSlot(r)
      engine.attach(slot.after)
      next.append(slot)
      if now {
        if let unit = PluginHost.openNow(r, settings: slot.settings) {
          unit.auAudioUnit.isRenderingOffline = true
          place(unit, in: slot)
        }
        slot.opening = false
        continue
      }
      opening?.enter()
      PluginHost.open(r, settings: slot.settings) { [weak self, weak slot] unit, failure in
        defer { opening?.leave() }
        guard let self = self, let slot = slot, self.plugins.contains(where: { $0 === slot }) else { return }
        slot.opening = false
        if let unit = unit {
          self.place(unit, in: slot)
        } else {
          slot.failure = failure ?? ""
        }
        self.rewire()
        self.reported?(slot.id, slot.failure)
      }
    }
    let removed = plugins.filter { old in !next.contains(where: { $0 === old }) }
    if !removed.isEmpty {
      // Off the path before they're detached; `rewire` below joins it up again.
      LiveWiring.hold(input, on: keep, engine: engine, format: format)
      wired = ["none"]
    }
    for gone in removed { detach(gone, from: engine) }
    plugins = next
    rewire()
  }

  /// Attaches a plugin a load before had open (`release`), settling its formats again if the rate changed.
  /// False when it can't be, so it's opened afresh instead. Unconfirmed without a build, as `TrackChain.adopt`.
  private func adopt(_ slot: PluginSlot) -> Bool {
    guard let unit = slot.unit, let formats = slot.formats else { return false }
    if formats.input.sampleRate != format.sampleRate || formats.output.sampleRate != format.sampleRate {
      guard let settled = PluginHost.formats(for: unit, rate: format.sampleRate) else { return false }
      slot.formats = settled
    }
    clock?.follow(unit, rate: format.sampleRate)
    engine.attach(slot.after)
    engine.attach(unit)
    return true
  }

  /// Attaches an opened plugin, once its formats are settled; one that takes neither stereo nor mono fails.
  private func place(_ unit: AVAudioUnit, in slot: PluginSlot) {
    guard let formats = PluginHost.formats(for: unit, rate: format.sampleRate) else {
      slot.failure = "It doesn't take stereo or mono sound."
      return
    }
    clock?.follow(unit, rate: format.sampleRate)
    engine.attach(unit)
    slot.unit = unit
    slot.formats = formats
  }
}

/// The song reverb and the song echo: every track's `send` sums into `bus`, which goes through `reverb`,
/// fully wet, and every track's echo send into `echoBus`, through `echo`, fully wet, both into the same
/// destination as the tracks. Built before the tracks, so each can connect its sends to them.
final class SongReverbBus {
  let bus = AVAudioMixerNode()
  let reverb = Reverb2.make()
  let echoBus = AVAudioMixerNode()
  let echo = AVAudioUnitDelay()

  init(engine: AVAudioEngine, format: AVAudioFormat, destination: AVAudioMixerNode) {
    for node in [bus, reverb, echoBus, echo] { engine.attach(node) }
    engine.connect(bus, to: reverb, format: format)
    engine.connect(reverb, to: destination, format: format)
    engine.connect(echoBus, to: echo, format: format)
    // To a mixer, `connect` takes its next free input, as the reverb's does.
    engine.connect(echo, to: destination, format: format)
    apply(SongReverbRecord())
  }

  func apply(_ r: SongReverbRecord) {
    // Off, nothing reaches it, and the reverb is bypassed so it costs nothing; bypassed, it would pass
    // the sends through dry, so the bus is silenced as well. The echo the same.
    // The level is the bus's own volume, taken before the reverb, which is fully wet and adds no level of
    // its own, so turning it down turns the whole return down. A mixer's volume stops at 1, hence 0 dB at most.
    reverb.bypass = !r.on
    bus.outputVolume = r.on ? Float(max(0, min(1, r.level))) : 0
    Reverb2.set(reverb, decay: r.decay, decayHigh: r.decayHigh, first: r.firstReflection, last: r.lastReflection)
    echo.bypass = !r.echoOn
    echoBus.outputVolume = r.echoOn ? Float(max(0, min(1, r.echoLevel))) : 0
    echo.wetDryMix = 100
    echo.delayTime = max(0, min(2, r.echoTime))
    echo.feedback = Float(max(0, min(95, r.echoFeedback)))
    echo.lowPassCutoff = Float(max(10, min(20000, r.echoLowPass)))
  }

  func detach(from engine: AVAudioEngine) {
    for node in [echo, echoBus, reverb, bus] { engine.detach(node) }
  }
}

/// One track's path to the output: its clips (and the microphone, when monitoring onto it) sum into
/// `input`, then go through its plugins that are on and open (`setPlugins`), each followed by a mixer
/// that turns its sound back into the chain's format, and its effects (EQ, the gate, compression, the
/// de-esser, saturation, distortion, the filter, echo and reverb), all in the order `MixRecord.order` gives (`rewire`), then
/// `seat` for its level and pan, and `output`, into `destination` (the transport's music mixer, or an
/// export's main mixer), and from `output` through `send` into the song reverb and through `echoSend`
/// into the song echo as well.
/// Apple's effects are always in place and bypassed while off, and so are the echo, reverb and distortion the
/// app mixes in itself (BlendedEffect.swift); the rest of the app's own are wired in only while on
/// (`switched`). `apply` only sets what it's given.
final class TrackChain {
  let input = AVAudioMixerNode()
  let eq = ToneEq.make()
  let compressor = TrackChain.dynamics()
  /// Another dynamics processor, set to expand downward only.
  let gate = TrackChain.dynamics()
  /// Turns down sharp "s" sounds (DeEsser.swift).
  let deEsser = DeEsserUnit.make()
  /// Spreads or narrows left and right (Width.swift).
  let width = WidthUnit.make()
  /// Rounds off the loudest moments and adds warmth (Saturation.swift).
  let saturation = SaturationUnit.make()
  /// A guitar amp and its speaker (Amp.swift).
  let amp = AmpUnit.make()
  /// Fewer bits and a lower sample rate for a grainy sound (Bitcrusher.swift).
  let bitcrusher = BitcrusherUnit.make()
  /// Turns the start of each note and its tail up or down (TransientShaper.swift).
  let transientShaper = TransientShaperUnit.make()
  /// A resonant band that moves with the playing (AutoWah.swift).
  let autoWah = AutoWahUnit.make()
  /// The effects that move (Modulation.swift).
  let chorus = ModulationUnit.make(.chorus)
  let doubler = ModulationUnit.make(.doubler)
  let tremolo = ModulationUnit.make(.tremolo)
  let phaser = ModulationUnit.make(.phaser)
  /// Apple's, mixed in by the app so a change of amount glides (BlendedEffect.swift).
  let distortion = BlendedEffectUnit.make(.distortion)
  /// A synth's resonant low-pass, as one band of its own (the EQ above is bypassed as a whole).
  let filter = AVAudioUnitEQ(numberOfBands: 1)
  let echo = BlendedEffectUnit.make(.echo)
  let reverb = BlendedEffectUnit.make(.reverb)
  /// The track's volume, up to +24 dB, and its pan (TrackLevel.swift).
  let seat = TrackLevelUnit.make()
  let output = AVAudioMixerNode()
  /// Silent, from `input` to `output`: keeps the players connected while `rewire` changes what's between.
  let keep = AVAudioMixerNode()
  /// How much of the track goes to the song reverb, after its level and pan.
  let send = AVAudioMixerNode()
  /// How much goes to the song echo, the same way.
  let echoSend = AVAudioMixerNode()
  /// The level and volume line as `apply` last set them, and the timeline time last followed (`follow`, `level`).
  private var gain: Double = 1
  private var line: [Double] = []
  private var levelAt: Double = 0
  /// The pan and send lines as `apply` last set them (src/core/lines.ts): empty while the track keeps its pan and send.
  private var panLine: [Double] = []
  private var sendLine: [Double] = []
  private var echoSendLine: [Double] = []
  /// The effect lines as `apply` last set them (src/core/effects.ts `nativeEffectLines`): empty while an effect keeps its setting.
  private var reverbLine: [Double] = []
  private var echoLine: [Double] = []
  private var distortionLine: [Double] = []
  private var saturationLine: [Double] = []
  private var chorusLine: [Double] = []
  private var doublerLine: [Double] = []
  private var tremoloLine: [Double] = []
  private var phaserLine: [Double] = []
  private var filterLine: [Double] = []
  private var filterSweepOctaves: Double = 3
  private var filterLowest: Double = 150
  private var distortionPreset: String?
  /// The filter's sweep as `apply` last set it: seconds per sweep (0 is still), and its top and bottom in Hz.
  private var sweepPeriod: Double = 0
  private var sweepHigh: Double = 1300
  private var sweepLow: Double = 150
  /// The song time the sweep and the moving effects' cycles count from: bar 1 (`MixRecord.cycleStart`).
  private var cycleStart: Double = 0

  /// Whether the filter is sweeping, so the transport has to move it as the timeline moves.
  var sweeping: Bool { !filter.bypass && sweepPeriod > 0 && sweepLow < sweepHigh }
  /// Whether the track's volume follows a line, so the transport has to move it as the timeline moves.
  var hasLine: Bool { line.count >= 2 }
  /// Whether its pan or a send follows a line.
  var hasPanOrSendLine: Bool { panLine.count >= 2 || sendLine.count >= 2 || echoSendLine.count >= 2 }
  /// Whether an effect's setting follows a line.
  var hasEffectLine: Bool { [reverbLine, echoLine, distortionLine, saturationLine, chorusLine, doublerLine, tremoloLine, phaserLine, filterLine].contains { $0.count >= 2 } }
  /// Whether a moving effect that keeps time with the song is on, so it has to be told where the timeline is.
  private var keepingTime: Bool { active.contains("chorus") || active.contains("tremolo") || active.contains("phaser") }
  /// Whether anything on the track changes with the timeline (`follow(at:)`).
  var moving: Bool { sweeping || hasLine || hasPanOrSendLine || hasEffectLine || keepingTime }

  var nodes: [AVAudioNode] { [input, eq, gate, compressor, transientShaper, deEsser, autoWah, saturation, distortion, amp, bitcrusher, chorus, doubler, tremolo, phaser, filter, echo, reverb, width, seat, output, keep, send, echoSend] }

  /// The effects by the names `order` uses.
  private var effects: [String: AVAudioNode] {
    ["eq": eq, "gate": gate, "compression": compressor, "transientShaper": transientShaper, "deEsser": deEsser, "autoWah": autoWah, "saturation": saturation, "distortion": distortion, "amp": amp, "bitcrusher": bitcrusher, "chorus": chorus, "doubler": doubler, "tremolo": tremolo, "phaser": phaser, "filter": filter, "echo": echo, "reverb": reverb, "width": width]
  }

  /// The usual order of the effects, after the plugins: src/core/effectOrder.ts `EFFECT_STEPS`. Change one, change the other.
  static let usualSteps = ["eq", "gate", "compression", "transientShaper", "deEsser", "autoWah", "saturation", "distortion", "amp", "bitcrusher", "chorus", "doubler", "tremolo", "phaser", "filter", "echo", "reverb", "width"]

  /// The order the chain plays in, as `apply` last set it (empty is the usual order).
  private var order: [String] = []

  /// Apple's dynamics processor: a track's compressor and gate, and the whole mix's Glue.
  static func dynamics() -> AVAudioUnitEffect {
    AVAudioUnitEffect(audioComponentDescription: AudioComponentDescription(
      componentType: kAudioUnitType_Effect,
      componentSubType: kAudioUnitSubType_DynamicsProcessor,
      componentManufacturer: kAudioUnitManufacturer_Apple,
      componentFlags: 0,
      componentFlagsMask: 0
    ))
  }

  /// Its plugins in the order they play (`setPlugins`), and the engine and format they're wired in with.
  private(set) var plugins: [PluginSlot] = []
  /// What tells them the song's tempo (PluginClock.swift).
  private var clock: PluginClock?
  private weak var engine: AVAudioEngine?
  private let format: AVAudioFormat
  /// Told when a plugin couldn't be opened (its id and why), or opened (nil): set for playback only.
  var reported: ((String, String?) -> Void)?
  /// What's wired in now, in order: each effect's name, and each plugin heard as its slot (`rewire`).
  private var wired: [String] = ["none"]
  /// Where the output goes: the whole mix, or a group's chain (`route(to:)`).
  private var destination: AVAudioMixerNode

  init(engine: AVAudioEngine, format: AVAudioFormat, destination: AVAudioMixerNode, songReverb: SongReverbBus) {
    self.engine = engine
    self.format = format
    self.destination = destination
    for node in nodes { engine.attach(node) }
    // From input to seat is `rewire`'s, in the usual order until `apply` gives another.
    engine.connect(seat, to: output, format: format)
    keep.outputVolume = 0
    engine.connect(keep, to: output, fromBus: 0, toBus: output.nextAvailableInputBus, format: format)
    // To the mix and to the song reverb at once.
    connectOutput(engine: engine)
    engine.connect(send, to: songReverb.bus, fromBus: 0, toBus: songReverb.bus.nextAvailableInputBus, format: format)
    send.outputVolume = 0
    engine.connect(echoSend, to: songReverb.echoBus, fromBus: 0, toBus: songReverb.echoBus.nextAvailableInputBus, format: format)
    echoSend.outputVolume = 0
    ToneEq.setUp(eq)
    filter.bands[0].filterType = .resonantLowPass
    filter.bands[0].bypass = false
    filter.bypass = true
    gate.bypass = true
    compressor.bypass = true
    rewire()
  }

  /// The output to `destination` and to the song reverb's and song echo's sends at once.
  private func connectOutput(engine: AVAudioEngine) {
    engine.connect(output, to: [
      AVAudioConnectionPoint(node: destination, bus: destination.nextAvailableInputBus),
      AVAudioConnectionPoint(node: send, bus: 0),
      AVAudioConnectionPoint(node: echoSend, bus: 0),
    ], fromBus: 0, format: format)
  }

  /// Sends the output to `destination` instead (a track put in a group or taken out of one while the
  /// song plays, src/core/groups.ts). Unchanged when it already goes there. Rewired the way `rewire`
  /// moves an effect while playing, so the same short gap can be heard. The bus it leaves on the old
  /// destination stays empty, and `nextAvailableInputBus` hands out another.
  func route(to destination: AVAudioMixerNode) {
    guard let engine, destination !== self.destination, destination !== input else { return }
    // Held on the send, which leads to the output too, so the track's players stay connected.
    LiveWiring.hold(output, on: send, engine: engine, format: format)
    self.destination = destination
    connectOutput(engine: engine)
  }

  func detach(from engine: AVAudioEngine) {
    for slot in plugins { detach(slot, from: engine) }
    plugins = []
    for node in nodes { engine.detach(node) }
  }

  /// `detach`, giving back the plugins that were open: still open, for the next `load` to wire in again
  /// (`setPlugins`' `kept`) instead of opening each afresh, which with a heavy plugin is a wait and can be
  /// heard. A plugin whose controls are showing stays the one they change.
  func release(from engine: AVAudioEngine) -> [PluginSlot] {
    let open = plugins.filter { $0.isOpen }
    detach(from: engine)
    return open
  }

  private func detach(_ slot: PluginSlot, from engine: AVAudioEngine) {
    if let unit = slot.unit, unit.engine != nil { engine.detach(unit) }
    if slot.after.engine != nil { engine.detach(slot.after) }
  }

  /// Seconds the plugins that are on delay the track by, all told.
  var latency: Double { plugins.reduce(0) { $0 + $1.latency } }

  /// The plugin open on this chain as `id`, if it's this Audio Unit and open.
  func plugin(_ id: String, component: String) -> PluginSlot? {
    plugins.first { $0.id == id && $0.component == component && $0.unit != nil }
  }

  /// Makes the chain's plugins `records`, in that order: ones already open are kept (with a newer settings
  /// file applied), ones the last `load` left open (`kept`) are wired in again, new ones are opened, and
  /// the rest are taken out. Opening is asynchronous for playback (`opening` is left when each is done)
  /// and waited for in a mixdown (`now`), which also renders offline.
  func setPlugins(_ records: [PluginRecord], clock: PluginClock, opening: DispatchGroup?, now: Bool = false, kept reusable: ((PluginRecord) -> PluginSlot?)? = nil) {
    guard let engine = engine else { return }
    self.clock = clock
    var next: [PluginSlot] = []
    for r in records where !r.id.isEmpty {
      if let kept = plugins.first(where: { $0.id == r.id && $0.component == PluginHost.key(r) }) ?? reusable?(r).flatMap({ self.adopt($0) ? $0 : nil }) {
        kept.on = r.on
        kept.settings.apply(r.state, to: kept.unit?.auAudioUnit)
        next.append(kept)
        continue
      }
      let slot = PluginSlot(r)
      engine.attach(slot.after)
      next.append(slot)
      if now {
        if let unit = PluginHost.openNow(r, settings: slot.settings) {
          unit.auAudioUnit.isRenderingOffline = true
          place(unit, in: slot)
        }
        slot.opening = false
        continue
      }
      opening?.enter()
      PluginHost.open(r, settings: slot.settings) { [weak self, weak slot] unit, failure in
        defer { opening?.leave() }
        guard let self = self, let slot = slot, self.plugins.contains(where: { $0 === slot }) else { return }
        slot.opening = false
        if let unit = unit {
          self.place(unit, in: slot)
        } else {
          slot.failure = failure ?? ""
        }
        self.rewire()
        self.reported?(slot.id, slot.failure)
      }
    }
    let removed = plugins.filter { old in !next.contains(where: { $0 === old }) }
    if !removed.isEmpty {
      // Off the chain before they're detached; `rewire` below joins it up again.
      LiveWiring.hold(input, on: keep, engine: engine, format: format)
      wired = ["none"]
    }
    for gone in removed { detach(gone, from: engine) }
    plugins = next
    rewire()
  }

  /// Attaches a plugin another chain had open (`release`), settling its formats again if the rate changed
  /// (headphones in or out between loads). False when it can't be, so it's opened afresh instead.
  /// Unconfirmed without a build: that a plugin detached from the engine and attached again plays as it
  /// did, and that its bus formats can be set once it's detached. If a reloaded song's plugin is silent or
  /// sounds wrong until the song is opened again, this is why.
  private func adopt(_ slot: PluginSlot) -> Bool {
    guard let engine = engine, let unit = slot.unit, let formats = slot.formats else { return false }
    if formats.input.sampleRate != format.sampleRate || formats.output.sampleRate != format.sampleRate {
      guard let settled = PluginHost.formats(for: unit, rate: format.sampleRate) else { return false }
      slot.formats = settled
    }
    clock?.follow(unit, rate: format.sampleRate)
    engine.attach(slot.after)
    engine.attach(unit)
    return true
  }

  /// Attaches an opened plugin, once its formats are settled; one that takes neither stereo nor mono fails.
  private func place(_ unit: AVAudioUnit, in slot: PluginSlot) {
    guard let engine = engine else { return }
    guard let formats = PluginHost.formats(for: unit, rate: format.sampleRate) else {
      slot.failure = "It doesn't take stereo or mono sound."
      return
    }
    clock?.follow(unit, rate: format.sampleRate)
    engine.attach(unit)
    slot.unit = unit
    slot.formats = formats
  }

  /// Wires input, the effects and the plugins that are on and open, in `order`, then the seat. Unconfirmed
  /// without a build: that changing these connections while the engine runs (a plugin switched on
  /// mid-song, a step moved in the Order list) is heard as no more than a moment's gap. AVAudioEngine
  /// allows connections to change while it runs; how it sounds isn't known.
  private func rewire() {
    guard let engine = engine else { return }
    let steps = order.isEmpty ? plugins.map { "plugin:" + $0.id } + Self.usualSteps : order
    let heard = steps.compactMap { step -> String? in
      if effects[step] != nil { return wiredIn(step) ? step : nil }
      guard let slot = plugins.first(where: { "plugin:" + $0.id == step }), slot.on, slot.unit != nil, slot.formats != nil else { return nil }
      return "\(step) \(ObjectIdentifier(slot).hashValue)"
    }
    // Only when what's wired changes: `setMix` calls this on every volume drag.
    if heard == wired { return }
    wired = heard
    LiveWiring.hold(input, on: keep, engine: engine, format: format)
    for node in effects.values { engine.disconnectNodeOutput(node) }
    for slot in plugins {
      if let unit = slot.unit, unit.engine != nil { engine.disconnectNodeOutput(unit) }
      if slot.after.engine != nil { engine.disconnectNodeOutput(slot.after) }
    }
    var last: AVAudioNode = input
    // What `input` plays into, connected last, once everything after it is.
    var first: (node: AVAudioNode, format: AVAudioFormat)?
    func link(_ node: AVAudioNode, _ format: AVAudioFormat) {
      if last === input { first = (node, format) } else { engine.connect(last, to: node, format: format) }
    }
    for step in steps {
      if let node = effects[step] {
        if wiredIn(step) {
          link(node, format)
          last = node
        }
        continue
      }
      guard let slot = plugins.first(where: { "plugin:" + $0.id == step }), slot.on, let unit = slot.unit, let formats = slot.formats else { continue }
      link(unit, formats.input)
      engine.connect(unit, to: slot.after, format: formats.output)
      last = slot.after
    }
    link(seat, format)
    if let first = first {
      LiveWiring.join(input, to: [AVAudioConnectionPoint(node: first.node, bus: 0)], keeping: keep, engine: engine, format: first.format)
    }
  }

  /// The effects that are turned on, by the names `order` uses.
  private var active: Set<String> = []
  /// The app's own units, wired in only while on, so off they cost nothing. Apple's effects (BlendedEffect.swift's too) stay wired in
  /// and are bypassed instead; turning one of these on or off while playing rewires the chain (`rewire`).
  private static let switched: Set<String> = ["transientShaper", "deEsser", "autoWah", "saturation", "amp", "bitcrusher", "chorus", "doubler", "tremolo", "phaser", "width"]
  private func wiredIn(_ step: String) -> Bool { !Self.switched.contains(step) || active.contains(step) }

  func apply(_ m: MixRecord) {
    order = m.order
    var on: Set<String> = []
    for (name, isOn) in [("eq", m.eqOn), ("gate", m.gateOn), ("compression", m.compOn), ("transientShaper", m.transientShaperOn), ("deEsser", m.deEssOn), ("autoWah", m.autoWahOn), ("saturation", m.saturationOn), ("distortion", m.distortionOn), ("amp", m.ampOn), ("bitcrusher", m.bitcrusherOn), ("chorus", m.chorusOn), ("doubler", m.doublerOn), ("tremolo", m.tremoloOn), ("phaser", m.phaserOn), ("filter", m.filterOn), ("echo", m.echoOn), ("reverb", m.reverbOn), ("width", m.widthOn)] where isOn { on.insert(name) }
    active = on
    rewire()
    gain = max(0, m.gain)
    line = m.volumeLine.count % 2 == 0 ? m.volumeLine : []
    level(at: levelAt)
    TrackLevelUnit.setPan(seat, m.pan)
    send.outputVolume = Float(max(0, min(1, m.send)))
    echoSend.outputVolume = Float(max(0, min(1, m.echoSend)))
    let pairs: ([Double]) -> [Double] = { $0.count % 2 == 0 ? $0 : [] }
    panLine = pairs(m.panLine)
    sendLine = pairs(m.sendLine)
    echoSendLine = pairs(m.echoSendLine)
    panAndSend(at: levelAt)
    reverbLine = pairs(m.reverbLine)
    echoLine = pairs(m.echoLine)
    distortionLine = pairs(m.distortionLine)
    saturationLine = pairs(m.saturationLine)
    chorusLine = pairs(m.chorusLine)
    doublerLine = pairs(m.doublerLine)
    tremoloLine = pairs(m.tremoloLine)
    phaserLine = pairs(m.phaserLine)
    filterLine = pairs(m.filterLine)
    filterSweepOctaves = max(0, m.filterSweepOctaves)
    filterLowest = max(20, m.filterLowest)

    ToneEq.set(eq, on: m.eqOn, lowCut: m.eqLowCut, bands: m.eqBands)

    // The dynamics processor's parameters (AudioUnitParameters.h): 0 threshold (dB), 1 headroom (dB),
    // 2 expansion ratio and 3 expansion threshold (dB), 4 attack and 5 release (seconds), 6 output gain
    // (dB; once named OverallGain, now OutputGain).
    func put(_ effect: AVAudioUnitEffect, _ id: UInt32, _ value: Double) {
      AudioUnitSetParameter(effect.audioUnit, AudioUnitParameterID(id), kAudioUnitScope_Global, 0, AudioUnitParameterValue(value), 0)
    }
    compressor.bypass = !m.compOn
    put(compressor, 0, max(-40, min(20, m.compThreshold)))
    put(compressor, 1, max(0.1, min(40, m.compHeadroom)))
    put(compressor, 2, 1)
    put(compressor, 3, -100)
    put(compressor, 4, max(0.0001, min(0.2, m.compAttack)))
    put(compressor, 5, max(0.01, min(3, m.compRelease)))
    put(compressor, 6, max(-40, min(40, m.compGain)))

    // The gate squeezes nothing (its threshold is the most the unit takes, above anything a track plays)
    // and only expands under its own level. Unconfirmed without a build and a listen: that expansion at
    // this ratio is heard as a gate. If the gaps don't go quiet, this is why.
    gate.bypass = !m.gateOn
    put(gate, 0, 20)
    put(gate, 1, 12)
    put(gate, 2, max(1, min(50, m.gateRatio)))
    put(gate, 3, max(-120, min(0, m.gateThreshold)))
    put(gate, 4, max(0.0001, min(0.2, m.gateAttack)))
    put(gate, 5, max(0.01, min(3, m.gateRelease)))
    put(gate, 6, 0)

    // Its own switch rather than `bypass`, which the unit doesn't read: off, it passes the sound through.
    if let tree = deEsser.auAudioUnit.parameterTree {
      func put(_ p: DeEsserUnit.Param, _ value: Double) { tree.parameter(withAddress: p.rawValue)?.value = AUValue(value) }
      put(.frequency, max(1000, min(16000, m.deEssFrequency)))
      put(.threshold, max(-40, min(0, m.deEssThreshold)))
      put(.range, max(0, min(20, m.deEssRange)))
      put(.ratio, max(1, min(20, m.deEssRatio)))
      put(.attack, max(0.0001, min(0.1, m.deEssAttack)))
      put(.release, max(0.005, min(1, m.deEssRelease)))
      put(.on, m.deEssOn ? 1 : 0)
    }
    WidthUnit.set(width, on: m.widthOn, sides: m.widthSides)
    SaturationUnit.set(saturation, on: m.saturationOn, drive: m.saturationDrive)
    AmpUnit.set(amp, on: m.ampOn, values: m.ampValues)
    AutoWahUnit.set(autoWah, on: m.autoWahOn, drive: m.autoWahDrive, q: m.autoWahQ, up: m.autoWahUp, mix: m.autoWahMix)
    TransientShaperUnit.set(transientShaper, on: m.transientShaperOn, attack: m.transientShaperAttack, sustain: m.transientShaperSustain)
    BitcrusherUnit.set(bitcrusher, on: m.bitcrusherOn, bits: m.bitcrusherBits, hold: m.bitcrusherHold, mix: m.bitcrusherMix)
    ModulationUnit.set(chorus, on: m.chorusOn, amount: m.chorusAmount, period: m.chorusPeriod, option: false)
    ModulationUnit.set(doubler, on: m.doublerOn, amount: m.doublerAmount, period: 0, option: m.doublerSpread)
    ModulationUnit.set(tremolo, on: m.tremoloOn, amount: m.tremoloAmount, period: m.tremoloPeriod, option: m.tremoloChoppy)
    ModulationUnit.set(phaser, on: m.phaserOn, amount: m.phaserAmount, period: m.phaserPeriod, option: false)

    if m.distortionOn, distortionPreset != m.distortionPreset {
      distortionPreset = m.distortionPreset
      BlendedEffectUnit.load(distortion, preset: Self.distortionPreset(m.distortionPreset))
    }
    BlendedEffectUnit.setMix(distortion, m.distortionMix)
    BlendedEffectUnit.set(distortion, on: m.distortionOn)

    filter.bypass = !m.filterOn
    // Unconfirmed without a build: Apple's docs list bandwidth as the setting for a resonant low-pass,
    // and this reads it as how sharp the resonance is. If Resonance changes nothing, this is why.
    filter.bands[0].bandwidth = Float(max(0.05, min(5, m.filterBandwidth)))
    sweepHigh = max(20, min(20000, m.filterFrequency))
    sweepLow = max(20, min(20000, m.filterSweepLow))
    sweepPeriod = max(0, m.filterSweepPeriod)
    cycleStart = max(0, m.cycleStart)
    // Still, the cutoff is the brightness; sweeping, the transport sets it (`sweep(at:)`).
    if !sweeping { filter.bands[0].frequency = Float(sweepHigh) }

    // AudioUnitParameters.h's kDelayParam_...: 1 the time (s), 2 the feedback (%), 3 the low-pass (Hz).
    BlendedEffectUnit.set(echo, 1, max(0, min(2, m.echoTime)))
    BlendedEffectUnit.set(echo, 2, max(-100, min(100, m.echoFeedback)))
    BlendedEffectUnit.set(echo, 3, max(10, min(20000, m.echoLowPass)))
    BlendedEffectUnit.setMix(echo, m.echoMix)
    BlendedEffectUnit.set(echo, on: m.echoOn)

    for (id, value) in Reverb2.settings(decay: m.reverbDecay, decayHigh: m.reverbDecayHigh, first: m.reverbFirstReflection, last: m.reverbLastReflection) { BlendedEffectUnit.set(reverb, id, value) }
    BlendedEffectUnit.setMix(reverb, m.reverbMix)
    BlendedEffectUnit.set(reverb, on: m.reverbOn)

    // A line sets its effect's setting in place of what was just set, from where the timeline is.
    effectLines(at: levelAt)
  }

  /// How many dB the compressor is turning down now, or nil while it's off. Read from the dynamics
  /// processor's CompressionAmount, which AudioUnitParameters.h lists as a read-only parameter in dB
  /// (`kDynamicsProcessorParam_CompressionAmount`, 1000). Unconfirmed without a build: that it's still
  /// read at that id and which sign it carries (src/core/meters.ts `squeezeOf` takes either). If the
  /// meter stays at 0 while the track is squeezed, this is why.
  var squeeze: Double? {
    guard !compressor.bypass else { return nil }
    var value = AudioUnitParameterValue(0)
    let status = AudioUnitGetParameter(compressor.audioUnit, AudioUnitParameterID(1000), kAudioUnitScope_Global, 0, &value)
    return status == noErr ? Double(value) : nil
  }

  /// Sets each effect setting that follows a line for timeline time `t` (src/core/effects.ts
  /// `nativeEffectLines`, read as `lineDb` reads the volume line). The filter's line moves the top of
  /// its sweep, the bottom `filterSweepOctaves` under it, as src/core/effects.ts `nativeEffects` places it.
  func effectLines(at t: Double) {
    if reverbLine.count >= 2 { BlendedEffectUnit.setMix(reverb, Self.lineDb(reverbLine, at: t)) }
    if echoLine.count >= 2 { BlendedEffectUnit.setMix(echo, Self.lineDb(echoLine, at: t)) }
    if distortionLine.count >= 2 { BlendedEffectUnit.setMix(distortion, Self.lineDb(distortionLine, at: t)) }
    if saturationLine.count >= 2 { SaturationUnit.setDrive(saturation, Self.lineDb(saturationLine, at: t)) }
    if chorusLine.count >= 2 { ModulationUnit.setAmount(chorus, Self.lineDb(chorusLine, at: t)) }
    if doublerLine.count >= 2 { ModulationUnit.setAmount(doubler, Self.lineDb(doublerLine, at: t)) }
    if tremoloLine.count >= 2 { ModulationUnit.setAmount(tremolo, Self.lineDb(tremoloLine, at: t)) }
    if phaserLine.count >= 2 { ModulationUnit.setAmount(phaser, Self.lineDb(phaserLine, at: t)) }
    if filterLine.count >= 2 {
      sweepHigh = max(20, min(20000, pow(2, Self.lineDb(filterLine, at: t))))
      sweepLow = max(filterLowest, sweepHigh / pow(2, filterSweepOctaves))
      if !sweeping { filter.bands[0].frequency = Float(sweepHigh) }
    }
  }

  /// Sets the sweeping filter's cutoff for timeline time `t`. The same formula as src/core/effects.ts
  /// `sweepFrequency` (open on bar 1's downbeat, `cycleStart`, and every period either side, at the bottom
  /// halfway, on a log scale); change one, change the other.
  func sweep(at t: Double) {
    guard sweeping else { return }
    let position = 0.5 + 0.5 * cos(2 * Double.pi * (t - cycleStart) / sweepPeriod)
    filter.bands[0].frequency = Float(sweepLow * pow(sweepHigh / sweepLow, position))
  }

  /// Moves whatever follows the timeline (a sweeping filter, the volume line, the other lines, the
  /// moving effects that keep time with the song) to timeline time `t`.
  func follow(at t: Double) {
    levelAt = t
    // Their cycles count from bar 1, as src/core/effects.ts `cycleTime` does.
    if keepingTime { for unit in [chorus, tremolo, phaser] { ModulationUnit.setTime(unit, t - cycleStart) } }
    if hasEffectLine { effectLines(at: t) }
    sweep(at: t)
    if hasLine { level(at: t) }
    if hasPanOrSendLine { panAndSend(at: t) }
  }

  /// Sets the pan and the sends for timeline time `t` from their lines, where they have one
  /// (src/core/lines.ts `lineValueAt`, the same formula as `lineDb`).
  func panAndSend(at t: Double) {
    if panLine.count >= 2 { TrackLevelUnit.setPan(seat, Self.lineDb(panLine, at: t)) }
    if sendLine.count >= 2 { send.outputVolume = Float(max(0, min(1, Self.lineDb(sendLine, at: t)))) }
    if echoSendLine.count >= 2 { echoSend.outputVolume = Float(max(0, min(1, Self.lineDb(echoSendLine, at: t)))) }
  }

  /// Sets the level for timeline time `t`: the track's gain times its volume line there, up to +24 dB in all.
  func level(at t: Double) {
    levelAt = t
    TrackLevelUnit.setGain(seat, gain * pow(10, Self.lineDb(line, at: t) / 20))
  }

  /// The line's dB at timeline time `t`, from its points (time, dB, time, dB...): the same formula as
  /// src/core/volume.ts `lineDbAt` (flat before the first point and after the last, straight in dB
  /// between); change one, change the other. A pan or send line is read the same way (`lineValueAt`).
  static func lineDb(_ line: [Double], at t: Double) -> Double {
    let n = line.count / 2
    guard n > 0 else { return 0 }
    if t <= line[0] { return line[1] }
    for i in 1..<n {
      let bAt = line[2 * i]
      if t < bAt {
        let aAt = line[2 * i - 2], aDb = line[2 * i - 1], bDb = line[2 * i + 1]
        return aDb + (bDb - aDb) * (t - aAt) / (bAt - aAt)
      }
    }
    return line[2 * n - 1]
  }

  /// Every one of Apple's presets, by its case's name (src/core/effects.ts `DISTORTION_PRESET` says which sound is which).
  static func distortionPreset(_ name: String) -> AVAudioUnitDistortionPreset {
    switch name {
    case "drumsBitBrush": return .drumsBitBrush
    case "drumsBufferBeats": return .drumsBufferBeats
    case "drumsLoFi": return .drumsLoFi
    case "multiBrokenSpeaker": return .multiBrokenSpeaker
    case "multiCellphoneConcert": return .multiCellphoneConcert
    case "multiDecimated1": return .multiDecimated1
    case "multiDecimated2": return .multiDecimated2
    case "multiDecimated3": return .multiDecimated3
    case "multiDecimated4": return .multiDecimated4
    case "multiDistortedFunk": return .multiDistortedFunk
    case "multiDistortedCubed": return .multiDistortedCubed
    case "multiDistortedSquared": return .multiDistortedSquared
    case "multiEcho1": return .multiEcho1
    case "multiEcho2": return .multiEcho2
    case "multiEchoTight1": return .multiEchoTight1
    case "multiEchoTight2": return .multiEchoTight2
    case "multiEverythingIsBroken": return .multiEverythingIsBroken
    case "speechAlienChatter": return .speechAlienChatter
    case "speechCosmicInterference": return .speechCosmicInterference
    case "speechGoldenPi": return .speechGoldenPi
    case "speechRadioTower": return .speechRadioTower
    case "speechWaves": return .speechWaves
    default: return .multiDistortedSquared
    }
  }
}

/// One stretch of a loaded clip to play, from src/core/loop.ts: `clip` is its index in the list `load`
/// was given, `at` the timeline time it starts, `offset` how far into the file, `length` how much.
/// Playing a song straight through is one segment per clip (`songSegments`); a loop is the same
/// clip's segment repeated once per pass (`loopSegments`). A piece of a fade (`withFades`) ramps its
/// level in a straight line from `gainFrom` at its start to `gainTo` at its end; both are 1 otherwise.
struct SegmentRecord: Record {
  @Field var clip: Int = 0
  @Field var at: Double = 0
  @Field var offset: Double = 0
  @Field var length: Double = 0
  @Field var gainFrom: Double = 1
  @Field var gainTo: Double = 1

  /// As `scheduleSegment` (SegmentPlayer.swift) takes it.
  var played: PlayedSegment { PlayedSegment(at: at, offset: offset, length: length, gainFrom: gainFrom, gainTo: gainTo) }
}

/// Another arrangement for what's playing to turn into (`rearrange`), worked out by src/core/run.ts `rearranged`.
struct RearrangeRecord: Record {
  /// Every clip of it, as `load` takes them, in the order later `segments` count them.
  @Field var clips: [ClipRecord] = []
  /// For each of `clips`, the clip loaded now that goes on playing it as it is, by its place, or -1 for a player of its own from `at`.
  @Field var kept: [Int] = []
  /// What the clips that aren't kept play, by their place in `clips`, already rising from silence where they start mid-sound.
  @Field var segments: [SegmentRecord] = []
  /// When it changes over, in the new run's time.
  @Field var at: Double = 0
  /// How far on the new run's time is from the one playing (Loop turned off part way round).
  @Field var shift: Double = 0
  /// How long the clips that aren't kept take to fall silent from `at`; 0 to have them silent just before it.
  @Field var fade: Double = 0
}

/// What `export` and `measure` render, apart from the clips, the mix and the rest that are arguments of
/// their own. One record, because a native function takes ten arguments at most (ExpoModulesCore's
/// `Conversions.toTuple`) and rejects a call with more: tests/nativeArguments.test.ts counts them.
struct RenderRecord: Record {
  /// Seconds to render.
  @Field var length: Double = 0
  /// The song time the mix starts at (a section's start, the first merged clip's), so sweeps and lines are where they are in the song.
  @Field var from: Double = 0
  /// Seconds rendered first and left out of what's kept and measured (src/core/plugins.ts `withLeadIn`):
  /// a track started early for its plugins' delay begins before the render does. `from` is where those start.
  @Field var skip: Double = 0
  /// src/core/loudness.ts `kWeightingList` at `exportRate`.
  @Field var kWeights: [Double] = []
  /// Its `truePeakFilter`; empty to skip the true peak.
  @Field var truePeak: [Double] = []
  /// `export` only: the file's name in <temp>/Exports, without its extension.
  @Field var name: String = ""
  /// `export` only: "aac", "lossless" or "wav".
  @Field var format: String = "aac"
}

/// One piece of a joined file (Join.swift `JoinPiece`, src/core/albumMaster.ts `Piece`), with the path of the render it's cut from.
struct PieceRecord: Record {
  @Field var path: String = ""
  @Field var from: Double = 0
  @Field var length: Double = 0
  @Field var at: Double = 0
  @Field var fadeIn: Double = 0
  @Field var fadeOut: Double = 0
}

/// The file `join` writes: how long, its name in <temp>/Exports without the extension, and its format as `export` takes it.
struct JoinRecord: Record {
  @Field var length: Double = 0
  @Field var name: String = ""
  @Field var format: String = "aac"
}

/// What happens to the whole mix, from src/core/mixdown.ts `masterPlan`: `preGain` dB into Apple's peak
/// limiter (which stops at full scale) when `limiter` is on, then every sample scaled by `gain`.
struct MasterRecord: Record {
  @Field var limiter: Bool = false
  @Field var preGain: Double = 0
  @Field var gain: Double = 1
}

/// Measures a render as it goes, for src/core/loudness.ts: the loudest sample, the mean square of
/// every 100 ms after BS.1770's K-weighting (the two biquads `kWeights` gives, b0 b1 b2 a1 a2 each),
/// summed over the channels, and the true peak: the loudest the wave gets between samples too, found by
/// running each of `truePeak`'s four phases (`truePeakFilter`, newest sample first) over the last
/// samples. A last stretch shorter than 100 ms is left out, as the standard does.
final class LoudnessMeter {
  private let coefficients: [Double]
  private let perBlock: Int
  private let oversample: [Double]
  private let taps: Int
  /// Each channel's two filters' state: x1, x2, y1, y2 for the shelf, then for the high-pass.
  private var state: [[Double]] = []
  /// Each channel's last `taps` samples, as a ring that `ringAt` writes next.
  private var ring: [[Double]] = []
  private var ringAt = 0
  private var sum: Double = 0
  private var filled = 0
  private(set) var peak: Float = 0
  private(set) var truePeak: Double = 0
  private(set) var blocks: [Double] = []

  init(kWeights: [Double], truePeak filter: [Double], rate: Double) {
    coefficients = kWeights.count == 10 ? kWeights : [1, 0, 0, 0, 0, 1, 0, 0, 0, 0]
    perBlock = max(1, Int(rate * 0.1))
    oversample = filter.count % 4 == 0 ? filter : []
    taps = oversample.count / 4
  }

  func add(_ buffer: AVAudioPCMBuffer) {
    guard let data = buffer.floatChannelData else { return }
    let channels = Int(buffer.format.channelCount)
    while state.count < channels { state.append([Double](repeating: 0, count: 8)) }
    while ring.count < channels { ring.append([Double](repeating: 0, count: max(1, taps))) }
    let c = coefficients
    for i in 0..<Int(buffer.frameLength) {
      var square: Double = 0
      for ch in 0..<channels {
        let x = data[ch][i]
        peak = max(peak, abs(x))
        if taps > 0 {
          ring[ch][ringAt] = Double(x)
          for p in 0..<4 {
            var y: Double = 0
            for k in 0..<taps { y += oversample[p * taps + k] * ring[ch][(ringAt - k + taps) % taps] }
            truePeak = max(truePeak, abs(y))
          }
        }
        var st = state[ch]
        let x0 = Double(x)
        let y0 = c[0] * x0 + c[1] * st[0] + c[2] * st[1] - c[3] * st[2] - c[4] * st[3]
        st[1] = st[0]; st[0] = x0; st[3] = st[2]; st[2] = y0
        let z0 = c[5] * y0 + c[6] * st[4] + c[7] * st[5] - c[8] * st[6] - c[9] * st[7]
        st[5] = st[4]; st[4] = y0; st[7] = st[6]; st[6] = z0
        state[ch] = st
        square += z0 * z0
      }
      if taps > 0 { ringAt = (ringAt + 1) % taps }
      sum += square
      filled += 1
      if filled == perBlock {
        blocks.append(sum / Double(perBlock))
        sum = 0
        filled = 0
      }
    }
  }

  var report: [String: Any] { ["peak": Double(peak), "truePeak": max(truePeak, Double(peak)), "blocks": blocks] }
}

/// What the lock screen shows (src/core/nowPlaying.ts `nowPlayingInfo`): every value is decided there.
struct NowPlayingRecord: Record {
  @Field var title: String = ""
  @Field var detail: String = ""
  /// Seconds; 0 for none (a loop).
  @Field var length: Double = 0
  @Field var at: Double = 0
  @Field var rate: Double = 0
  @Field var playing: Bool = false
  /// "#RRGGBB", the song's color, and the letter on its tile: drawn as the picture.
  @Field var color: String = ""
  @Field var letter: String = ""
  /// Seconds Back and Forward jump; 0 turns them and dragging off.
  @Field var skip: Double = 0
}

struct ClickRecord: Record {
  @Field var time: Double = 0
  @Field var accent: Bool = false
  @Field var medium: Bool = false

  var click: Click { Click(time: time, accent: accent, medium: medium) }
}

/// The engine behind layering: it plays every clip of a song in sync and records a new take while they
/// play. It decides nothing. Where a clip sits, what the metronome clicks and where a recording lands
/// are all worked out in src/core/timeline.ts and handed over; this only schedules them sample-exactly.
///
/// The graph: one `AVAudioPlayerNode` per clip (so each can have its own file format), into one
/// `TrackChain` per track (its effects, volume and pan), with the song reverb (`SongReverbBus`, which
/// every chain also sends some of itself to), through the whole mix's EQ, Glue and width (`WholeMixBus`), into
/// `musicMixer` with the click player, then through `timePitch` (slower or in another key, src/core/speed.ts; in the graph only while it changes something)
/// and `monoCheck` (Hear in mono, in the graph only while `setMono` has it on) into the main mixer. Monitoring without a track goes straight to the main mixer.
/// `load` rebuilds it while stopped; `play` and `record` start every player at one host time.
///
/// Timeline times are seconds. Playback begins at `startAt` (the count-in is before the song's own
/// position), so a node's sample time 0 is timeline time `startAt`.
///
/// Recording goes to a temporary file in 24-bit PCM (.caf), which can still be read if the app is killed
/// mid-take (src/core/recovery.ts brings it back on the next launch). When the recording stops it is
/// converted to 24-bit lossless ALAC (.m4a), or left as the .caf if that fails. JS moves it into the
/// song's folder (src/core/library.ts `importRecording`).
/// `stop` reports when the first sample arrived on the timeline and the latencies iOS reports, and
/// `placeRecording` (timeline.ts) moves the take back by the delay.
public class SongAudioModule: Module {
  /// Replaced only by `rebuildEngine`.
  private var engine = AVAudioEngine()
  /// Whether the audio hardware changed since the last `load`, whose nodes are wired in the format it had
  /// then. JS reads it (`loadIsStale`) before playing what's already loaded.
  private var loadStale = false
  private var chains: [String: TrackChain] = [:]
  /// The song reverb the chains send to, made fresh with them by `load`.
  private var songReverb: SongReverbBus?
  /// The whole mix's EQ and Glue the chains and the song reverb go through, made fresh with them by `load`.
  private var wholeMix: WholeMixBus?
  private var clips: [(player: AVAudioPlayerNode, stage: AVAudioUnit?, file: AVAudioFile, clip: ClipRecord)] = []
  /// Players a `rearrange` put others in the place of, still holding their queues until they are let go, so a
  /// stop in between stops them too.
  private var retiring: [ClipLeaving] = []
  /// The metronome and the count-in (Clicks.swift).
  private let clicks = ClickTrack()
  private let musicMixer = AVAudioMixerNode()
  /// Silent, from `musicMixer` to the main mixer: keeps the players connected while `wireOutput` changes what's between.
  private let musicKeep = AVAudioMixerNode()
  private var musicKeepFormat: AVAudioFormat?
  private let timePitch = AVAudioUnitTimePitch()
  /// Hear in mono (`setMono`): the music summed to mono on its way out, for listening only. Share mix never has it.
  /// Made on first use.
  private lazy var monoCheck = WidthUnit.make()
  /// How fast the timeline goes (1 is real time), as `setSpeed` last set it.
  private var rate: Double = 1 { didSet { tellClock() } }
  private let transcriber = Transcriber()
  /// The synth a Keys track is played on live while a keyboard is open (Synth.swift, `armKeys`). While it's
  /// armed the engine runs with nothing playing, so a key sounds at once.
  private let keys = LiveKeys()
  /// The instrument from another app a Keys track plays on, while one is in use (Plugins.swift).
  private let instrument = HeldInstrument()
  /// Whether JS is playing the track's notes through it while its controls are open (`showPlugin`).
  private var auditioning = false
  /// Where instruments' sounds are made (`renderInstrument`): seconds of work each, so not on the queue every
  /// other call waits its turn on. The ids asked to stop are read from it, under the lock.
  private let instrumentQueue = DispatchQueue(label: "tinpan.instrument", qos: .userInitiated)
  private let instrumentLock = NSLock()
  private var cancelledInstruments = Set<String>()
  /// What plays while the microphone records over the speaker, and taking it out of the recording after (SongRemovalFile.swift).
  private let played = PlayedTap()
  private let removalQueue = DispatchQueue(label: "tinpan.song-removal", qos: .utility)
  private let removalLock = NSLock()
  private var stoppedRemovals = Set<String>()
  /// MIDI keyboards playing the synth while it's armed (MidiInput.swift).
  private let midi = MidiInput()
  /// The drum sounds a tap plays while the Drums editor is open (Hits.swift, `armHits`). Like the synth,
  /// while they're armed the engine runs with nothing playing, so a tap sounds at once.
  private let hits = LiveHits()
  /// Whether the synth or the drum sounds want the engine running with nothing playing.
  private var live: Bool { keys.armed || hits.armed }
  /// Carries the microphone to the output while recording, when monitoring is on (`shouldMonitor`).
  private let monitorMixer = AVAudioMixerNode()
  private var monitoring = false
  /// The engine the microphone is recorded through when the song was already playing (`recordLive`), and what
  /// carries it to the track's effects on this one. Nil for a recording started from a stop, which is on `engine`.
  private var liveRecorder: AVAudioEngine?
  private let liveMonitor = LiveMonitor()
  /// A guitar plugged in and heard through its own effects, on an engine of its own (Guitar.swift, `openGuitar`).
  private let guitar = Guitar()
  /// Whether the recording going is of what the guitar's engine hears, and whether the tuner listens to it too.
  private var recordingGuitar = false
  private var tuningGuitar = false
  /// The loudest the guitar has been since it was last said (`onGuitarLevel`), on its tap's thread.
  private var guitarPeak: Float = 0
  private var guitarSaidAt: Double = 0
  /// The microphone while the song plays and nothing records (`listen`), and what each time it listened left for `takeListened`.
  private let listening = Listening()
  private var listened: [[String: Any]] = []

  /// The transport: when playback started (host time) and the timeline time it started at.
  private var startHost: UInt64 = 0 { didSet { tellClock() } }
  private var startAt: Double = 0 { didSet { tellClock() } }
  private var running = false { didSet { tellClock() } }
  /// Tells the plugins the song's tempo and where playback is (PluginClock.swift).
  private let clock = PluginClock()

  /// The open `openRead` and `openWrite` sessions, by id. Functions can run on more than one thread.
  private let sampleLock = NSLock()
  private var sampleReaders: [String: SampleReader] = [:]
  private var sampleWriters: [String: SampleWriter] = [:]

  private func endRead(_ id: String) {
    sampleLock.lock()
    sampleReaders[id] = nil
    sampleLock.unlock()
  }

  /// Takes a write session out of the open ones; its file is closed (its header written) as the writer
  /// is let go, here, before the path goes back to JavaScript. Without `keep` the file is deleted.
  @discardableResult
  private func endWrite(_ id: String, keep: Bool) -> String? {
    sampleLock.lock()
    let writer = sampleWriters.removeValue(forKey: id)
    sampleLock.unlock()
    guard let writer = writer else { return nil }
    writer.close()
    // A file with no sound in it is refused, as a whole sound written at once always was.
    if keep && writer.frames > 0 { return writer.path }
    try? FileManager.default.removeItem(atPath: writer.path)
    return nil
  }

  /// Touched from the tap's thread as well as the main queue.
  private let recordLock = NSLock()
  /// The files being written: one, holding every channel the input node gives (a recording from the one
  /// input the phone chooses), or one per input of an audio interface (`recordInputs`).
  private var recordOutputs: [RecordOutput] = []
  private var recordRate: Double = 0
  private var firstSampleHost: UInt64?
  private var recordedFrames: AVAudioFramePosition = 0
  private var lastLevelAt: Double = 0
  private var levelPeak: Float = 0
  /// What a recording that ended by itself (a call, headphones pulled out) left for `stop` to return.
  private var finished: [String: Any]?

  /// The tuner: the microphone, averaged down to about 12 kHz, sent to JS in overlapping windows
  /// (`onSamples`) for src/core/tuner.ts to find the pitch in. Touched only on the tap's thread once on.
  private var tuning = false
  private var tunerSamples: [Float] = []
  private var tunerStep = 1
  private var tunerRate: Double = 0
  private static let tunerWindow = 2048

  private var observers: [NSObjectProtocol] = []
  /// The lock screen's buttons, as added to `MPRemoteCommandCenter`, to remove when the module goes.
  private var remoteTargets: [(MPRemoteCommand, Any)] = []
  /// The last picture drawn for the lock screen, by color and letter, so it's drawn once per song.
  private var nowPlayingArt: (key: String, art: MPMediaItemArtwork)?
  /// Moves sweeping filters and volume lines along with the timeline while the transport runs, 100 times a second.
  private var sweepTimer: Timer?
  /// The section looping now (`setSweepLoop`), so a filter sweep follows song time round it the way the
  /// music does (src/core/loop.ts `loopTime`), not the run time of the unrolled passes. 0 long is none.
  private var sweepLoopStart: Double = 0 { didSet { tellClock() } }
  private var sweepLoopLength: Double = 0 { didSet { tellClock() } }
  /// What iOS reported for the output and input when the recording began, for placing it: a recording
  /// ended by headphones disconnecting must be moved back by the delay it was made with.
  private var recordRoute: [String: Any]?
  /// Set once a write to the recording fails (the device is full), so it's ended only once.
  private var writeFailed = false

  /// Which microphone records and how, as `setInputOptions` last gave it; applied by `activateSession`.
  private var inputOptions = InputOptionsRecord()
  /// The choice `activateSession` last applied ("uid|stereo|raw"), so it's changed only when it changed.
  private var appliedInput: String?
  /// Until when (`Self.now()`, seconds) a configuration change is taken to be the one `activateSession`
  /// just made, before the engine started: see the observer in `OnCreate`.
  private var ownConfigUntil: Double = 0
  /// The kind of output (`outputKind`) when the session was last activated or the route last changed, so a
  /// route change can say what it changed from.
  private var lastOutput: String?
  /// Whether `activateSession` last turned the iPhone microphone's stereo on, so it's turned off only then.
  private var stereoApplied = false
  /// Whether `applyInputCount` has asked for more inputs, so it is put back when none are armed any more.
  private var inputCountApplied = false

  /// The meters (`onMeters`): what each chain's and the mix's taps heard since the last report, filled
  /// on the taps' threads, sent from the sweep timer about 20 times a second.
  private let meterLock = NSLock()
  private var meterLevels: [String: Meter] = [:]
  private var mixMeter = Meter()
  private var metered: [AVAudioNode] = []
  private var lastMetersAt: Double = 0
  /// What `setSpectrum` asked for, and its samples since the last `onSpectrum` (both under `meterLock`).
  private var spectrumTarget: String?
  private var spectrumSamples: [Float] = []
  private var spectrumRate: Double = 48000
  private var sentSpectrumLast = false
  /// src/core/spectrum.ts `FFT_SIZE`.
  private static let spectrumWindow = 4096

  public func definition() -> ModuleDefinition {
    Name("SongAudio")

    /// The invisible speaker picker under the Layers tab's AirPlay button (AirPlayPicker.swift).
    View(AirPlayPickerView.self) {}

    /// `onLevel` { level: 0...1 } about 20 times a second while recording, for the meter.
    /// `onMeters` { levels: { trackId: 0...1 }, mix: 0...1, done? } about 20 times a second while the
    /// transport runs: each track's and the whole mix's loudest sample lately. `done` once when it stops.
    /// `onStopped` { reason: "interrupted" | "route" | "storage" } when iOS stopped the transport itself,
    /// or a recording ran out of space; call `stop()` to collect any recording it ended. A "route" one also
    /// carries `from` and `to`, the kind of output before and after (`outputKind`), for src/core/output.ts.
    /// `onSamples` { samples, rate } about 12 times a second while the tuner is on: the latest
    /// `tunerWindow` samples of the microphone at `rate`. `onTunerStopped` when a change of microphone or output
    /// (headphones in or out) stopped it: JS starts it again.
    /// `onPlugin` { trackId, pluginId, reason } when a loaded track's plugin couldn't be opened (`reason`)
    /// or opened (`reason` null): the track plays without it, or with it.
    /// `onPluginSheet` { action: "play" | "stop" | "on" | "off" } when the Play/Stop or the power button in a plugin's controls sheet
    /// is tapped (`showPlugin`): JS starts or stops the transport, as the Space key does, or switches the plugin on or off.
    /// `onSpectrum` { samples, rate } about 10 times a second while the transport runs and `setSpectrum`
    /// names a target: the latest `spectrumWindow` samples it played, mixed to mono, after its effects.
    /// `onRemote` { command: "play" | "pause" | "toggle" } or { command: "skip", by } or { command: "seek", to }
    /// when a lock screen, Control Center or headphone button is pressed (`setNowPlaying`). JS decides what it does.
    /// `onRoute` { airplay, name } whenever the output changes (`airPlayReport`), for the AirPlay button's look.
    /// `onListening` { id, on, level } about 20 times a second while it listens (`listen`), and once with `on` false when it ends.
    /// `onGuitar` { reason: "route" | "interrupted" | "resume" } when iOS stopped the guitar's engine (the first two) or a call that did is over:
    /// JS decides whether to start it again. `onGuitarLevel` { level } about 20 times a second while it's on and the tuner is: its loudest
    /// sample as it comes in, before any effect, 1 or more where the interface ran out of room.
    Events("onRoute", "onLevel", "onInputLevels", "onMeters", "onStopped", "onSamples", "onTunerStopped", "onPlugin", "onPluginSheet", "onSpectrum", "onRemote", "onMidi", "onMidiSources", "onInstrument", "onSongRemoval", "onListening", "onGuitar", "onGuitarLevel")

    OnCreate {
      PlayedTap.removeLeftovers([PlayedTap.prefix, Listening.prefix])
      let center = NotificationCenter.default
      self.observers.append(center.addObserver(forName: AVAudioSession.interruptionNotification, object: nil, queue: .main) { [weak self] note in
        guard let raw = note.userInfo?[AVAudioSessionInterruptionTypeKey] as? UInt,
              let type = AVAudioSession.InterruptionType(rawValue: raw) else { return }
        // A call or an alarm over: an open keyboard sounds again.
        if type == .ended {
          self?.resumeLive()
          self?.sendEvent("onGuitar", ["reason": "resume"])
          return
        }
        self?.endByItself("interrupted")
        self?.endGuitar("interrupted")
      })
      // A route change (an AirPlay or Bluetooth speaker connecting, headphones in or out) reconfigures
      // the hardware and stops the engine. JS decides from `from` and `to` whether playing goes on.
      self.observers.append(center.addObserver(forName: .AVAudioEngineConfigurationChange, object: nil, queue: .main) { [weak self] note in
        // Not tied to one engine when added, since `rebuildEngine` replaces it; and not the offline renderers'.
        guard let self = self, let changed = note.object as? AVAudioEngine else { return }
        // The engine recording into the song that's playing (`recordLive`) was stopped by the change: end here, with what it heard.
        if let recorder = self.liveRecorder, changed === recorder {
          if !recorder.isRunning { self.endByItself("route") }
          return
        }
        // The guitar's: the song goes on without it, unless it's what's being recorded.
        if self.guitar.runs(on: changed) {
          if !changed.isRunning { self.endGuitar("route") }
          return
        }
        // The one only listening: the song goes on without it.
        if self.listening.runs(on: changed) {
          if !changed.isRunning { self.endListening() }
          return
        }
        guard changed === self.engine else { return }
        // A change of microphone, stereo or mode that `activateSession` made just before starting is
        // reported after the engine has started. A real change stops the engine before it's reported;
        // that one has left it running, so it was the earlier, harmless one.
        if self.engine.isRunning && Self.now() < self.ownConfigUntil { return }
        self.loadStale = true
        // Unconfirmed without a device: that the session's route already names the new output when the
        // engine reports the change (the route change is what reconfigures the engine).
        let from = self.lastOutput
        let to = Self.outputKind()
        self.lastOutput = to
        var change: [String: Any] = ["to": to]
        if let from = from { change["from"] = from }
        self.endByItself("route", change)
        // The tuner isn't the transport, so nothing above speaks for it. Its tap goes too: it's in the old microphone's format.
        if self.tuning {
          self.stopTuner()
          self.sendEvent("onTunerStopped")
        }
        // With nothing playing, an open keyboard goes on sounding on the new output.
        self.resumeLive()
      })
      // The AirPlay button shows the speaker the sound is on, so it hears every route change, not only
      // the ones that stop the engine.
      self.observers.append(center.addObserver(forName: AVAudioSession.routeChangeNotification, object: nil, queue: .main) { [weak self] note in
        guard let self = self else { return }
        // Also while the engine is stopped, when it reports no configuration change of its own.
        if let raw = note.userInfo?[AVAudioSessionRouteChangeReasonKey] as? UInt,
           let reason = AVAudioSession.RouteChangeReason(rawValue: raw),
           reason == .newDeviceAvailable || reason == .oldDeviceUnavailable {
          self.loadStale = true
        }
        self.sendEvent("onRoute", Self.airPlayReport())
      })
      DispatchQueue.main.async { self.addRemoteCommands() }
    }

    OnDestroy {
      for o in self.observers { NotificationCenter.default.removeObserver(o) }
      self.observers = []
      DispatchQueue.main.async {
        for (command, target) in self.remoteTargets { command.removeTarget(target) }
        self.remoteTargets = []
        MPNowPlayingInfoCenter.default().nowPlayingInfo = nil
      }
      self.stopTuner()
      self.stopTransport()
      self.guitar.stop()
    }

    /// Asks for the microphone the first time; true when allowed.
    AsyncFunction("requestMicrophone") { (promise: Promise) in
      if #available(iOS 17.0, *) {
        AVAudioApplication.requestRecordPermission { promise.resolve($0) }
      } else {
        AVAudioSession.sharedInstance().requestRecordPermission { promise.resolve($0) }
      }
    }

    /// Replaces the arrangement. Stops the transport first. Every path must be downloaded already
    /// (SongFiles `ensureDownloaded`). Resolves once every track's plugins are open or have failed to
    /// (or after 8 seconds, leaving the rest to join when they open), so `pluginLatency` can be read.
    AsyncFunction("load") { (clips: [ClipRecord], mix: [MixRecord], songReverb: SongReverbRecord, wholeMix: WholeMixRecord, promise: Promise) in
      do {
        let opening = try self.load(clips: clips, mix: mix, songReverb: songReverb, wholeMix: wholeMix)
        self.plugKeys()
        self.resumeLive()
        self.settled(opening, promise)
      } catch {
        promise.reject(error)
      }
    }.runOnQueue(.main)

    /// Changes levels, effects and plugins while playing (mute, solo, a volume drag, reverb turned on).
    AsyncFunction("setMix") { (mix: [MixRecord], songReverb: SongReverbRecord, wholeMix: WholeMixRecord) in
      self.clock.set(beat: wholeMix.beat?.songBeat)
      for m in mix {
        self.chains[m.trackId]?.apply(m)
        self.chains[m.trackId]?.setPlugins(m.plugins, clock: self.clock, opening: nil)
        // Put in a group or taken out of one while playing: a group added since the last load has no chain
        // yet, so its tracks go to the whole mix until `addTracks` makes one and this is called again.
        if let whole = self.wholeMix?.input {
          self.chains[m.trackId]?.route(to: self.chains[m.into]?.input ?? whole)
        }
      }
      self.songReverb?.apply(songReverb)
      self.wholeMix?.apply(wholeMix)
      self.wholeMix?.setPlugins(wholeMix.plugins, clock: self.clock, opening: nil)
      self.moveSweeps()
    }.runOnQueue(.main)

    /// Changes clips' own volumes while playing or stopped (the Clip volume buttons). A clip is found among
    /// the loaded ones by track, file, start and offset; one that isn't there (moved since the load) is
    /// left, since the next load brings it in.
    AsyncFunction("setClipGains") { (clips: [ClipRecord]) in
      for c in clips where c.gain > 0 {
        for loaded in self.clips where loaded.clip.trackId == c.trackId && loaded.clip.path == c.path
          && abs(loaded.clip.start - c.start) < 1e-6 && abs(loaded.clip.offset - c.offset) < 1e-6 {
          if let stage = loaded.stage { TrackLevelUnit.setGain(stage, c.gain) }
        }
      }
    }.runOnQueue(.main)

    /// Whether this is the app running on a Mac, for "on this Mac" rather than "on this iPad".
    Function("onMac") { () -> Bool in
      ProcessInfo.processInfo.isiOSAppOnMac
    }

    /// The audio units installed on this device (src/core/plugins.ts `pluginChoices` and src/core/instruments.ts
    /// `instrumentChoices` pick which are offered). It can wait a few seconds for iOS's list, so it isn't on the
    /// queue every other call waits its turn on.
    AsyncFunction("installedPlugins") { (promise: Promise) in
      DispatchQueue.global(qos: .userInitiated).async { promise.resolve(PluginHost.installed()) }
    }

    /// Seconds each track's plugins that are on delay it, by track id (src/core/plugins.ts `withLatency`):
    /// from the loaded chain's plugins, or from copies opened to ask, for tracks or plugins it doesn't have.
    /// Saturation's and the amp's oversampling (`SaturationKernel.delay`, `AmpKernel.delay`) add their few samples too.
    AsyncFunction("pluginLatency") { (mix: [MixRecord], promise: Promise) in
      var latency: [String: Double] = [:]
      let asking = DispatchGroup()
      let rate = self.engine.mainMixerNode.outputFormat(forBus: 0).sampleRate
      for m in mix {
        if m.saturationOn { latency[m.trackId, default: 0] += Double(SaturationKernel.delay) / (rate > 0 ? rate : 48000) }
        if m.ampOn { latency[m.trackId, default: 0] += Double(AmpKernel.delay) / (rate > 0 ? rate : 48000) }
        for p in m.plugins where p.on {
          if let slot = self.chains[m.trackId]?.plugin(p.id, component: PluginHost.key(p)) {
            slot.settings.apply(p.state, to: slot.unit?.auAudioUnit)
            latency[m.trackId, default: 0] += slot.latency
            continue
          }
          asking.enter()
          self.spare(p) { unit, _ in
            if let unit = unit { latency[m.trackId, default: 0] += max(0, unit.auAudioUnit.latency) }
            asking.leave()
          }
        }
      }
      asking.notify(queue: .main) { promise.resolve(latency.filter { $0.value > 0 }) }
    }.runOnQueue(.main)

    /// Seconds the whole mix's plugins that are on delay everything by, all told (src/core/plugins.ts `withWholeLatency`):
    /// from the loaded whole mix's plugins, or from copies opened to ask.
    AsyncFunction("wholeMixLatency") { (wholeMix: WholeMixRecord, promise: Promise) in
      var total = 0.0
      let asking = DispatchGroup()
      for p in wholeMix.plugins where p.on {
        if let slot = self.wholeMix?.plugin(p.id, component: PluginHost.key(p)) {
          slot.settings.apply(p.state, to: slot.unit?.auAudioUnit)
          total += slot.latency
          continue
        }
        asking.enter()
        self.spare(p) { unit, _ in
          if let unit = unit { total += max(0, unit.auAudioUnit.latency) }
          asking.leave()
        }
      }
      asking.notify(queue: .main) { promise.resolve(total) }
    }.runOnQueue(.main)

    /// Opens the plugin (the one on the loaded track, else a copy with its settings) and says what it
    /// offers: its presets, the one it's on, and whether it has controls of its own.
    AsyncFunction("pluginDetails") { (trackId: String, plugin: PluginRecord, promise: Promise) in
      self.withPlugin(trackId, plugin, promise) { unit in
        promise.resolve(PluginHost.details(unit))
      }
    }.runOnQueue(.main)

    /// Sets the plugin to its preset named `preset` and writes its settings to a new temporary file.
    AsyncFunction("setPluginPreset") { (trackId: String, plugin: PluginRecord, preset: String, promise: Promise) in
      self.withPlugin(trackId, plugin, promise) { unit in
        guard let picked = PluginHost.presets(unit).first(where: { $0.name == preset }) else {
          promise.reject(NoPresetException())
          return
        }
        unit.auAudioUnit.currentPreset = picked
        self.saveState(of: unit, trackId: trackId, plugin: plugin, promise: promise)
      }
    }.runOnQueue(.main)

    /// Shows the plugin's own controls in a sheet titled `title`, with a Play/Stop button and a power button (`onPluginSheet`);
    /// once it's closed, writes its settings to a new temporary file. The plugin on the loaded track is the
    /// one shown, so what's playing changes as its knobs are turned.
    AsyncFunction("showPlugin") { (trackId: String, plugin: PluginRecord, title: String, promise: Promise) in
      self.withPlugin(trackId, plugin, promise) { unit in
        unit.auAudioUnit.requestViewController { view in
          DispatchQueue.main.async {
            guard let view = view else {
              promise.reject(NoPluginControlsException())
              return
            }
            guard let top = self.appContext?.utilities?.currentViewController() else {
              promise.reject(NoScreenException())
              return
            }
            let plays = PluginHost.isInstrument(plugin)
            self.auditioning = false
            // An instrument's Play plays the track's notes on it, over and over until Stop: JS sends them
            // (src/core/instruments.ts `auditionPhrase`), so whether it's playing is what was last asked.
            let playback = PluginSheet.Playback(
              isRunning: { [weak self] in (plays ? self?.auditioning : self?.running) ?? false },
              ask: { [weak self] play in
                if plays { self?.auditioning = play }
                self?.sendEvent("onPluginSheet", ["action": play ? "play" : "stop"])
              }
            )
            let power = plays ? nil : PluginSheet.Power(
              on: plugin.on,
              ask: { [weak self] on in self?.sendEvent("onPluginSheet", ["action": on ? "on" : "off"]) }
            )
            let note = plays
              ? "The instrument's own controls, as its maker designed them. Play plays the track's notes on it as you change them. What you set here is saved with the song."
              : "The plugin's own controls, as its maker designed them. What you set here is saved with \(Guitar.owns(trackId) ? "your guitar's sound" : "the song")."
            let sheet = PluginSheet(content: view, title: title, playback: playback, power: power, note: note) {
              self.auditioning = false
              self.saveState(of: unit, trackId: trackId, plugin: plugin, promise: promise)
            }
            let nav = UINavigationController(rootViewController: sheet)
            nav.presentationController?.delegate = sheet
            top.present(nav, animated: true)
          }
        }
      }
    }.runOnQueue(.main)

    /// The microphones the phone can record from now (src/core/recordingInput.ts `InputInfo`). The
    /// category is set first, so the list is what a recording would choose from; while the transport
    /// or the tuner runs it's already set, and setting it again could change the mode mid-run.
    /// Only the one in use can say whether its level can be set: iOS answers for the current input.
    AsyncFunction("inputs") { () -> [[String: Any]] in
      let session = AVAudioSession.sharedInstance()
      if !self.running && !self.tuning && !self.guitar.on { try? self.setCategory(session) }
      let current = session.currentRoute.inputs.first?.uid
      return (session.availableInputs ?? []).map { port in
        let isCurrent = port.uid == current
        let settable = isCurrent && session.isInputGainSettable
        return [
          "uid": port.uid,
          "name": port.portName,
          "kind": Self.inputKind(port.portType),
          "stereo": port.dataSources?.contains { $0.supportedPolarPatterns?.contains(.stereo) == true } ?? false,
          "current": isCurrent,
          "gainSettable": settable,
          "gain": settable ? (Double(session.inputGain) as Any) : (NSNull() as Any),
          // How many inputs it can send. Unconfirmed without an interface: `channels` is listed for the port
          // in the current route only, and `maximumInputNumberOfChannels` describes the route in use, so an
          // interface that isn't the current one reads 0 here and isn't offered several inputs.
          "channels": max(port.channels?.count ?? 0, isCurrent ? session.maximumInputNumberOfChannels : 0),
        ]
      }
    }.runOnQueue(.main)

    /// Which microphone records and how. Kept, and applied each time the transport or the tuner starts.
    AsyncFunction("setInputOptions") { (options: InputOptionsRecord) in
      self.inputOptions = options
    }.runOnQueue(.main)

    /// How loud the metronome and count-in click, 0 to 1. Takes effect at once, while playing too.
    AsyncFunction("setClickVolume") { (volume: Double) in
      self.clicks.volume = Float(max(0, min(1, volume)))
    }.runOnQueue(.main)

    /// Slower or faster (`rate`, 1 is real time) and up or down (`cents`) at once, as src/core/speed.ts
    /// `playbackSpeed` decides; JS sets it before every play and record (1 and 0 for a recording). While
    /// playing, the position carries on from where it is.
    AsyncFunction("setSpeed") { (rate: Double, cents: Double) in
      self.attachMusic()
      let r = max(1.0 / 32, min(32, rate))
      let p = max(-2400, min(2400, cents))
      if self.running {
        let now = mach_absolute_time()
        self.startAt = self.position(at: now)
        self.startHost = now
      }
      // A recording at another speed or key wouldn't fit the song.
      if r != 1 || p != 0 { self.endListening() }
      self.rate = r
      self.timePitch.rate = Float(r)
      self.timePitch.pitch = Float(p)
      self.timePitch.bypass = false
      let used = !(r == 1 && p == 0)
      if used != self.speedOn {
        self.speedOn = used
        self.wireOutput(format: self.engine.mainMixerNode.outputFormat(forBus: 0))
      }
    }.runOnQueue(.main)

    /// Hear in mono: the song (not the microphone while monitoring) summed to mono on its way out while
    /// `on`, to check nothing disappears on one speaker. Kept until set again; Share mix is never mono.
    AsyncFunction("setMono") { (on: Bool) in
      self.attachMusic()
      if on != self.monoOn {
        self.monoOn = on
        self.wireOutput(format: self.engine.mainMixerNode.outputFormat(forBus: 0))
      }
      if on { WidthUnit.set(self.monoCheck, on: true, sides: 0) }
    }.runOnQueue(.main)

    /// Matches the song's loudness for listening (src/core/mixdown.ts `liveMaster`): while `master.limiter`
    /// is on, the music goes through Apple's peak limiter with `preGain` dB going in, and the main mixer
    /// takes `gain` (at most 1) off what comes out. A plan with the limiter off turns it all off. Kept until
    /// the next `load`, which puts it back to none, and the click goes through it too. The meters listen before it, so they still read the
    /// mix as mixed. Unconfirmed without a device: that the limiter can be wired in while the engine runs
    /// (the speed and mono nodes are, the same way).
    AsyncFunction("setMaster") { (master: MasterRecord) in
      self.attachMusic()
      if master.limiter != self.masterOn {
        self.masterOn = master.limiter
        self.wireOutput(format: self.engine.mainMixerNode.outputFormat(forBus: 0))
      }
      if master.limiter { Self.setLimiter(self.masterLimiter, master) }
      self.engine.mainMixerNode.outputVolume = master.limiter ? Float(max(0, min(1, master.gain))) : 1
    }.runOnQueue(.main)

    /// The spectrum behind an EQ (src/core/spectrum.ts): while the transport runs, what the meters' tap
    /// hears from `target` (a track's id, or "mix" for the whole mix) is sent as `onSpectrum`. Null stops.
    Function("setSpectrum") { (target: String?) in
      self.meterLock.lock()
      self.spectrumTarget = target
      self.spectrumSamples = []
      self.meterLock.unlock()
    }

    /// Asks the first time whether Tinpan may use speech recognition; true when it may.
    AsyncFunction("requestSpeech") { (promise: Promise) in
      self.transcriber.requestPermission(promise)
    }.runOnQueue(.main)

    /// The words heard in the audio file, each with where it starts and how long it lasts, recognized on
    /// this device only. Refuses where the device can't recognize speech without sending it to Apple.
    AsyncFunction("transcribe") { (path: String, promise: Promise) in
      self.transcriber.transcribe(path: path, promise: promise)
    }.runOnQueue(.main)

    /// Plays these segments of the loaded clips, from timeline time `startAt`, with these clicks.
    AsyncFunction("play") { (startAt: Double, clicks: [ClickRecord], segments: [SegmentRecord]) throws in
      try self.startTransport(startAt: startAt, clicks: clicks, segments: segments, recordTo: nil, inputs: [], monitor: false)
    }.runOnQueue(.main)

    /// Makes the chains of tracks that aren't loaded yet (one added while the song plays), leaving the rest
    /// playing. Resolves once their plugins are open or have failed to, as `load` does, so `pluginLatency`
    /// can be read before `rearrange` queues their clips.
    AsyncFunction("addTracks") { (mix: [MixRecord], promise: Promise) in
      self.settled(self.addTracks(mix), promise)
    }.runOnQueue(.main)

    /// While playing: turns what plays into another arrangement at a moment a little ahead, without stopping
    /// (`RearrangeRecord`). src/core/run.ts `rearranged` works out which clips go on as they are. Rejects when
    /// nothing is playing, a track isn't loaded, or the moment is too close; JS then plays again from there.
    AsyncFunction("rearrange") { (plan: RearrangeRecord) throws in
      try self.rearrange(plan)
    }.runOnQueue(.main)

    /// While playing or recording: `clicks` in place of those still to come, from timeline time `at`
    /// (src/core/run.ts `clickChange`). Rejects when nothing is running or `at` is too close.
    AsyncFunction("setClicks") { (clicks: [ClickRecord], at: Double) throws in
      self.reanchor()
      let host = try self.leadTo(at)
      self.clicks.change(to: clicks.map(\.click), from: at, at: AVAudioTime(hostTime: AVAudioTime.hostTime(forSeconds: host)), host: host)
    }.runOnQueue(.main)

    /// While playing (not recording): replaces everything queued with `segments` from
    /// `startAt`, started a few milliseconds later with no fade of its own, for one grain of scrubbing by ear
    /// (src/core/scrub.ts cuts the grain and ramps its ends). Rejects when it can't; JS then goes quiet until
    /// the finger is let go, which plays on from there as before.
    AsyncFunction("scrub") { (startAt: Double, segments: [SegmentRecord]) throws in
      try self.scrub(at: startAt, segments: segments)
    }.runOnQueue(.main)

    /// While playing (not recording): moves the playhead to timeline time `startAt`
    /// without stopping the engine. The music fades out, every player's queue is dropped, `segments` and
    /// `clicks` (as `play` takes them) are queued from `startAt`, and everything starts together a moment
    /// later, with the chains, meters and plugins left running. Rejects when it can't; JS then plays again
    /// from `startAt` instead. A seek made while another is fading out takes its place.
    AsyncFunction("seek") { (startAt: Double, clicks: [ClickRecord], segments: [SegmentRecord], promise: Promise) in
      self.seek(to: startAt, clicks: clicks, segments: segments, promise: promise)
    }.runOnQueue(.main)

    /// Plays from `startAt` and records the microphone to a new file in `recordingFolder` at the same time. With
    /// `monitor`, the microphone is also heard in the output (JS only asks for wired headphones),
    /// through `monitorTrack`'s effects when that track is loaded. The recording itself is always dry.
    /// Returns the path of the .caf being written, for JS to keep a note beside (src/core/recovery.ts).
    /// With `keepPlayed`, what the mixer plays meanwhile is recorded too (`PlayedTap`), for the song to be taken out of
    /// the recording afterward: `stop` gives it as `played`, for JS to delete.
    AsyncFunction("record") { (startAt: Double, clicks: [ClickRecord], monitor: Bool, segments: [SegmentRecord], monitorTrack: String, keepPlayed: Bool) throws -> String in
      let name = "take-\(UUID().uuidString)"
      try self.startTransport(startAt: startAt, clicks: clicks, segments: segments, recordTo: (Self.recordingFolder() as NSString).appendingPathComponent(name), inputs: [], monitor: monitor, monitorTrack: monitorTrack, keepPlayed: keepPlayed)
      self.recordLock.lock()
      defer { self.recordLock.unlock() }
      return self.recordOutputs.first?.path ?? ""
    }.runOnQueue(.main)

    /// `record` for several inputs of an audio interface: one file per entry of `inputs` (zero-based input
    /// numbers, one or two next to each other), each `take-<id>-ch3.caf`. Returns the first file's path and
    /// the inputs actually recorded, one entry per file; that is empty when the interface sent fewer inputs
    /// than were asked for (or not as float samples) and the one input the phone gives was recorded instead.
    AsyncFunction("recordInputs") { (startAt: Double, clicks: [ClickRecord], monitor: Bool, segments: [SegmentRecord], monitorTrack: String, inputs: [[Int]], keepPlayed: Bool) throws -> [String: Any] in
      let name = "take-\(UUID().uuidString)"
      try self.startTransport(startAt: startAt, clicks: clicks, segments: segments, recordTo: (Self.recordingFolder() as NSString).appendingPathComponent(name), inputs: inputs, monitor: monitor, monitorTrack: monitorTrack, keepPlayed: keepPlayed)
      self.recordLock.lock()
      defer { self.recordLock.unlock() }
      let used = self.recordOutputs.compactMap { $0.named ? $0.channels : nil }
      return ["path": self.recordOutputs.first?.path ?? "", "inputs": used]
    }.runOnQueue(.main)

    /// Starts recording the microphone while the song goes on playing: the playback isn't touched, and what the
    /// recording replaces is silenced by a `rearrange` after it. `monitor`, `monitorTrack`, `inputs` and `keepPlayed`
    /// are `record`'s and `recordInputs`', and it resolves with what `recordInputs` does, once the first sample
    /// has arrived. Rejects, with nothing left behind and the song still playing, when the microphone
    /// can't be started like this; JS then stops and records from the same place.
    AsyncFunction("recordLive") { (monitor: Bool, monitorTrack: String, inputs: [[Int]], keepPlayed: Bool, promise: Promise) in
      self.recordLive(monitor: monitor, monitorTrack: monitorTrack, inputs: inputs, keepPlayed: keepPlayed, promise: promise)
    }.runOnQueue(.main)

    /// Listens to the microphone while the song plays, without recording (Listening.swift, src/core/listening.ts), until
    /// the playhead is moved, the speed or key is changed, a recording starts or anything stops, or this is called again. `id` is the caller's own,
    /// `inputs` is `recordInputs`', and with `keepPlayed` what the mixer plays is written beside it. The playback isn't
    /// touched. `onListening` { id, on, level } says how loud it is and when it ends. Rejects when the microphone can't be started like this.
    AsyncFunction("listen") { (id: String, inputs: [[Int]], keepPlayed: Bool) throws in
      try self.listen(id: id, inputs: inputs, keepPlayed: keepPlayed)
    }.runOnQueue(.main)

    /// Stops listening. What it heard waits for `takeListened`.
    AsyncFunction("endListening") {
      self.endListening()
    }.runOnQueue(.main)

    /// What was heard each time it listened since this was last called, oldest first, each as `stop` returns a recording
    /// with its `id`, in temporary files the caller deletes.
    AsyncFunction("takeListened") { () -> [[String: Any]] in
      let heard = self.listened
      self.listened = []
      return heard
    }.runOnQueue(.main)

    /// The section the next play or record loops round, for filter sweeps (`moveSweeps`); 0 long for none.
    AsyncFunction("setSweepLoop") { (start: Double, length: Double) in
      self.sweepLoopStart = start
      self.sweepLoopLength = max(0, length)
    }.runOnQueue(.main)

    /// Copies `length` seconds of the audio file at `path`, from `from` seconds in, to a new temporary
    /// file in the same format, and returns its path. Cuts a loop recording into one take per pass;
    /// where the cuts go is decided in src/core/loop.ts (`splitPasses`).
    AsyncFunction("extract") { (path: String, from: Double, length: Double) throws -> String in
      let made = try Self.extract(path: path, from: from, length: length)
      return Self.convertToLossless(made) ?? made
    }

    /// Opens `length` seconds of the audio file at `path` from `from` seconds in (to the end when `length`
    /// is 0) to read a piece at a time (`readMore`), as 32-bit float little-endian PCM at `rate` (the file's
    /// own rate when `rate` is 0): mixed to mono, or with `stereo` its own one or two channels (a file with
    /// more is mixed to two), interleaved left first. A piece at a time, so a long file never crosses to
    /// JavaScript as one string; the converter is kept between pieces, so they join without a seam. The
    /// decisions are made in TypeScript (src/state/samples.ts), so this only reads. Returns the session's
    /// `id`, its `channels`, the `rate` it reads at and about how many `frames` it will give.
    AsyncFunction("openRead") { (path: String, rate: Double, from: Double, length: Double, stereo: Bool) throws -> [String: Any] in
      let reader = try SampleReader(path: path, rate: rate, from: from, length: length, stereo: stereo)
      let id = UUID().uuidString
      self.sampleLock.lock()
      self.sampleReaders[id] = reader
      self.sampleLock.unlock()
      return ["id": id, "channels": reader.channels, "rate": reader.rate, "frames": reader.expected]
    }

    /// The next `frames` frames or so of an `openRead` session, base64; empty once the file has run out,
    /// which also ends the session. An error ends it too.
    AsyncFunction("readMore") { (id: String, frames: Int) throws -> String in
      self.sampleLock.lock()
      let reader = self.sampleReaders[id]
      self.sampleLock.unlock()
      guard let reader = reader else { throw SamplesFailedException() }
      do {
        let data = try reader.next(frames: max(1, frames))
        if data.isEmpty { self.endRead(id) }
        return data.base64EncodedString()
      } catch {
        self.endRead(id)
        throw error
      }
    }

    /// Ends an `openRead` session before it ran out (a make that was cancelled or failed).
    AsyncFunction("closeRead") { (id: String) in
      self.endRead(id)
    }

    /// Starts a new temporary file written the way a recording is (lossless ALAC, or PCM .caf without the
    /// encoder), at `rate` with `channels` (1 or 2), to be filled a piece at a time (`writeMore`) and
    /// finished (`finishWrite`), so a long sound never crosses from JavaScript as one string.
    AsyncFunction("openWrite") { (rate: Double, channels: Int) throws -> String in
      let writer = try SampleWriter(rate: rate, channels: channels)
      let id = UUID().uuidString
      self.sampleLock.lock()
      self.sampleWriters[id] = writer
      self.sampleLock.unlock()
      return id
    }

    /// Adds base64 32-bit float little-endian PCM (the session's channels interleaved, as `readMore`
    /// gives them) to an `openWrite` session's file. An error ends the session and deletes the file.
    AsyncFunction("writeMore") { (id: String, samples: String) throws in
      self.sampleLock.lock()
      let writer = self.sampleWriters[id]
      self.sampleLock.unlock()
      guard let writer = writer else { throw SamplesFailedException() }
      do {
        try writer.write(samples)
      } catch {
        self.endWrite(id, keep: false)
        throw error
      }
    }

    /// Ends an `openWrite` session and returns its file's path, to be moved into the song like a
    /// recording (`Library.importRecording`).
    AsyncFunction("finishWrite") { (id: String) throws -> String in
      guard let path = self.endWrite(id, keep: true) else { throw SamplesFailedException() }
      return path
    }

    /// Ends an `openWrite` session and deletes its file (a make that was cancelled or failed).
    AsyncFunction("cancelWrite") { (id: String) in
      self.endWrite(id, keep: false)
    }

    /// A fitted version of a clip (src/core/fit.ts `fitPlan`): `length` seconds of the audio file at `path`
    /// from `from`, through Apple's time-pitch at `rate` (2 is twice as fast) and `cents`, rendered offline
    /// to a new temporary file `outLength` seconds long, written as a recording is, and its path returned
    /// to be moved into the song like one. Uses an engine of its own (Stretch.swift), so playback isn't disturbed.
    AsyncFunction("stretch") { (path: String, from: Double, length: Double, rate: Double, cents: Double, outLength: Double) throws -> String in
      do {
        return try Stretch.write(path: path, from: from, length: length, rate: rate, cents: cents, outLength: outLength)
      } catch let error as StretchError {
        throw StretchFailedException(error.errorDescription ?? "The fitted version couldn't be rendered.")
      }
    }

    /// Mixes the segments of the clips (with their fades, as `play` takes them) down to one stereo file
    /// named `name` in the temporary folder, faster than real time, and returns its path with what was
    /// written measured (`LoudnessMeter`). Uses an engine of its own, so playback isn't disturbed.
    /// `master` is the gain and limiter on the whole mix (src/core/mixdown.ts `masterPlan`). `format` is
    /// "aac" or "lossless" (ALAC, for a mix that becomes a take of its own) in an .m4a, or "wav", 32-bit
    /// float, for stems, or "wav24", 24-bit integer, for a shared mix.
    AsyncFunction("export") { (clips: [ClipRecord], mix: [MixRecord], segments: [SegmentRecord], master: MasterRecord, songReverb: SongReverbRecord, wholeMix: WholeMixRecord, render: RenderRecord) throws -> [String: Any] in
      try Self.exportMix(clips: clips, mix: mix, length: render.length, name: render.name, segments: segments, master: master, format: render.format, kWeights: render.kWeights, truePeak: render.truePeak, from: render.from, skip: render.skip, songReverb: songReverb, wholeMix: wholeMix)
    }

    /// A new file in the temporary folder's Exports, `file.name`, put together from pieces of others
    /// (Join.swift): an album's songs, each rendered once, laid out by src/core/albumMaster.ts. `file.format`
    /// is as `export` takes it. Returns its path.
    AsyncFunction("join") { (pieces: [PieceRecord], file: JoinRecord) throws -> String in
      do {
        return try Join.write(pieces: pieces.map { JoinPiece(path: $0.path, from: $0.from, length: $0.length, at: $0.at, fadeIn: $0.fadeIn, fadeOut: $0.fadeOut) }, length: file.length, name: file.name, format: file.format, rate: Self.exportRate)
      } catch let error as JoinError {
        throw JoinFailedException(error.errorDescription ?? "The album couldn't be put together.")
      }
    }

    /// The same mix measured without writing it: its loudest sample and loudness, for `masterPlan`.
    AsyncFunction("measure") { (clips: [ClipRecord], mix: [MixRecord], segments: [SegmentRecord], master: MasterRecord, songReverb: SongReverbRecord, wholeMix: WholeMixRecord, render: RenderRecord) throws -> [String: Any] in
      let meter = LoudnessMeter(kWeights: render.kWeights, truePeak: render.truePeak, rate: Self.exportRate)
      try Self.renderMix(clips: clips, mix: mix, length: render.length, segments: segments, master: master, from: render.from, skip: render.skip, songReverb: songReverb, wholeMix: wholeMix) { meter.add($0) }
      return meter.report
    }

    /// Gets the audio session ready for a guitar on input `uid`, with a shorter buffer than a song needs so it's heard as
    /// it's played, and says what iOS gave: the input's id, name and kind, how many inputs it sends and the kind of output.
    /// JS decides from that whether it can be heard, and which input it's on (src/core/guitarInput.ts), and then calls
    /// `startGuitar`, or `stopGuitar` to leave it. Not while something records.
    AsyncFunction("openGuitar") { (uid: String) throws -> [String: Any] in
      try self.openGuitar(uid)
    }.runOnQueue(.main)

    /// Turns the guitar on: input `channel` (counted from 0) through `mix`'s effects and plugins to the output. Its plugins open in
    /// their own time, each said by `onPlugin` with `mix`'s track.
    AsyncFunction("startGuitar") { (channel: Int, mix: MixRecord) throws in
      try self.startGuitar(channel: channel, mix: mix)
    }.runOnQueue(.main)

    /// Changes the guitar's effects and plugins while it's on.
    AsyncFunction("setGuitar") { (mix: MixRecord) in
      self.guitar.apply(mix, clock: self.clock)
    }.runOnQueue(.main)

    AsyncFunction("stopGuitar") { () in
      self.stopGuitar()
      self.guitar.forget()
      if !self.running && !self.tuning && !self.live {
        try? AVAudioSession.sharedInstance().setActive(false, options: .notifyOthersOnDeactivation)
      }
    }.runOnQueue(.main)

    /// Starts sending the microphone to JS for the tuner. Not while the transport runs, unless the guitar is on: then it's the guitar it hears.
    AsyncFunction("startTuner") { () throws in
      try self.startTuner()
    }.runOnQueue(.main)

    AsyncFunction("stopTuner") { () in
      self.stopTuner()
    }.runOnQueue(.main)

    /// Stops. Returns the recording if one was going (or one ended by itself since): its temporary path,
    /// length, the timeline time its first sample arrived, and the delays iOS reports. Null otherwise.
    AsyncFunction("stop") { () -> [String: Any]? in
      // A recording that just ended comes first; one that ended earlier and wasn't collected (it ended
      // by itself, or another `load` or start ended it) waits its turn in `finished`.
      let live = self.stopTransport()
      let result = live ?? self.finished
      if live == nil { self.finished = nil }
      // The tuner still needs the session (Escape calls this even with nothing playing), and so does an open keyboard, the drum sounds or the guitar.
      if !self.tuning && !self.live && !self.guitar.on {
        try? AVAudioSession.sharedInstance().setActive(false, options: .notifyOthersOnDeactivation)
      }
      self.resumeLive()
      return result
    }.runOnQueue(.main)

    /// Shows `info` on the lock screen, in Control Center and for headphones, and turns their buttons on.
    AsyncFunction("setNowPlaying") { (info: NowPlayingRecord) in
      self.showNowPlaying(info)
    }.runOnQueue(.main)

    /// Takes it off the lock screen and turns the buttons off.
    AsyncFunction("clearNowPlaying") { () in
      self.hideNowPlaying()
    }.runOnQueue(.main)

    /// The timeline time now; while stopped, where it stopped.
    Function("position") { () -> Double in
      self.position()
    }

    Function("isRunning") { () -> Bool in
      self.running
    }

    /// Whether the audio hardware changed since the last `load`, so what's loaded should be loaded again.
    Function("loadIsStale") { () -> Bool in
      self.loadStale
    }

    /// Replaces the audio engine with a new one, with nothing loaded. For after Play rejected because the
    /// engine wouldn't start; JS loads again and plays. Does nothing while playing, recording or tuning.
    AsyncFunction("rebuildEngine") { () in
      self.rebuildEngine()
    }.runOnQueue(.main)

    /// Opens the live synth on `trackId` with `voice` (0 to 6, src/core/synth.ts `SYNTH_VOICES` order),
    /// wired into the track's chain when the loaded arrangement has it, and starts the engine if nothing
    /// else has. Again with the same track changes the voice, and restarts an engine an interruption stopped.
    /// With `instrument` the keys play that instead, once it's open; rejects with why when it can't be, leaving
    /// the keys as they were.
    AsyncFunction("armKeys") { (trackId: String, voice: Int, instrument: PluginRecord?, promise: Promise) in
      let arm = { (unit: AVAudioUnit?) -> Bool in
        let armed = self.keys.arm(trackId: trackId, voice: voice, instrument: unit, clock: self.clock, engine: self.engine, destination: self.chains[trackId]?.input ?? self.engine.mainMixerNode)
        if armed {
          self.resumeLive()
          self.listenToMidi()
        }
        return armed
      }
      guard let plugin = instrument else {
        _ = arm(nil)
        promise.resolve(nil)
        return
      }
      self.instrument.open(plugin) { slot, failure in
        guard let unit = slot?.unit else {
          promise.reject(self.whyNotOpen(plugin, failure))
          return
        }
        if arm(unit) {
          promise.resolve(nil)
        } else {
          promise.reject(PluginFailedException("It doesn't give stereo or mono sound."))
        }
      }
    }.runOnQueue(.main)

    /// The notes in `events` (src/core/instruments.ts `instrumentEvents`) played through a copy of `plugin` with
    /// its settings into a new temporary file (Instrument.swift), and its path, or null when `cancelInstrument`
    /// stopped it. `onInstrument` { id, done } says how far along it is.
    AsyncFunction("renderInstrument") { (id: String, plugin: PluginRecord, events: [Double], options: InstrumentRecord, promise: Promise) in
      self.instrumentQueue.async {
        let stopped = { () -> Bool in
          self.instrumentLock.lock()
          defer { self.instrumentLock.unlock() }
          return self.cancelledInstruments.contains(id)
        }
        defer {
          self.instrumentLock.lock()
          self.cancelledInstruments.remove(id)
          self.instrumentLock.unlock()
        }
        if stopped() {
          promise.resolve(nil)
          return
        }
        guard let unit = PluginHost.openNow(plugin) else {
          promise.reject(self.whyNotOpen(plugin, nil))
          return
        }
        do {
          var told = -1
          let path = try InstrumentRender.write(
            unit: unit, events: InstrumentRender.events(events), seconds: options.seconds, rate: options.rate, knee: options.knee, top: options.top, beat: options.beat?.songBeat,
            cancelled: stopped,
            progress: { done in
              let percent = Int(done * 100)
              if percent == told { return }
              told = percent
              self.sendEvent("onInstrument", ["id": id, "done": done])
            }
          )
          promise.resolve(path as Any?)
        } catch let error as InstrumentError {
          promise.reject(PluginFailedException(error.errorDescription ?? ""))
        } catch {
          promise.reject(error)
        }
      }
    }

    /// Stops a `renderInstrument` going or waiting its turn; it resolves with null.
    Function("cancelInstrument") { (id: String) in
      self.instrumentLock.lock()
      self.cancelledInstruments.insert(id)
      self.instrumentLock.unlock()
    }

    /// The recording at `path` without the song, in a new temporary file (SongRemovalFile.swift, src/core/songRemoval.ts):
    /// its path, how loud the recording was and how loud what was taken out of it was, or null when the song can't be heard in it or
    /// `stopSongRemoval` stopped it. `played` is the file `stop` gave, and `from` how many seconds into it was
    /// playing as the recording at `path` starts. `onSongRemoval` { id, done } says how far along it is. One at a time, and
    /// behind anything playing.
    AsyncFunction("removeSong") { (id: String, path: String, played: String, from: Double, promise: Promise) in
      self.removalQueue.async {
        let stopped = { () -> Bool in
          self.removalLock.lock()
          defer { self.removalLock.unlock() }
          return self.stoppedRemovals.contains(id)
        }
        defer {
          self.removalLock.lock()
          self.stoppedRemovals.remove(id)
          self.removalLock.unlock()
        }
        do {
          let made = try SongRemovalFile.write(path: path, played: played, from: from, progress: { self.sendEvent("onSongRemoval", ["id": id, "done": $0]) }, stopped: stopped)
          promise.resolve(made.map { ["path": $0.path, "recording": $0.recording, "taken": $0.taken] as [String: Any] } as Any?)
        } catch {
          promise.reject(error)
        }
      }
    }

    /// Stops a `removeSong` going or waiting its turn; it resolves with null.
    Function("stopSongRemoval") { (id: String) in
      self.removalLock.lock()
      self.stoppedRemovals.insert(id)
      self.removalLock.unlock()
    }

    /// Closes the live synth, letting every note go, and stops the engine if nothing else needs it.
    AsyncFunction("disarmKeys") { () in
      guard self.keys.armed else { return }
      // An open Drums card still listens to MIDI pads.
      if !self.hits.armed { self.midi.stop() }
      self.keys.disarm(engine: self.engine)
      if !self.running && !self.tuning && !self.live && self.engine.isRunning { self.engine.stop() }
    }.runOnQueue(.main)

    /// Holds the drum sounds in `paths` (written by JS, src/state/drumAudio.ts) to be played by `hit`, and
    /// starts the engine if nothing else has. Again restarts an engine an interruption stopped.
    AsyncFunction("armHits") { (paths: [String]) throws in
      try self.hits.arm(paths: paths, engine: self.engine)
      self.resumeLive()
      // MIDI pads play the drums too: JavaScript plays each on Tinpan's kit, or the open instrument plays it itself.
      self.listenToMidi()
    }.runOnQueue(.main)

    /// Lets the drum sounds go, and stops the engine if nothing else needs it.
    AsyncFunction("disarmHits") { () in
      guard self.hits.armed else { return }
      if !self.keys.armed { self.midi.stop() }
      self.hits.disarm(engine: self.engine)
      if !self.running && !self.tuning && !self.live && self.engine.isRunning { self.engine.stop() }
    }.runOnQueue(.main)

    /// Plays the sound in `path` now at `gain` (1 is as it's written), over whatever plays, reading it first if `armHits` didn't. Nothing happens while the drum sounds aren't armed.
    AsyncFunction("hit") { (path: String, gain: Double) throws in
      guard self.hits.armed else { return }
      // Stopped by something since (an interruption, the song stopping): started again here.
      self.resumeLive()
      guard self.engine.isRunning else { throw HitsNotHeardException() }
      try self.hits.hit(path, gain: gain, engine: self.engine)
    }.runOnQueue(.main)

    /// One MIDI message to the live synth (note on 0x90, note off 0x80), straight from JavaScript's thread so a
    /// key isn't held up behind other work on the main queue. Nothing happens while no keyboard is open.
    Function("keysMidi") { (status: Int, data1: Int, data2: Int) in
      self.keys.note(UInt8(status & 0xFF), UInt8(data1 & 0x7F), UInt8(data2 & 0x7F))
    }

    /// The names of the MIDI keyboards plugged in now; `onMidiSources` says when they change while the synth is armed.
    Function("midiSources") { () -> [String] in
      MidiInput.sourceNames()
    }

    /// The file's length in seconds.
    AsyncFunction("duration") { (path: String) throws -> Double in
      let file = try AVAudioFile(forReading: URL(fileURLWithPath: path))
      return Double(file.length) / file.processingFormat.sampleRate
    }

    /// The file's loudness: the highest absolute sample in each `bucket` seconds, across channels.
    /// For waveforms, and for measuring the recording delay (src/core/delay.ts).
    AsyncFunction("peaks") { (path: String, bucket: Double) throws -> [Float] in
      let file = try AVAudioFile(forReading: URL(fileURLWithPath: path))
      let format = file.processingFormat
      let rate = format.sampleRate
      let chunk: AVAudioFrameCount = 65536
      guard let buffer = AVAudioPCMBuffer(pcmFormat: format, frameCapacity: chunk) else { return [] }
      var out: [Float] = []
      out.reserveCapacity(Int(Double(file.length) / max(1, bucket * rate)) + 1)
      var current: Float = 0
      var filled = 0
      // Each value ends at the frame nearest its own time (value n at n times `bucket`), not after a
      // whole number of frames: 5 ms at 44.1 kHz is 220.5 frames, and counting 220 drifted the
      // times finding notes reads by about 0.14 s a minute. 50 ms is whole at 44.1 and 48 kHz.
      var frame = 0
      var index = 1
      var end = max(1, Int((bucket * rate).rounded()))
      while file.framePosition < file.length {
        try file.read(into: buffer, frameCount: chunk)
        let frames = Int(buffer.frameLength)
        if frames == 0 { break }
        guard let data = buffer.floatChannelData else { break }
        for i in 0..<frames {
          var v: Float = 0
          for ch in 0..<Int(format.channelCount) { v = max(v, abs(data[ch][i])) }
          current = max(current, v)
          filled += 1
          frame += 1
          if frame >= end {
            out.append(current)
            current = 0
            filled = 0
            index += 1
            end = max(frame + 1, Int((Double(index) * bucket * rate).rounded()))
          }
        }
      }
      if filled > 0 { out.append(current) }
      return out
    }

    /// Where sound is going now, and the delays iOS reports for it.
    /// Whether the sound goes to an AirPlay speaker now, and its name (`airPlayReport`).
    Function("airPlay") { () -> [String: Any] in
      Self.airPlayReport()
    }

    Function("route") { () -> [String: Any] in
      Self.routeReport()
    }
  }

  // MARK: - The transport

  private func tellClock() {
    clock.set(transport: PluginClock.Transport(running: running, startAt: startAt, startHost: startHost, rate: rate, loopStart: sweepLoopStart, loopLength: sweepLoopLength))
  }

  private func position() -> Double {
    position(at: mach_absolute_time())
  }

  /// The timeline time at a host time: it moves at `rate` timeline seconds a second.
  private func position(at host: UInt64) -> Double {
    guard running else { return startAt }
    return startAt + rate * (AVAudioTime.seconds(forHostTime: host) - AVAudioTime.seconds(forHostTime: startHost))
  }

  /// Replaces the arrangement (`load`); the group is left once every track's plugins are open or failed.
  private func load(clips: [ClipRecord], mix: [MixRecord], songReverb: SongReverbRecord, wholeMix: WholeMixRecord) throws -> DispatchGroup {
    // A recording still going when something else takes the engine is kept for the next `stop`, never dropped.
    if let result = stopTransport() { finished = result }
    // The chains the synth plays into are about to go; `plugKeys` wires it into the new ones.
    keys.unplug(engine: engine)
    for c in self.clips {
      engine.detach(c.player)
      if let stage = c.stage { engine.detach(stage) }
    }
    for r in retiring { r.detach(from: engine) }
    retiring = []
    // Plugins stay open from one load to the next, by track, plugin and which Audio Unit it is; any the
    // new arrangement doesn't wire in again are let go when this returns.
    var kept: [String: PluginSlot] = [:]
    for (trackId, chain) in chains {
      for slot in chain.release(from: engine) { kept["\(trackId)|\(slot.id)|\(slot.component)"] = slot }
    }
    for slot in self.wholeMix?.release(from: engine) ?? [] { kept["\(WholeMixBus.id)|\(slot.id)|\(slot.component)"] = slot }
    self.songReverb?.detach(from: engine)
    self.wholeMix?.detach(from: engine)
    self.clips = []
    chains = [:]
    // Every load starts with loudness not matched: only a song played for listening asks for it (`setMaster`, after this).
    masterOn = false
    loadStale = false
    engine.mainMixerNode.outputVolume = 1
    clock.set(beat: wholeMix.beat?.songBeat)
    let mainFormat = engine.mainMixerNode.outputFormat(forBus: 0)
    connectMusic(format: mainFormat)
    let whole = WholeMixBus(engine: engine, format: mainFormat, destination: musicMixer)
    whole.apply(wholeMix)
    self.wholeMix = whole
    let room = SongReverbBus(engine: engine, format: mainFormat, destination: whole.input)
    room.apply(songReverb)
    self.songReverb = room
    let opening = DispatchGroup()
    whole.reported = { [weak self] pluginId, reason in
      self?.sendEvent("onPlugin", ["trackId": WholeMixBus.id, "pluginId": pluginId, "reason": (reason as Any?) ?? NSNull()])
    }
    whole.setPlugins(wholeMix.plugins, clock: clock, opening: opening, kept: { r in kept.removeValue(forKey: "\(WholeMixBus.id)|\(r.id)|\(PluginHost.key(r))") })
    for m in wiringOrder(mix) {
      let trackId = m.trackId
      addChain(m, format: mainFormat, whole: whole, room: room, opening: opening, kept: { r in kept.removeValue(forKey: "\(trackId)|\(r.id)|\(PluginHost.key(r))") })
    }
    moveSweeps()
    for c in clips {
      guard let mixer = chains[c.trackId]?.input else { continue }
      let file = try AVAudioFile(forReading: URL(fileURLWithPath: c.path))
      let player = AVAudioPlayerNode()
      engine.attach(player)
      let stage = clipGainStage(c.gain, engine: engine, live: true)
      connectClip(player, through: stage, to: mixer, format: file.processingFormat, engine: engine)
      self.clips.append((player, stage, file, c))
    }
    return opening
  }

  /// Resolves `promise` once `opening` is left (every plugin open or failed), or after 8 seconds.
  private func settled(_ opening: DispatchGroup, _ promise: Promise) {
    var done = false
    let settle = {
      if done { return }
      done = true
      promise.resolve(nil)
    }
    opening.notify(queue: .main, execute: settle)
    DispatchQueue.main.asyncAfter(deadline: .now() + 8, execute: settle)
  }

  /// A track's chain, into its group's chain, built first (`wiringOrder`), or the whole mix.
  @discardableResult
  private func addChain(_ m: MixRecord, format: AVAudioFormat, whole: WholeMixBus, room: SongReverbBus, opening: DispatchGroup, kept: ((PluginRecord) -> PluginSlot?)? = nil) -> TrackChain {
    let chain = TrackChain(engine: engine, format: format, destination: chains[m.into]?.input ?? whole.input, songReverb: room)
    chain.apply(m)
    let trackId = m.trackId
    chain.reported = { [weak self] pluginId, reason in
      self?.sendEvent("onPlugin", ["trackId": trackId, "pluginId": pluginId, "reason": (reason as Any?) ?? NSNull()])
    }
    chain.setPlugins(m.plugins, clock: clock, opening: opening, kept: kept)
    chains[trackId] = chain
    return chain
  }

  /// `addTracks`. Unconfirmed without a device: that attaching and wiring a whole chain to a running engine,
  /// all of it upstream of the whole mix's mixer, doesn't make the render skip. If the song is heard to
  /// stutter as a track is added, that's why.
  private func addTracks(_ mix: [MixRecord]) -> DispatchGroup {
    let opening = DispatchGroup()
    guard let whole = wholeMix, let room = songReverb else { return opening }
    let format = engine.mainMixerNode.outputFormat(forBus: 0)
    for m in wiringOrder(mix) where chains[m.trackId] == nil {
      let chain = addChain(m, format: format, whole: whole, room: room, opening: opening)
      if running { meter(chain, as: m.trackId) }
      // A keyboard already open on the new track played straight to the output until now.
      if keys.armed, keys.trackId == m.trackId { plugKeys() }
    }
    return opening
  }

  /// An engine that has recorded keeps its input node, and after the hardware changes (another sample
  /// rate, headphones) it can refuse to start for as long as it lives. Every node kept from one load to
  /// the next attaches itself again when it has no engine, so they only have to come off the old one.
  private func rebuildEngine() {
    guard !running, !tuning else { return }
    if let result = stopTransport() { finished = result }
    let old = engine
    old.stop()
    keys.unplug(engine: old)
    for (_, chain) in chains { _ = chain.release(from: old) }
    _ = wholeMix?.release(from: old)
    chains = [:]
    songReverb = nil
    wholeMix = nil
    clips = []
    for r in retiring { r.detach(from: old) }
    retiring = []
    let main = old.mainMixerNode
    for node in old.attachedNodes where node !== main && !(node is AVAudioIONode) { old.detach(node) }
    musicKeepFormat = nil
    masterOn = false
    if !guitar.on { try? AVAudioSession.sharedInstance().setActive(false, options: .notifyOthersOnDeactivation) }
    engine = AVAudioEngine()
    keys.move(to: engine)
    hits.move(to: engine)
  }

  // MARK: - Plugins

  /// The plugin open on the loaded track `trackId`, or on the whole mix when that's `WholeMixBus.id`.
  private func loadedPlugin(_ trackId: String, _ plugin: PluginRecord) -> PluginSlot? {
    if PluginHost.isInstrument(plugin) { return instrument.held(plugin) }
    if trackId == WholeMixBus.id { return wholeMix?.plugin(plugin.id, component: PluginHost.key(plugin)) }
    if Guitar.owns(trackId) { return trackId != guitar.trackId ? nil : guitar.chain?.plugin(plugin.id, component: PluginHost.key(plugin)) }
    return chains[trackId]?.plugin(plugin.id, component: PluginHost.key(plugin))
  }

  /// Calls `use` with the plugin as the loaded track has it (its settings brought up to `plugin.state`),
  /// or with a copy opened for the purpose; rejects `promise` when it can't be opened.
  private func withPlugin(_ trackId: String, _ plugin: PluginRecord, _ promise: Promise, use: @escaping (AVAudioUnit) -> Void) {
    if let slot = loadedPlugin(trackId, plugin), let unit = slot.unit {
      slot.settings.apply(plugin.state, to: slot.unit?.auAudioUnit)
      use(unit)
      return
    }
    let opened = { (unit: AVAudioUnit?, failure: String?) in
      guard let unit = unit else {
        promise.reject(self.whyNotOpen(plugin, failure))
        return
      }
      use(unit)
    }
    if PluginHost.isInstrument(plugin) {
      instrument.open(plugin) { slot, failure in opened(slot?.unit, failure) }
    } else {
      spare(plugin, done: opened)
    }
  }

  private func whyNotOpen(_ plugin: PluginRecord, _ failure: String?) -> Exception {
    PluginHost.isInstalled(plugin) ? PluginFailedException(failure ?? "") : PluginMissingException()
  }

  /// Copies of plugins opened to ask them something (presets, their delay) or to show their controls
  /// when the track isn't loaded, by plugin and settings file, so asking again doesn't open another.
  private var spares: [String: AVAudioUnit] = [:]

  private func spare(_ plugin: PluginRecord, done: @escaping (AVAudioUnit?, String?) -> Void) {
    let key = "\(PluginHost.key(plugin))|\(plugin.state)"
    if let kept = spares[key] {
      done(kept, nil)
      return
    }
    PluginHost.open(plugin) { [weak self] unit, failure in
      if let unit = unit, let self = self {
        // Each one runs in its plugin's app extension; a few are plenty.
        if self.spares.count >= 6 { self.spares.removeAll() }
        self.spares[key] = unit
      }
      done(unit, failure)
    }
  }

  /// Writes the plugin's settings to a new temporary file for JS to save with the song, and resolves
  /// `promise` with its path. The loaded track's plugin remembers what it wrote (`PluginSettings`), so the
  /// saved file coming back in `setMix` isn't applied over it; a copy whose settings changed no longer
  /// matches the file it was opened with, so it's let go.
  private func saveState(of unit: AVAudioUnit, trackId: String, plugin: PluginRecord, promise: Promise) {
    do {
      let written = try PluginSettings.write(unit.auAudioUnit)
      if let slot = loadedPlugin(trackId, plugin), slot.unit === unit {
        slot.settings.wrote(written.data)
      } else {
        spares = spares.filter { $0.value !== unit }
      }
      promise.resolve(written.path)
    } catch {
      promise.reject(error)
    }
  }

  /// Apple's peak limiter, which stops samples at full scale (Share mix's, and playback's when it matches loudness).
  static func peakLimiter() -> AVAudioUnitEffect {
    AVAudioUnitEffect(audioComponentDescription: AudioComponentDescription(
      componentType: kAudioUnitType_Effect,
      componentSubType: kAudioUnitSubType_PeakLimiter,
      componentManufacturer: kAudioUnitManufacturer_Apple,
      componentFlags: 0,
      componentFlagsMask: 0
    ))
  }

  /// Sets `limiter` for `master`: bypassed unless the plan turns it on, `preGain` dB going in. Its
  /// parameters (AudioUnitParameters.h): 0 attack and 1 decay (seconds), 2 pre-gain (dB).
  static func setLimiter(_ limiter: AVAudioUnitEffect, _ master: MasterRecord) {
    limiter.bypass = !master.limiter
    AudioUnitSetParameter(limiter.audioUnit, AudioUnitParameterID(kLimiterParam_AttackTime), kAudioUnitScope_Global, 0, 0.005, 0)
    AudioUnitSetParameter(limiter.audioUnit, AudioUnitParameterID(kLimiterParam_DecayTime), kAudioUnitScope_Global, 0, 0.06, 0)
    AudioUnitSetParameter(limiter.audioUnit, AudioUnitParameterID(kLimiterParam_PreGain), kAudioUnitScope_Global, 0, AudioUnitParameterValue(max(-40, min(40, master.preGain))), 0)
  }

  /// The music mixer, attached once.
  private func attachMusic() {
    guard musicMixer.engine == nil else { return }
    engine.attach(musicMixer)
    timePitch.bypass = false
    connectMusic(format: engine.mainMixerNode.outputFormat(forBus: 0))
  }

  /// (Re)connects the music mixer to the main mixer in the output's current format, through time-pitch
  /// and the mono check only while they are in use (`wireOutput`).
  private func connectMusic(format: AVAudioFormat) {
    attachMusic()
    wireOutput(format: format)
  }

  /// Whether Hear in mono is on, and whether the speed or key is changed: the nodes for them are in the
  /// graph only while they do something. A bypassed node still sat in the path, and with them there the
  /// meters moved while nothing was heard, unconfirmed why.
  private var monoOn = false
  private var speedOn = false
  /// Whether playback matches loudness (`setMaster`): the peak limiter is in the path only while it does.
  private var masterOn = false
  private lazy var masterLimiter = Self.peakLimiter()

  /// Music mixer -> [time-pitch] -> [mono check] -> [peak limiter] -> main mixer.
  private func wireOutput(format: AVAudioFormat) {
    let optional: [(AVAudioNode, Bool)] = [(timePitch, speedOn), (monoCheck, monoOn), (masterLimiter, masterOn)]
    if musicKeep.engine == nil { engine.attach(musicKeep) }
    if musicKeepFormat != format {
      musicKeepFormat = format
      musicKeep.outputVolume = 0
      engine.disconnectNodeOutput(musicKeep)
      engine.connect(musicKeep, to: engine.mainMixerNode, fromBus: 0, toBus: engine.mainMixerNode.nextAvailableInputBus, format: format)
    }
    LiveWiring.hold(musicMixer, on: musicKeep, engine: engine, format: format)
    for (node, used) in optional where !used && node.engine != nil {
      engine.disconnectNodeInput(node)
      engine.disconnectNodeOutput(node)
      engine.detach(node)
    }
    var path: [AVAudioNode] = []
    for (node, used) in optional where used {
      if node.engine == nil { engine.attach(node) }
      path.append(node)
    }
    path.append(engine.mainMixerNode)
    for i in 0..<(path.count - 1) { engine.connect(path[i], to: path[i + 1], format: format) }
    let bus = path[0] === engine.mainMixerNode ? engine.mainMixerNode.nextAvailableInputBus : 0
    LiveWiring.join(musicMixer, to: [AVAudioConnectionPoint(node: path[0], bus: bus)], keeping: musicKeep, engine: engine, format: format)
  }

  /// Which microphone, and how, as `appliedInput` remembers it.
  private var inputChoice: String { "\(inputOptions.uid)|\(inputOptions.stereo)|\(inputOptions.raw)|\(inputOptions.channels)" }

  private func activateSession() throws {
    let session = AVAudioSession.sharedInstance()
    // The guitar has it set up for its own input, which is the one everything records from while it's on.
    if guitar.on {
      lastOutput = Self.outputKind()
      return
    }
    let choice = inputChoice
    if choice != appliedInput { ownConfigUntil = Self.now() + 1.5 }
    try setCategory(session)
    try? session.setPreferredIOBufferDuration(0.005)
    try session.setActive(true)
    applyInput(session)
    appliedInput = choice
    lastOutput = Self.outputKind()
  }

  /// The kind of output the sound goes to now, as src/core/output.ts names them (`OutputKind`).
  private static func outputKind() -> String {
    guard let port = AVAudioSession.sharedInstance().currentRoute.outputs.first?.portType else { return "other" }
    switch port {
    case .builtInSpeaker, .builtInReceiver: return "speaker"
    case .headphones: return "wired"
    case .usbAudio, .lineOut: return "usb"
    case .bluetoothA2DP, .bluetoothLE, .bluetoothHFP: return "bluetooth"
    case .airPlay: return "airplay"
    default: return "other"
    }
  }

  /// `.allowAirPlay` is what lets iOS send a `.playAndRecord` session to an AirPlay speaker (the Layers tab's
  /// AirPlay button, or Control Center); without it the speakers aren't offered or the audio stays on the phone.
  /// Bluetooth A2DP lets AirPods play in full quality; the microphone is then the iPhone's own, which is
  /// better for singing than the headset's anyway (and Bluetooth microphones aren't offered: HFP would
  /// turn what's heard down to call quality). Measurement mode leaves out the processing for speech.
  private func setCategory(_ session: AVAudioSession) throws {
    try session.setCategory(.playAndRecord, mode: inputOptions.raw ? .measurement : .default, options: [.defaultToSpeaker, .allowBluetoothA2DP, .allowAirPlay])
  }

  /// The chosen microphone if it's plugged in (otherwise the phone's own choice), stereo on the iPhone's
  /// own microphone, and the level set for the microphone in use where iOS lets it be set. Each is
  /// best effort: a recording still goes ahead with what the phone would have used.
  /// Unconfirmed without a device: that the stereo data source and orientation take effect when set
  /// after activation, before the engine reads the input's format (Apple's stereo sample does it in
  /// this order), and that `setPreferredDataSource(nil)` puts the microphone back as it was.
  private func applyInput(_ session: AVAudioSession) {
    let available = session.availableInputs ?? []
    let chosen = available.first { $0.uid == inputOptions.uid }
    try? session.setPreferredInput(chosen)
    let inUse = chosen ?? session.currentRoute.inputs.first
    if let builtIn = available.first(where: { $0.portType == .builtInMic }) {
      if inputOptions.stereo, inUse?.portType == .builtInMic, let source = Self.stereoSource(builtIn) {
        try? source.setPreferredPolarPattern(.stereo)
        try? builtIn.setPreferredDataSource(source)
        try? session.setPreferredInputOrientation(.portrait)
        stereoApplied = true
      } else if stereoApplied {
        for source in builtIn.dataSources ?? [] where source.preferredPolarPattern == .stereo {
          try? source.setPreferredPolarPattern(nil)
        }
        try? builtIn.setPreferredDataSource(nil)
        stereoApplied = false
      }
    }
    applyInputCount(session)
    applyInputGain(session)
  }

  private func applyInputGain(_ session: AVAudioSession) {
    // A level chosen in Settings, otherwise full: iOS leaves a microphone's level wherever it was last
    // (Voice Memos and other apps share it), and takes came in about 30 dB under Voice Memos' level.
    // Unconfirmed without a device: that this raises the level; the built-in microphone may not allow it.
    if session.isInputGainSettable, let uid = session.currentRoute.inputs.first?.uid {
      try? session.setInputGain(Float(max(0, min(1, inputOptions.gains[uid] ?? 1))))
    }
  }

  /// Asks an audio interface for the number of inputs src/core/recordingInput.ts says are armed, so the input
  /// node's format has them all. Unconfirmed without an interface: that the preferred count, set after
  /// activation and before the engine reads the input's format, is what `inputNode` then reports (Apple's
  /// documentation says the session gives "as many as it can, up to" the preferred number). `beginRecording`
  /// checks the format it is really handed and falls back to one file when it has fewer.
  private func applyInputCount(_ session: AVAudioSession) {
    if inputOptions.channels > 0 {
      let most = session.maximumInputNumberOfChannels
      if most > 0 { try? session.setPreferredInputNumberOfChannels(min(inputOptions.channels, most)) }
      inputCountApplied = true
    } else if inputCountApplied {
      // Back to what the phone's own microphone would use, once, after an interface was asked for more.
      try? session.setPreferredInputNumberOfChannels(inputOptions.stereo ? 2 : 1)
      inputCountApplied = false
    }
  }

  /// The iPhone microphone's data source that records in stereo, the front one where it can (the phone
  /// held upright, screen toward you, as Settings says).
  private static func stereoSource(_ port: AVAudioSessionPortDescription) -> AVAudioSessionDataSourceDescription? {
    let sources = (port.dataSources ?? []).filter { $0.supportedPolarPatterns?.contains(.stereo) == true }
    return sources.first { $0.orientation == .front } ?? sources.first
  }

  private static func inputKind(_ type: AVAudioSession.Port) -> String {
    switch type {
    case .builtInMic: return "builtIn"
    case .headsetMic: return "headset"
    case .usbAudio: return "usb"
    default: return "other"
    }
  }

  private func prepareClicks() {
    attachMusic()
    clicks.prepare(engine: engine, into: musicMixer, rate: engine.mainMixerNode.outputFormat(forBus: 0).sampleRate)
  }

  private func startTransport(startAt: Double, clicks: [ClickRecord], segments: [SegmentRecord], recordTo base: String?, inputs: [[Int]], monitor: Bool, monitorTrack: String = "", keepPlayed: Bool = false) throws {
    // As in `load`: a recording still going is kept for the next `stop`.
    if let result = stopTransport() { finished = result }
    // The tuner's tap is on the same input bus a recording uses, unless it's listening to the guitar.
    if tuning { stopTuner() }
    try activateSession()
    // A start that throws part way (the engine won't start, a clip's file won't read) leaves nothing
    // behind: the input tap off, the recording's file closed and deleted, the players stopped. A tap left on
    // the input bus makes the next installTap there raise an exception, and an empty file left in
    // `recordingFolder` comes back as a blank scrap at the next launch (src/core/recovery.ts).
    var started = false
    defer { if !started, let empty = stopTransport() { Self.removeRecording(empty) } }
    prepareClicks()

    if let base = base {
      try beginRecording(base, inputs: inputs, on: guitar.engine ?? engine)
      // The guitar is heard through its own effects already; both would be heard twice.
      if monitor && !recordingGuitar {
        if monitorMixer.engine == nil { engine.attach(monitorMixer) }
        let input = engine.inputNode
        // With an interface sending more than two inputs this connects them all; which of them the
        // mixer sends to the headphones (expected: the first two) is unconfirmed without an interface.
        do {
          try refusable { engine.connect(input, to: monitorMixer, format: input.outputFormat(forBus: 0)) }
        } catch let refused as InputRefused {
          throw EngineStartException(refused.reason)
        }
        // Into the track's own chain, so the singer hears its reverb and echo; a mixer input takes
        // its next free bus, leaving the clips' connections alone.
        engine.connect(monitorMixer, to: chains[monitorTrack]?.input ?? engine.mainMixerNode, format: nil)
        monitorMixer.outputVolume = 1
        monitoring = true
      }
    }

    if !engine.isRunning {
      engine.prepare()
      do {
        try engine.start()
      } catch {
        // JS tries again on a new engine (src/core/engineRetry.ts), whether this was to play or to record.
        let output = Int(engine.outputNode.outputFormat(forBus: 0).sampleRate)
        let session = Int(AVAudioSession.sharedInstance().sampleRate)
        throw EngineStartException("error \((error as NSError).code), output \(output) Hz, session \(session) Hz")
      }
    }
    // Now that the engine runs, the mixer has the rate it plays at; the clips start a moment from now.
    if keepPlayed { played.start(on: engine.mainMixerNode) }

    // Everything starts together a little ahead of now, so scheduling has time to finish.
    let lead = 0.12
    let host = mach_absolute_time() + AVAudioTime.hostTime(forSeconds: lead)
    let when = AVAudioTime(hostTime: host)

    try queue(segments, from: startAt)

    self.startHost = host
    self.startAt = startAt
    self.running = true
    started = true
    for (player, _, _, _) in clips { player.play(at: when) }
    self.clicks.start(clicks.map(\.click), from: startAt, at: when)
    startMeters()
    startSweeps()
  }

  /// Queues `segments` on the loaded clips' players, to play from timeline time `startAt`. Each player's are
  /// queued in time order; JS never gives one player overlapping ones.
  private func queue(_ segments: [SegmentRecord], from startAt: Double) throws {
    let faded = FadedPieces()
    for segment in segments.sorted(by: { $0.clip == $1.clip ? $0.at < $1.at : $0.clip < $1.clip }) {
      guard segment.clip >= 0, segment.clip < clips.count else { continue }
      let (player, _, file, _) = clips[segment.clip]
      try scheduleSegment(segment.played, on: player, from: file, startAt: startAt, faded: faded)
    }
  }

  // MARK: - Changing what plays while it plays

  /// How far ahead of now a change has to be, so its players are connected and their segments queued in time.
  private static let swapLead = 0.08
  /// How long before a change with no crossfade the old clips are silent, and how long after it they are let go.
  private static let swapHush = 0.01
  private static let swapLinger = 0.5

  /// Sets where the timeline is by the clicks' count of samples rather than the time since playback started
  /// (`ClickTrack.rendered`), so what starts next to clips that have played for minutes starts in time with
  /// them, and a recording made over them lands where it was sung. A few milliseconds at most: anything more is
  /// a reading not to be trusted. Not at another speed or key, where the clicks are counted before time-pitch.
  private func reanchor() {
    guard running, rate == 1, !speedOn, let now = clicks.rendered() else { return }
    let host = AVAudioTime.hostTime(forSeconds: now.host)
    guard abs(position(at: host) - now.time) < 0.05 else { return }
    startHost = host
    startAt = now.time
  }

  /// The host time (seconds) timeline time `t` is heard at. Throws when that's too soon to make, or nothing is running.
  private func leadTo(_ t: Double) throws -> Double {
    guard running, rate > 0 else { throw SwapFailedException() }
    let host = AVAudioTime.seconds(forHostTime: startHost) + (t - startAt) / rate
    guard host - Self.now() >= Self.swapLead else { throw SwapFailedException() }
    return host
  }

  /// `rearrange`. Unconfirmed without a device: that connecting new players to a running engine's mixers doesn't
  /// make the render skip (check/main.swift hears nothing else stop), and that a player started at a host time
  /// `swapLead` ahead plays its first sample on it. If the song is heard to stutter or to flam at an edit, that's why.
  private func rearrange(_ plan: RearrangeRecord) throws {
    guard plan.kept.count == plan.clips.count else { throw SwapFailedException() }
    reanchor()
    // `at` is in the new run's time, which is `shift` on from the one playing.
    let host = try leadTo(plan.at - plan.shift)
    var next: [(player: AVAudioPlayerNode, stage: AVAudioUnit?, file: AVAudioFile, clip: ClipRecord)] = []
    var fresh: [ClipLeaving] = []
    var going = Set(clips.indices)
    do {
      let faded = FadedPieces()
      let segments = Dictionary(grouping: plan.segments, by: \.clip)
      for (i, record) in plan.clips.enumerated() {
        let kept = plan.kept[i]
        if kept >= 0 {
          guard going.remove(kept) != nil else { throw SwapFailedException() }
          next.append((clips[kept].player, clips[kept].stage, clips[kept].file, record))
          continue
        }
        guard let mixer = chains[record.trackId]?.input else { throw SwapFailedException() }
        let file = try AVAudioFile(forReading: URL(fileURLWithPath: record.path))
        let player = AVAudioPlayerNode()
        engine.attach(player)
        let stage = clipGainStage(record.gain, engine: engine, live: true)
        fresh.append(ClipLeaving(player: player, stage: stage))
        connectClip(player, through: stage, to: mixer, format: file.processingFormat, engine: engine)
        for segment in (segments[i] ?? []).sorted(by: { $0.at < $1.at }) {
          try scheduleSegment(segment.played, on: player, from: file, startAt: plan.at, faded: faded)
        }
        next.append((player, stage, file, record))
      }
      // Opening and queuing them took long enough that they'd start late.
      guard host - Self.now() >= 0.01 else { throw SwapFailedException() }
    } catch {
      for f in fresh { f.detach(from: engine) }
      throw error
    }

    let when = AVAudioTime(hostTime: AVAudioTime.hostTime(forSeconds: host))
    for f in fresh { f.player.play(at: when) }
    // What had been waiting to go at a later moment (a take tuned again, at the loop's next pass) goes now too:
    // src/core/run.ts `rearranged` starts afresh whatever was to take over from it.
    for r in retiring where r.gone > host + plan.fade { r.leave(at: host, fade: plan.fade) }
    for index in going {
      let leaving = ClipLeaving(player: clips[index].player, stage: clips[index].stage)
      leaving.leave(at: plan.fade > 0 ? host : host - Self.swapHush, fade: plan.fade)
      retiring.append(leaving)
      DispatchQueue.main.asyncAfter(deadline: .now() + (host - Self.now()) + plan.fade + Self.swapLinger) { [weak self] in
        guard let self = self, let slot = self.retiring.firstIndex(where: { $0 === leaving }) else { return }
        self.retiring.remove(at: slot)
        leaving.detach(from: self.engine)
      }
    }
    for (i, kept) in plan.kept.enumerated() where kept >= 0 && plan.clips[i].gain > 0 {
      if let stage = next[i].stage { TrackLevelUnit.setGain(stage, plan.clips[i].gain) }
    }
    clips = next
    if plan.shift != 0 {
      startAt += plan.shift
      clicks.shift(by: plan.shift)
    }
  }

  /// How a seek fades the music out (`seekFadeSteps` steps of `seekFadeStep` seconds) and back in, and
  /// how far ahead of now it starts the players once their queues are made. The new audio's own first
  /// moment rises from silence too (`fadeInAt`, src/core/loop.ts), so landing mid-note doesn't click.
  private static let seekFadeSteps = 6
  private static let seekFadeStep = 0.002
  private static let seekLead = 0.05
  /// Counts seeks, so one still fading out when another (or a stop) comes in does nothing more.
  private var seekGeneration = 0

  /// `seek`. Unconfirmed without a device: that stepping `musicMixer.outputVolume` every 2 ms is heard as
  /// a fade rather than as small steps, and that `seekLead` is enough for every player to start on the
  /// same render cycle. If a seek is heard to click, or the tracks to flam just after one, that's why.
  private func seek(to startAt: Double, clicks: [ClickRecord], segments: [SegmentRecord], promise: Promise) {
    recordLock.lock()
    let recording = !recordOutputs.isEmpty
    recordLock.unlock()
    guard running, !recording else {
      promise.reject(SeekFailedException())
      return
    }
    seekGeneration += 1
    let mine = seekGeneration
    // From wherever an earlier seek's fade had got to.
    let from = musicMixer.outputVolume
    let steps = Self.seekFadeSteps
    for k in 1...steps {
      DispatchQueue.main.asyncAfter(deadline: .now() + Self.seekFadeStep * Double(k)) { [weak self] in
        guard let self = self, self.seekGeneration == mine, self.running else { return }
        self.musicMixer.outputVolume = from * Float(steps - k) / Float(steps)
      }
    }
    DispatchQueue.main.asyncAfter(deadline: .now() + Self.seekFadeStep * Double(steps + 1)) { [weak self] in
      // A newer seek has it now, or a stop or a new start came in between (`stopTransport` puts the volume back).
      guard let self = self, self.seekGeneration == mine, self.running else {
        promise.resolve(nil)
        return
      }
      do {
        try self.restartTransport(at: startAt, clicks: clicks, segments: segments)
        promise.resolve(nil)
      } catch {
        self.musicMixer.outputVolume = 1
        promise.reject(error)
      }
    }
  }

  /// How long before a scrub grain starts: just time to start the players together.
  private static let scrubLead = 0.015

  /// One grain of scrubbing: like the second half of a seek, but at once, with no fade out before it and no
  /// fade in after (the grain's own ramps are in `segments`). Unconfirmed without a device: that a grain
  /// every 60 ms is heard as the sound under the finger rather than as clicking, and that restarting the
  /// players this often is cheap enough. If it clicks, or stutters on a long song, that's why.
  private func scrub(at startAt: Double, segments: [SegmentRecord]) throws {
    recordLock.lock()
    let recording = !recordOutputs.isEmpty
    recordLock.unlock()
    guard running, !recording else { throw SeekFailedException() }
    endListening()
    // A seek's fade still going would turn the music down under the grain; this takes its place.
    seekGeneration += 1
    musicMixer.outputVolume = 1
    for (player, _, _, _) in clips { player.stop() }
    for r in retiring { r.player.stop() }
    clicks.stop()

    try queue(segments, from: startAt)
    let host = mach_absolute_time() + AVAudioTime.hostTime(forSeconds: Self.scrubLead)
    let when = AVAudioTime(hostTime: host)
    startHost = host
    self.startAt = startAt
    for (player, _, _, _) in clips { player.play(at: when) }
  }

  /// The second half of a seek: the players stopped and started again from `startAt` with what JS gave,
  /// and the volume brought back up over the lead (an effect's tail is still ringing behind it).
  private func restartTransport(at startAt: Double, clicks: [ClickRecord], segments: [SegmentRecord]) throws {
    // What's heard from here is somewhere else in the song; JS listens again.
    endListening()
    for (player, _, _, _) in clips { player.stop() }
    for r in retiring { r.player.stop() }
    self.clicks.stop()

    try queue(segments, from: startAt)

    // Unlike `startTransport`, the lead is counted from after the queues are made, so it only has to
    // cover starting the players.
    let host = mach_absolute_time() + AVAudioTime.hostTime(forSeconds: Self.seekLead)
    let when = AVAudioTime(hostTime: host)
    startHost = host
    self.startAt = startAt
    for (player, _, _, _) in clips { player.play(at: when) }
    self.clicks.start(clicks.map(\.click), from: startAt, at: when)

    let mine = seekGeneration
    let steps = Self.seekFadeSteps
    for k in 1...steps {
      DispatchQueue.main.asyncAfter(deadline: .now() + Self.seekLead * Double(k) / Double(steps)) { [weak self] in
        guard let self = self, self.seekGeneration == mine, self.running else { return }
        self.musicMixer.outputVolume = Float(k) / Float(steps)
      }
    }
  }

  // MARK: - Filter sweeps

  /// Sets every sweeping filter and volume line for where the timeline is now: in song time, so in a
  /// loop each pass sounds the way that part of the song does when it plays straight through.
  private func moveSweeps() {
    var t = position()
    if sweepLoopLength > 0, t >= sweepLoopStart {
      t = sweepLoopStart + fmod(t - sweepLoopStart, sweepLoopLength)
    }
    for (_, chain) in chains where chain.moving { chain.follow(at: t) }
  }

  private func startSweeps() {
    sweepTimer?.invalidate()
    moveSweeps()
    let timer = Timer(timeInterval: 0.01, repeats: true) { [weak self] _ in
      guard let self = self, self.running else { return }
      self.moveSweeps()
      self.sendMeters()
    }
    // In the common modes, so scrolling a list doesn't pause the sweep.
    RunLoop.main.add(timer, forMode: .common)
    sweepTimer = timer
  }

  private func stopSweeps() {
    sweepTimer?.invalidate()
    sweepTimer = nil
  }

  // MARK: - Meters

  /// A tap on each track's chain, after its level, pan and volume line, and on the mix (the whole mix bus,
  /// without the click) before speed and key. Unconfirmed without a device: that a mixer node's tap hears it after its `outputVolume` (a
  /// track's level); if the meters don't move with the volume slider, it's before. iOS may hand a tap
  /// more than the 1024 frames asked for (about a tenth of a second), which only makes them steadier.
  private func startMeters() {
    stopMeters(report: false)
    lastMetersAt = 0
    for (id, chain) in chains { meter(chain, as: id) }
    // The mix's tap is on the whole mix bus's last node, before the click joins it in `musicMixer`: the
    // meter and the spectrum show the music, as Share mix has it, and the click can't make it go over.
    if let last = wholeMix?.output, last.engine != nil {
      last.installTap(onBus: 0, bufferSize: 1024, format: nil) { [weak self] buffer, _ in
        self?.heard(buffer, on: nil)
      }
      metered.append(last)
    }
  }

  private func meter(_ chain: TrackChain, as id: String) {
    guard chain.output.engine != nil else { return }
    chain.output.installTap(onBus: 0, bufferSize: 1024, format: nil) { [weak self] buffer, _ in
      self?.heard(buffer, on: id)
    }
    metered.append(chain.output)
  }

  /// Takes the taps off. `report` sends a last `onMeters` with `done`, so the meters go blank.
  private func stopMeters(report: Bool) {
    // Outside the lock: removing a tap waits for a tap call in progress, which may be waiting on it.
    for node in metered where node.engine != nil { node.removeTap(onBus: 0) }
    let had = !metered.isEmpty
    metered = []
    meterLock.lock()
    meterLevels = [:]
    mixMeter = Meter()
    meterLock.unlock()
    if report && had { sendEvent("onMeters", ["levels": [String: Double](), "mix": 0.0, "done": true]) }
  }

  private func heard(_ buffer: AVAudioPCMBuffer, on track: String?) {
    let peak = Self.peak(of: buffer)
    meterLock.lock()
    if let id = track { meterLevels[id, default: Meter()].heard(peak) } else { mixMeter.heard(peak) }
    if let target = spectrumTarget, target == (track ?? "mix") { collectSpectrum(buffer) }
    meterLock.unlock()
  }

  /// Keeps the buffer, mixed to mono, for the next `onSpectrum` (under `meterLock`, on the tap's thread,
  /// which isn't the render thread, so it may allocate). Only the latest window is kept.
  private func collectSpectrum(_ buffer: AVAudioPCMBuffer) {
    guard let data = buffer.floatChannelData else { return }
    let frames = Int(buffer.frameLength)
    let channels = Int(buffer.format.channelCount)
    guard frames > 0, channels > 0 else { return }
    spectrumRate = buffer.format.sampleRate
    let scale = 1 / Float(channels)
    for n in 0..<frames {
      var sum: Float = 0
      for ch in 0..<channels { sum += data[ch][n] }
      spectrumSamples.append(sum * scale)
    }
    let window = Self.spectrumWindow
    if spectrumSamples.count > window * 2 { spectrumSamples.removeFirst(spectrumSamples.count - window) }
  }

  private func sendMeters() {
    let now = Self.now()
    guard !metered.isEmpty, now - lastMetersAt >= 0.05 else { return }
    lastMetersAt = now
    meterLock.lock()
    var levels: [String: Double] = [:]
    for id in Array(meterLevels.keys) { levels[id] = meterLevels[id]!.report() }
    let mix = mixMeter.report()
    // A window every other report (about 10 a second), once a whole one has come in.
    var spectrum: [Float]? = nil
    if spectrumTarget != nil, spectrumSamples.count >= Self.spectrumWindow, !sentSpectrumLast {
      spectrum = Array(spectrumSamples.suffix(Self.spectrumWindow))
      spectrumSamples.removeFirst(spectrumSamples.count - Self.spectrumWindow / 2)
    }
    sentSpectrumLast = spectrum != nil
    let rate = spectrumRate
    meterLock.unlock()
    // How far each compressor is turning down, for the compression meter (src/core/meters.ts `squeezeOf`).
    var squeeze: [String: Double] = [:]
    for (id, chain) in chains { if let db = chain.squeeze { squeeze[id] = db } }
    sendEvent("onMeters", ["levels": levels, "mix": mix, "squeeze": squeeze])
    if let samples = spectrum { sendEvent("onSpectrum", ["samples": samples.map { Double($0) }, "rate": rate]) }
  }

  /// Seconds on the host clock, for the meters' pace and `ownConfigUntil`.
  static func now() -> Double {
    AVAudioTime.seconds(forHostTime: mach_absolute_time())
  }

  /// The loudest sample in a buffer, over every channel.
  static func peak(of buffer: AVAudioPCMBuffer) -> Float {
    guard let data = buffer.floatChannelData else { return 0 }
    var peak: Float = 0
    for ch in 0..<Int(buffer.format.channelCount) {
      for i in 0..<Int(buffer.frameLength) { peak = max(peak, abs(data[ch][i])) }
    }
    return peak
  }

  /// Stops everything. Returns the finished recording, if one was going.
  @discardableResult
  private func stopTransport() -> [String: Any]? {
    let stoppedAt = position()
    // A seek fading the music out or back in stops there, and leaves it at full volume.
    seekGeneration += 1
    musicMixer.outputVolume = 1
    stopSweeps()
    stopMeters(report: true)
    for (player, _, _, _) in clips { player.stop() }
    for r in retiring { r.player.stop() }
    clicks.stop()
    if monitoring {
      engine.disconnectNodeInput(monitorMixer)
      engine.disconnectNodeOutput(monitorMixer)
      monitoring = false
    }
    endListening()
    let result = endRecording()
    if engine.isRunning && !tuning { engine.stop() }
    if running { startAt = stoppedAt }
    running = false
    return result
  }

  // MARK: - The lock screen

  /// The buttons, each passed to JS as `onRemote`; they stay off until `setNowPlaying`.
  private func addRemoteCommands() {
    let center = MPRemoteCommandCenter.shared()
    func add(_ command: MPRemoteCommand, _ body: @escaping (MPRemoteCommandEvent) -> [String: Any]?) {
      command.isEnabled = false
      let target = command.addTarget { [weak self] event in
        guard let self = self, let sent = body(event) else { return .commandFailed }
        self.sendEvent("onRemote", sent)
        return .success
      }
      remoteTargets.append((command, target))
    }
    add(center.playCommand) { _ in ["command": "play"] }
    add(center.pauseCommand) { _ in ["command": "pause"] }
    add(center.togglePlayPauseCommand) { _ in ["command": "toggle"] }
    add(center.skipBackwardCommand) { event in
      guard let skip = event as? MPSkipIntervalCommandEvent else { return nil }
      return ["command": "skip", "by": -skip.interval]
    }
    add(center.skipForwardCommand) { event in
      guard let skip = event as? MPSkipIntervalCommandEvent else { return nil }
      return ["command": "skip", "by": skip.interval]
    }
    add(center.changePlaybackPositionCommand) { event in
      guard let change = event as? MPChangePlaybackPositionCommandEvent else { return nil }
      return ["command": "seek", "to": change.positionTime]
    }
  }

  /// Unconfirmed without a device: that iOS shows these for a `.playAndRecord` session (it should, for
  /// one that isn't mixed with others), and that a press while paused and in the background reaches JS.
  private func showNowPlaying(_ info: NowPlayingRecord) {
    let center = MPRemoteCommandCenter.shared()
    center.playCommand.isEnabled = true
    center.pauseCommand.isEnabled = true
    center.togglePlayPauseCommand.isEnabled = true
    let jumps = info.skip > 0
    let interval = [NSNumber(value: jumps ? info.skip : 15)]
    center.skipBackwardCommand.preferredIntervals = interval
    center.skipForwardCommand.preferredIntervals = interval
    center.skipBackwardCommand.isEnabled = jumps
    center.skipForwardCommand.isEnabled = jumps
    center.changePlaybackPositionCommand.isEnabled = jumps && info.length > 0
    var shown: [String: Any] = [
      MPMediaItemPropertyTitle: info.title,
      MPMediaItemPropertyArtist: info.detail,
      MPNowPlayingInfoPropertyElapsedPlaybackTime: info.at,
      MPNowPlayingInfoPropertyPlaybackRate: info.rate,
      MPNowPlayingInfoPropertyDefaultPlaybackRate: 1.0,
      MPNowPlayingInfoPropertyMediaType: MPNowPlayingInfoMediaType.audio.rawValue,
      MPMediaItemPropertyArtwork: artwork(color: info.color, letter: info.letter),
    ]
    if info.length > 0 { shown[MPMediaItemPropertyPlaybackDuration] = info.length }
    MPNowPlayingInfoCenter.default().nowPlayingInfo = shown
  }

  private func hideNowPlaying() {
    let center = MPRemoteCommandCenter.shared()
    for command in [center.playCommand, center.pauseCommand, center.togglePlayPauseCommand, center.skipBackwardCommand, center.skipForwardCommand, center.changePlaybackPositionCommand] {
      command.isEnabled = false
    }
    MPNowPlayingInfoCenter.default().nowPlayingInfo = nil
  }

  /// The song's tile: its color, with its letter in white, as the song list draws it (src/ui/SongTile.tsx).
  private func artwork(color: String, letter: String) -> MPMediaItemArtwork {
    let key = "\(color)|\(letter)"
    if let made = nowPlayingArt, made.key == key { return made.art }
    let side: CGFloat = 600
    let image = UIGraphicsImageRenderer(size: CGSize(width: side, height: side)).image { context in
      Self.color(hex: color).setFill()
      context.fill(CGRect(x: 0, y: 0, width: side, height: side))
      let attributes: [NSAttributedString.Key: Any] = [
        .font: UIFont.systemFont(ofSize: side * 0.45, weight: .bold),
        .foregroundColor: UIColor.white,
      ]
      let text = letter as NSString
      let size = text.size(withAttributes: attributes)
      text.draw(at: CGPoint(x: (side - size.width) / 2, y: (side - size.height) / 2), withAttributes: attributes)
    }
    let art = MPMediaItemArtwork(boundsSize: image.size) { _ in image }
    nowPlayingArt = (key, art)
    return art
  }

  /// "#RRGGBB" as a color; gray for anything else.
  private static func color(hex: String) -> UIColor {
    let digits = hex.hasPrefix("#") ? String(hex.dropFirst()) : hex
    guard digits.count == 6, let value = UInt32(digits, radix: 16) else { return .gray }
    return UIColor(
      red: CGFloat((value >> 16) & 0xFF) / 255,
      green: CGFloat((value >> 8) & 0xFF) / 255,
      blue: CGFloat(value & 0xFF) / 255,
      alpha: 1
    )
  }

  private func endByItself(_ reason: String, _ details: [String: Any] = [:]) {
    guard running else { return }
    if let result = stopTransport() { finished = result }
    sendEvent("onStopped", details.merging(["reason": reason]) { _, given in given })
    resumeLive()
  }

  // MARK: - Playing a Keys track live

  /// Wires the synth into the played track's chain, or the main mixer when the loaded arrangement has none.
  /// Starts MIDI keyboards playing the synth (MidiInput.swift), and tells JavaScript what each played and
  /// where in the song: `at` is the song time it arrived at while the song plays, and null while it doesn't.
  private func listenToMidi() {
    guard !midi.open else { return }
    midi.forward = { [weak self] status, d1, d2 in self?.keys.note(status, d1, d2) }
    midi.onMessage = { [weak self] status, d1, d2, host in
      guard let self = self else { return }
      // Read on CoreMIDI's thread, as `position` is read on JavaScript's.
      let at: Any = self.running ? self.position(at: host) : NSNull()
      self.sendEvent("onMidi", ["status": Int(status), "data1": Int(d1), "data2": Int(d2), "at": at])
    }
    midi.onSources = { [weak self] in self?.sendEvent("onMidiSources", ["names": MidiInput.sourceNames()]) }
    if midi.start() { sendEvent("onMidiSources", ["names": MidiInput.sourceNames()]) }
  }

  private func plugKeys() {
    guard keys.armed, let id = keys.trackId else { return }
    keys.connect(engine: engine, to: chains[id]?.input ?? engine.mainMixerNode)
  }

  /// Starts the engine for an open keyboard or the drum sounds when nothing else has it running. Best
  /// effort: a key that can't sound now sounds once the next play, stop, `armKeys` or `hit` starts the engine again.
  private func resumeLive() {
    guard live, !running, !engine.isRunning else { return }
    do {
      try activateSession()
      engine.prepare()
      try engine.start()
    } catch {}
  }

  // MARK: - The tuner

  private func startTuner() throws {
    if guitar.on {
      tuneGuitar()
      return
    }
    guard !running else { return }
    stopTuner()
    try activateSession()
    let input = engine.inputNode
    let format = input.outputFormat(forBus: 0)
    guard format.sampleRate > 0, format.channelCount > 0 else { throw NoMicrophoneException() }
    setUpTuner(rate: format.sampleRate)
    do {
      try input.tapMicrophone(bufferSize: 2048, format: format) { [weak self] buffer, _ in
        self?.tunerReceived(buffer, channel: 0)
      }
    } catch let refused as InputRefused {
      throw EngineStartException(refused.reason)
    }
    // On from here, so a start that throws takes the tap off again: one left on the input bus makes the
    // next installTap there (the tuner's or a recording's) raise an exception, which ends the app.
    tuning = true
    if !engine.isRunning {
      do {
        engine.prepare()
        try engine.start()
      } catch {
        stopTuner()
        throw error
      }
    }
  }

  private func setUpTuner(rate: Double) {
    tunerStep = max(1, Int(rate / 12000))
    tunerRate = rate / Double(tunerStep)
    tunerSamples = []
    tunerSamples.reserveCapacity(Self.tunerWindow * 2)
  }

  /// The tuner on what the guitar's engine hears, with how loud it is. Nothing of its own to start, so it can go on while a song plays.
  private func tuneGuitar() {
    guard let format = guitar.format else { return }
    guitar.unhear("tuner")
    setUpTuner(rate: format.sampleRate)
    guitarPeak = 0
    guitarSaidAt = 0
    tuningGuitar = true
    let channel = guitar.channel
    guitar.hear("tuner") { [weak self] buffer, _ in
      guard let self = self else { return }
      self.tunerReceived(buffer, channel: channel)
      guard let data = buffer.floatChannelData?[channel] else { return }
      for i in 0..<Int(buffer.frameLength) { self.guitarPeak = max(self.guitarPeak, abs(data[i])) }
      let now = Self.now()
      guard now - self.guitarSaidAt >= 0.05 else { return }
      self.guitarSaidAt = now
      self.sendEvent("onGuitarLevel", ["level": Double(self.guitarPeak)])
      self.guitarPeak = 0
    }
  }

  private func stopTuner() {
    if tuningGuitar {
      guitar.unhear("tuner")
      tuningGuitar = false
    }
    guard tuning else { return }
    tuning = false
    engine.inputNode.removeTap(onBus: 0)
    if !running && engine.isRunning && !live { engine.stop() }
  }

  /// Averages every `tunerStep` samples of `channel` into one (which also takes off what's too
  /// high to matter for a pitch) and sends the latest window each time half of one has come in.
  private func tunerReceived(_ buffer: AVAudioPCMBuffer, channel: Int) {
    guard let data = buffer.floatChannelData?[channel] else { return }
    let frames = Int(buffer.frameLength)
    var i = 0
    while i + tunerStep <= frames {
      var sum: Float = 0
      for j in 0..<tunerStep { sum += data[i + j] }
      tunerSamples.append(sum / Float(tunerStep))
      i += tunerStep
    }
    let window = Self.tunerWindow
    if tunerSamples.count >= window {
      let samples = Array(tunerSamples.suffix(window))
      tunerSamples.removeFirst(tunerSamples.count - window / 2)
      sendEvent("onSamples", ["samples": samples.map { Double($0) }, "rate": tunerRate])
    }
  }

  // MARK: - The guitar

  /// `openGuitar`. Unconfirmed without an interface: that the input count and buffer asked for here are what the guitar's engine then
  /// reads, and that asking while a song plays doesn't stop it (a change that does is said like any other).
  private func openGuitar(_ uid: String) throws -> [String: Any] {
    recordLock.lock()
    let recording = !recordOutputs.isEmpty
    recordLock.unlock()
    guard !recording else { throw LiveRecordingException() }
    stopGuitar()
    endListening()
    let session = AVAudioSession.sharedInstance()
    ownConfigUntil = Self.now() + 1.5
    try setCategory(session)
    try? session.setPreferredIOBufferDuration(0.0025)
    try session.setActive(true)
    if let chosen = (session.availableInputs ?? []).first(where: { $0.uid == uid }) { try? session.setPreferredInput(chosen) }
    // Every input the interface has: which one the guitar is on is JS's to say.
    let most = session.maximumInputNumberOfChannels
    if most > 1 {
      try? session.setPreferredInputNumberOfChannels(min(most, 16))
      inputCountApplied = true
    }
    applyInputGain(session)
    // The next recording without the guitar sets the session up as its own again.
    appliedInput = nil
    lastOutput = Self.outputKind()
    let port = session.currentRoute.inputs.first
    return [
      "uid": port?.uid ?? "",
      "name": port?.portName ?? "",
      "kind": port.map { Self.inputKind($0.portType) } ?? "other",
      "channels": session.inputNumberOfChannels,
      "output": Self.outputKind(),
    ]
  }

  private func startGuitar(channel: Int, mix: MixRecord) throws {
    // The tuner on the other engine has the input open: it starts again on the guitar's.
    let retune = tuning
    if tuning { stopTuner() }
    endListening()
    defer { if retune { sendEvent("onTunerStopped") } }
    try guitar.start(channel: channel, mix: mix, clock: clock) { [weak self] pluginId, reason in
      guard let self = self else { return }
      self.sendEvent("onPlugin", ["trackId": self.guitar.trackId, "pluginId": pluginId, "reason": (reason as Any?) ?? NSNull()])
    }
  }

  /// Turns the guitar off, with whatever was listening to it. A recording of it ends as one does when its microphone goes.
  private func stopGuitar() {
    guard guitar.on else { return }
    if recordingGuitar { endByItself("route", ["to": Self.outputKind()]) }
    endListening()
    let retune = tuningGuitar
    if tuningGuitar { stopTuner() }
    guitar.stop()
    if retune { sendEvent("onTunerStopped") }
  }

  /// iOS stopped it: a call, or the interface unplugged.
  private func endGuitar(_ reason: String) {
    guard guitar.on else { return }
    stopGuitar()
    sendEvent("onGuitar", ["reason": reason])
  }

  // MARK: - Recording

  /// One file of a recording: where it is, which input channels (zero-based) go into it, or nil for every
  /// channel the input node gives, as a recording from one input has always been.
  final class RecordOutput {
    let path: String
    let channels: [Int]?
    /// Whether these inputs were asked for by number (`recordInputs`), and so are said when it's done, or it's just the one the guitar is on.
    let named: Bool
    var file: AVAudioFile?
    /// Reused for each tap call: the channels picked out of the input's buffer.
    var scratch: AVAudioPCMBuffer?
    var peak: Float = 0
    init(path: String, channels: [Int]?, named: Bool = true, file: AVAudioFile) {
      self.path = path
      self.channels = channels
      self.named = named
      self.file = file
    }
  }

  /// The inputs of `asked` the format can hold, or nil to record the input node as it is. Only whole,
  /// well-formed groups of one input or two next to each other are written (src/core/recordingInput.ts
  /// `InputGroup` decides them; this only drops what the interface didn't send), and only from float,
  /// non-interleaved buffers, which is what an input tap hands over; anything else is not guessed at.
  private static func usableInputs(_ asked: [[Int]], format: AVAudioFormat) -> [[Int]]? {
    guard !asked.isEmpty, format.commonFormat == .pcmFormatFloat32, !format.isInterleaved else { return nil }
    var used: [[Int]] = []
    var taken = Set<Int>()
    for group in asked where (group.count == 1 || group.count == 2) && group.allSatisfy({ $0 >= 0 && $0 < Int(format.channelCount) && !taken.contains($0) }) {
      if group.count == 2 && group[1] != group[0] + 1 { continue }
      used.append(group)
      taken.formUnion(group)
    }
    return used.isEmpty ? nil : used
  }

  /// The files a recording of `format` is written to as it goes, named from `base`: one per group of `asked`, or one
  /// holding every channel when those can't be had (`usableInputs`). While the guitar is on, `guitar` is the input it's on, and
  /// that one alone is what's kept when none is asked for: an interface can send the phone's own sound back on the others.
  static func openOutputs(_ base: String, inputs asked: [[Int]], format: AVAudioFormat, guitar: Int? = nil) throws -> [RecordOutput] {
    // PCM in a .caf, not ALAC in an .m4a: an .m4a is only readable once it is finished, and a .caf is
    // readable however far it got, so a take cut off by a crash or a dead battery can be recovered.
    // `endRecording` converts it to lossless ALAC when the recording stops. Every input's file is written
    // this way, and the names (`-ch3`, `-ch1-2`) are what src/core/recovery.ts reads to put them back together.
    func pcm(channels: AVAudioChannelCount) -> [String: Any] {
      [
        AVFormatIDKey: kAudioFormatLinearPCM,
        AVSampleRateKey: format.sampleRate,
        AVNumberOfChannelsKey: channels,
        AVLinearPCMBitDepthKey: 24,
        AVLinearPCMIsFloatKey: false,
        AVLinearPCMIsBigEndianKey: false,
      ]
    }
    var outputs: [RecordOutput] = []
    do {
      if let groups = Self.usableInputs(asked, format: format) {
        for group in groups {
          let suffix = "-ch" + group.map { String($0 + 1) }.joined(separator: "-")
          let path = base + suffix + ".caf"
          let file = try AVAudioFile(forWriting: URL(fileURLWithPath: path), settings: pcm(channels: AVAudioChannelCount(group.count)), commonFormat: .pcmFormatFloat32, interleaved: false)
          outputs.append(RecordOutput(path: path, channels: group, file: file))
        }
      } else if let guitar = guitar, let group = Self.usableInputs([[guitar]], format: format)?.first {
        let path = base + ".caf"
        let file = try AVAudioFile(forWriting: URL(fileURLWithPath: path), settings: pcm(channels: 1), commonFormat: .pcmFormatFloat32, interleaved: false)
        outputs.append(RecordOutput(path: path, channels: group, named: false, file: file))
      } else {
        let path = base + ".caf"
        let file = try AVAudioFile(forWriting: URL(fileURLWithPath: path), settings: pcm(channels: format.channelCount), commonFormat: format.commonFormat, interleaved: format.isInterleaved)
        outputs.append(RecordOutput(path: path, channels: nil, file: file))
      }
    } catch {
      // A file that can't be made leaves none of the others behind.
      for out in outputs {
        out.file = nil
        try? FileManager.default.removeItem(atPath: out.path)
      }
      throw error
    }
    return outputs
  }

  private func beginRecording(_ base: String, inputs asked: [[Int]], on recorder: AVAudioEngine) throws {
    let input = recorder.inputNode
    let format = input.outputFormat(forBus: 0)
    guard format.sampleRate > 0, format.channelCount > 0 else { throw NoMicrophoneException() }

    let outputs = try Self.openOutputs(base, inputs: asked, format: format, guitar: guitar.runs(on: recorder) ? guitar.channel : nil)

    recordLock.lock()
    recordOutputs = outputs
    recordRoute = Self.routeReport()
    writeFailed = false
    recordRate = format.sampleRate
    firstSampleHost = nil
    recordedFrames = 0
    levelPeak = 0
    lastLevelAt = 0
    recordLock.unlock()

    // The guitar's engine has its input open already, so it hands over what it hears.
    if guitar.runs(on: recorder) {
      recordingGuitar = true
      guitar.hear("recording") { [weak self] buffer, when in self?.received(buffer, at: when) }
      return
    }
    // The caller takes the files away again. `EngineStartException` gets one more try on a new engine.
    do {
      try input.tapMicrophone(bufferSize: 1024, format: format) { [weak self] buffer, when in
        self?.received(buffer, at: when)
      }
    } catch let refused as InputRefused {
      throw EngineStartException(refused.reason)
    }
  }

  /// How long to wait for the microphone's first sample before giving up on recording live.
  private static let liveWait = 0.5

  /// `recordLive`: the microphone recorded through an engine of its own, so the one playing isn't touched. That
  /// one was started without its input (playing would show the microphone as in use), and an engine's input
  /// can't be counted on to turn on while it runs. Both work on the host clock, so where the recording lands is
  /// worked out from the running playback just as from a fresh start (`endRecording`).
  /// Unconfirmed without a device: that starting the second engine leaves the first playing with no change of
  /// route or skip (the session has been for playing and recording all along). `ownConfigUntil` covers a
  /// configuration change that leaves it running; one that stops it ends the song, and is said like any other.
  private func recordLive(monitor: Bool, monitorTrack: String, inputs: [[Int]], keepPlayed: Bool, promise: Promise) {
    recordLock.lock()
    let recording = !recordOutputs.isEmpty
    recordLock.unlock()
    // A microphone picked since playback started has to be set up first, which can change the route.
    guard running, !recording, !tuning, rate == 1, guitar.on || appliedInput == inputChoice else {
      promise.reject(LiveRecordingException())
      return
    }
    endListening()
    reanchor()
    let recorder = guitar.engine ?? AVAudioEngine()
    let base = (Self.recordingFolder() as NSString).appendingPathComponent("take-\(UUID().uuidString)")
    do {
      ownConfigUntil = Self.now() + 1.5
      try beginRecording(base, inputs: inputs, on: recorder)
      if keepPlayed { played.start(on: engine.mainMixerNode) }
      // The guitar's is running already.
      if !recordingGuitar {
        liveRecorder = recorder
        if monitor { liveMonitor.start(from: recorder, to: chains[monitorTrack]?.input ?? engine.mainMixerNode, on: engine) }
        recorder.prepare()
        try recorder.start()
      }
    } catch {
      if let empty = endRecording() { Self.removeRecording(empty) }
      promise.reject(error)
      return
    }
    waitForMicrophone(recorder, until: Self.now() + Self.liveWait, promise)
  }

  /// `listen`. Unconfirmed without a device, as for `recordLive`: that the engine playing isn't disturbed by the second one starting.
  private func listen(id: String, inputs: [[Int]], keepPlayed: Bool) throws {
    endListening()
    recordLock.lock()
    let recording = !recordOutputs.isEmpty
    recordLock.unlock()
    guard running, !recording, !tuning, rate == 1, !speedOn, guitar.on || appliedInput == inputChoice else { throw LiveRecordingException() }
    reanchor()
    ownConfigUntil = Self.now() + 1.5
    // The timeline as it runs from here: listening ends before that changes.
    let (from, began) = (startAt, AVAudioTime.seconds(forHostTime: startHost))
    listening.onLevel = { [weak self] level in self?.sendEvent("onListening", ["id": id, "on": true, "level": level]) }
    try listening.start(id: id, inputs: inputs, guitar: guitar.on ? guitar : nil, under: keepPlayed ? engine.mainMixerNode : nil, route: Self.routeReport()) { from + AVAudioTime.seconds(forHostTime: $0) - began }
  }

  /// Stops listening if it is, and holds what was heard for `takeListened`.
  private func endListening() {
    guard listening.on else { return }
    let id = listening.id
    if let heard = listening.stop() { listened.append(heard) }
    sendEvent("onListening", ["id": id, "on": false, "level": 0])
  }

  private func waitForMicrophone(_ recorder: AVAudioEngine, until: Double, _ promise: Promise) {
    // Stopped in the meantime: `stop` has the recording.
    guard running, recordingGuitar || liveRecorder === recorder else {
      promise.reject(LiveRecordingException())
      return
    }
    recordLock.lock()
    let arrived = firstSampleHost != nil
    let path = recordOutputs.first?.path ?? ""
    let used = recordOutputs.compactMap { $0.named ? $0.channels : nil }
    recordLock.unlock()
    if arrived {
      promise.resolve(["path": path, "inputs": used] as [String: Any])
      return
    }
    if Self.now() >= until {
      if let empty = endRecording() { Self.removeRecording(empty) }
      promise.reject(LiveRecordingException())
      return
    }
    DispatchQueue.main.asyncAfter(deadline: .now() + 0.01) { [weak self] in
      guard let self = self else { return promise.reject(LiveRecordingException()) }
      self.waitForMicrophone(recorder, until: until, promise)
    }
  }

  /// The channels of `group` from `buffer` as a buffer of their own (one input, or a stereo pair), in
  /// `out.scratch`. The tap hands over float, non-interleaved buffers (`usableInputs` checked the format).
  static func picked(_ group: [Int], from buffer: AVAudioPCMBuffer, into out: RecordOutput) -> AVAudioPCMBuffer? {
    guard let source = buffer.floatChannelData else { return nil }
    if out.scratch == nil || out.scratch!.frameCapacity < buffer.frameLength {
      guard let format = AVAudioFormat(commonFormat: .pcmFormatFloat32, sampleRate: buffer.format.sampleRate, channels: AVAudioChannelCount(group.count), interleaved: false),
            let made = AVAudioPCMBuffer(pcmFormat: format, frameCapacity: max(buffer.frameCapacity, buffer.frameLength)) else { return nil }
      out.scratch = made
    }
    guard let scratch = out.scratch, let target = scratch.floatChannelData else { return nil }
    let frames = Int(buffer.frameLength)
    for (i, channel) in group.enumerated() where channel < Int(buffer.format.channelCount) {
      memcpy(target[i], source[channel], frames * MemoryLayout<Float>.size)
    }
    scratch.frameLength = buffer.frameLength
    return scratch
  }

  private func received(_ buffer: AVAudioPCMBuffer, at when: AVAudioTime) {
    recordLock.lock()
    guard !recordOutputs.isEmpty else {
      recordLock.unlock()
      return
    }
    if firstSampleHost == nil {
      firstSampleHost = when.isHostTimeValid ? when.hostTime : mach_absolute_time()
    }
    var failedNow = false
    var wrote = false
    var heard = buffer
    for out in recordOutputs {
      guard let file = out.file else { continue }
      // Every output gets the same frames from the same buffer, so the files are as long as each other and
      // start on the same sample: that is what lets JS line them up from one `firstSampleAt`.
      let part: AVAudioPCMBuffer
      if let group = out.channels {
        guard let picked = Self.picked(group, from: buffer, into: out) else { continue }
        part = picked
        if !out.named { heard = part }
      } else {
        part = buffer
      }
      do {
        try file.write(from: part)
        wrote = true
      } catch {
        // A full disk: nothing more can be written, so end the recording now, keeping what was, rather
        // than let the timer run on over a recording that has stopped growing.
        if !writeFailed {
          writeFailed = true
          failedNow = true
        }
      }
      out.peak = max(out.peak, Self.peak(of: part))
    }
    if wrote { recordedFrames += AVAudioFramePosition(buffer.frameLength) }
    // Every channel, for a stereo recording; only the guitar's, for one of the guitar.
    levelPeak = max(levelPeak, Self.peak(of: heard))
    let now = AVAudioTime.seconds(forHostTime: mach_absolute_time())
    var send: Float?
    var perInput: [Double]?
    if now - lastLevelAt >= 0.05 {
      send = levelPeak
      levelPeak = 0
      lastLevelAt = now
      if recordOutputs.count > 1 {
        perInput = recordOutputs.map { Double(min(1, $0.peak)) }
        for out in recordOutputs { out.peak = 0 }
      }
    }
    recordLock.unlock()
    if failedNow {
      DispatchQueue.main.async { [weak self] in self?.endByItself("storage") }
      return
    }
    if let level = send { sendEvent("onLevel", ["level": Double(min(1, level))]) }
    if let levels = perInput { sendEvent("onInputLevels", ["levels": levels]) }
  }

  /// Deletes the files of a recording that never got going, `recording` being what `endRecording` says of it.
  private static func removeRecording(_ recording: [String: Any]) {
    let inputs = (recording["inputs"] as? [[String: Any]] ?? []).compactMap { $0["path"] as? String }
    let played = (recording["played"] as? [String: Any])?["path"] as? String ?? ""
    for path in Set(inputs + [recording["path"] as? String ?? "", played]) where !path.isEmpty {
      try? FileManager.default.removeItem(atPath: path)
    }
  }

  private func endRecording() -> [String: Any]? {
    let under = played.stop()
    recordLock.lock()
    let recording = !recordOutputs.isEmpty
    recordLock.unlock()
    guard recording else {
      if let under = under { try? FileManager.default.removeItem(atPath: under.path) }
      return nil
    }
    let ofGuitar = recordingGuitar
    // Outside the lock: removing the tap waits for a tap call in progress, which may be waiting on it.
    if recordingGuitar {
      guitar.unhear("recording")
      recordingGuitar = false
    } else if let recorder = liveRecorder {
      recorder.inputNode.removeTap(onBus: 0)
      recorder.stop()
      liveMonitor.stop()
      liveRecorder = nil
    } else {
      engine.inputNode.removeTap(onBus: 0)
    }
    recordLock.lock()
    defer { recordLock.unlock() }
    let outputs = recordOutputs
    recordOutputs = []
    // Releasing the files closes them, writing their headers.
    for out in outputs { out.file = nil }
    // Lossless ALAC takes about half the room of the PCM it was recorded as. If it can't be made (no
    // room left, or the encoder refuses) the .caf is what JS imports, so nothing heard is lost. Each
    // file is converted on its own: one that fails stays a .caf and the others are still made.
    let kept = outputs.map { Self.convertToLossless($0.path) ?? $0.path }
    let duration = recordRate > 0 ? Double(recordedFrames) / recordRate : 0
    // Where in the song a host time was, as the timeline runs now.
    func at(_ host: UInt64) -> Double { startAt + rate * (AVAudioTime.seconds(forHostTime: host) - AVAudioTime.seconds(forHostTime: startHost)) }
    let first = firstSampleHost.map(at) ?? startAt
    var out = recordRoute ?? Self.routeReport()
    recordRoute = nil
    out["path"] = kept.first ?? ""
    out["duration"] = duration
    out["firstSampleAt"] = first
    if let under = under { out["played"] = ["path": under.path, "firstSampleAt": at(under.first)] as [String: Any] }
    if ofGuitar { out["guitar"] = true }
    // Only a recording of several inputs lists its files: one from the phone's own input is as before.
    if outputs.contains(where: { $0.named && $0.channels != nil }) {
      out["inputs"] = zip(outputs, kept).map { ["path": $1, "channels": $0.channels ?? []] as [String: Any] }
    }
    return out
  }

  /// Where a recording is written until JS moves it into its song: a folder of the app's own, since iOS may
  /// empty the temporary one while the app isn't running, and a recording cut off by a crash waits here for
  /// the next launch (src/core/recovery.ts). SongFilesModule's `folders` gives JS the same path, which
  /// tests/core/recovery.test.ts checks. The temporary folder when this one can't be made.
  static func recordingFolder() -> String {
    let fm = FileManager.default
    guard let support = fm.urls(for: .applicationSupportDirectory, in: .userDomainMask).first else { return NSTemporaryDirectory() }
    let folder = support.appendingPathComponent("Recording", isDirectory: true)
    do { try fm.createDirectory(at: folder, withIntermediateDirectories: true) } catch { return NSTemporaryDirectory() }
    return folder.path
  }

  /// Re-encodes the finished recording at `path` (a .caf) as lossless ALAC in an .m4a of the same name,
  /// and removes the .caf once the .m4a is checked to be as long. Returns the .m4a's path, or nil with
  /// the .caf untouched when anything went wrong. A crash part way leaves both files, and
  /// `leftRecordings` (src/core/recovery.ts) then starts again from the .caf.
  static func convertToLossless(_ path: String) -> String? {
    guard path.hasSuffix(".caf") else { return nil }
    let out = (path as NSString).deletingPathExtension + ".m4a"
    do {
      let input = try AVAudioFile(forReading: URL(fileURLWithPath: path))
      let format = input.processingFormat
      let lossless: [String: Any] = [
        AVFormatIDKey: kAudioFormatAppleLossless,
        AVSampleRateKey: format.sampleRate,
        AVNumberOfChannelsKey: format.channelCount,
        AVEncoderBitDepthHintKey: 24,
      ]
      guard let buffer = AVAudioPCMBuffer(pcmFormat: format, frameCapacity: 65536) else { return nil }
      var output: AVAudioFile? = try AVAudioFile(forWriting: URL(fileURLWithPath: out), settings: lossless, commonFormat: format.commonFormat, interleaved: format.isInterleaved)
      while input.framePosition < input.length {
        try input.read(into: buffer)
        if buffer.frameLength == 0 { break }
        try output?.write(from: buffer)
      }
      // Releasing the file closes it, finishing the .m4a.
      output = nil
      // A little slack for the encoder's own padding; a file far short of the original is thrown away.
      let written = try AVAudioFile(forReading: URL(fileURLWithPath: out))
      guard abs(written.length - input.length) <= 4096 else {
        try? FileManager.default.removeItem(atPath: out)
        return nil
      }
      try? FileManager.default.removeItem(atPath: path)
      return out
    } catch {
      try? FileManager.default.removeItem(atPath: out)
      return nil
    }
  }

  // MARK: - Cutting a file

  static func extract(path: String, from: Double, length: Double) throws -> String {
    let source = try AVAudioFile(forReading: URL(fileURLWithPath: path))
    let format = source.processingFormat
    let rate = format.sampleRate
    let first = max(0, min(source.length, AVAudioFramePosition(from * rate)))
    let last = max(first, min(source.length, AVAudioFramePosition((from + length) * rate)))
    let ext = (path as NSString).pathExtension.isEmpty ? "caf" : (path as NSString).pathExtension
    let out = (NSTemporaryDirectory() as NSString).appendingPathComponent("pass-\(UUID().uuidString).\(ext)")
    // Same settings as the source (lossless stays lossless), written from the same processing format.
    let target = try AVAudioFile(
      forWriting: URL(fileURLWithPath: out),
      settings: source.fileFormat.settings,
      commonFormat: format.commonFormat,
      interleaved: format.isInterleaved
    )
    let chunk: AVAudioFrameCount = 65536
    guard let buffer = AVAudioPCMBuffer(pcmFormat: format, frameCapacity: chunk) else { throw CutFailedException() }
    source.framePosition = first
    var left = last - first
    while left > 0 {
      try source.read(into: buffer, frameCount: AVAudioFrameCount(min(AVAudioFramePosition(chunk), left)))
      if buffer.frameLength == 0 { break }
      try target.write(from: buffer)
      left -= AVAudioFramePosition(buffer.frameLength)
    }
    return out
  }

  // MARK: - Samples for TypeScript

  // MARK: - Export

  /// Mixes the segments as playback would and hands each rendered buffer to `each`, in order, through
  /// `length` seconds. Uses an engine of its own, so playback isn't disturbed. Render time 0 is song time
  /// `from`, for filter sweeps and volume lines.
  /// `skip` seconds are rendered first and dropped, never passed to `each`; `length` seconds follow them.
  static func renderMix(clips: [ClipRecord], mix: [MixRecord], length: Double, segments: [SegmentRecord], master: MasterRecord, from: Double, skip: Double = 0, songReverb: SongReverbRecord, wholeMix: WholeMixRecord, each: (AVAudioPCMBuffer) throws -> Void) throws {
    let rate = exportRate
    guard length > 0, let format = AVAudioFormat(standardFormatWithSampleRate: rate, channels: 2) else { throw NothingToExportException() }
    let engine = AVAudioEngine()
    // Manual rendering has to be on before anything is connected, so the graph takes its format.
    try engine.enableManualRenderingMode(.offline, format: format, maximumFrameCount: 4096)

    // The whole mix goes through Apple's peak limiter, bypassed unless the plan turns it on. Its
    // parameters (AudioUnitParameters.h): 0 attack and 1 decay (seconds), 2 pre-gain (dB).
    let bus = AVAudioMixerNode()
    let limiter = Self.peakLimiter()
    engine.attach(bus)
    engine.attach(limiter)
    engine.connect(bus, to: limiter, format: format)
    engine.connect(limiter, to: engine.mainMixerNode, format: format)
    Self.setLimiter(limiter, master)
    let scale = Float(master.gain)

    // The same chain per track as playback, so a mix sounds like what was heard. Its plugins are opened
    // afresh (a node belongs to one engine), waited for, and told they're rendering offline; one that
    // can't be opened is left out, as in playback. Unconfirmed without a build: that every plugin
    // renders in AVAudioEngine's offline mode. Apple's say they do; a plugin from another maker may not.
    var mixers: [String: AVAudioMixerNode] = [:]
    var moving: [TrackChain] = []
    // The whole mix's EQ and Glue, ahead of the limiter, as in playback.
    let whole = WholeMixBus(engine: engine, format: format, destination: bus)
    // Plugins are told the song's time as it's rendered, a piece at a time.
    let clock = PluginClock()
    clock.set(beat: wholeMix.beat?.songBeat)
    clock.move(to: from)
    whole.apply(wholeMix)
    // Its plugins are opened afresh and waited for, as the tracks' are, and told they're rendering offline.
    whole.setPlugins(wholeMix.plugins, clock: clock, opening: nil, now: true)
    let room = SongReverbBus(engine: engine, format: format, destination: whole.input)
    room.apply(songReverb)
    for m in wiringOrder(mix) {
      // Into its group's chain, built first (`wiringOrder`), or the whole mix, as in playback.
      let chain = TrackChain(engine: engine, format: format, destination: mixers[m.into] ?? whole.input, songReverb: room)
      chain.apply(m)
      chain.setPlugins(m.plugins, clock: clock, opening: nil, now: true)
      chain.follow(at: from)
      mixers[m.trackId] = chain.input
      if chain.moving { moving.append(chain) }
    }
    // One player per clip, as in playback, and the same segments queued on them from time 0.
    var players: [AVAudioPlayerNode] = []
    var loaded: [(player: AVAudioPlayerNode, file: AVAudioFile)?] = []
    for c in clips {
      guard let mixer = mixers[c.trackId], c.length > 0 else {
        loaded.append(nil)
        continue
      }
      let file = try AVAudioFile(forReading: URL(fileURLWithPath: c.path))
      let player = AVAudioPlayerNode()
      engine.attach(player)
      connectClip(player, through: clipGainStage(c.gain, engine: engine), to: mixer, format: file.processingFormat, engine: engine)
      loaded.append((player, file))
      players.append(player)
    }
    let faded = FadedPieces()
    for segment in segments.sorted(by: { $0.clip == $1.clip ? $0.at < $1.at : $0.clip < $1.clip }) {
      guard segment.clip >= 0, segment.clip < loaded.count, let entry = loaded[segment.clip] else { continue }
      try scheduleSegment(segment.played, on: entry.player, from: entry.file, startAt: 0, faded: faded)
    }

    try engine.start()
    defer {
      for p in players { p.stop() }
      engine.stop()
    }
    for p in players { p.play() }
    guard let buffer = AVAudioPCMBuffer(pcmFormat: engine.manualRenderingFormat, frameCapacity: engine.manualRenderingMaximumFrameCount) else {
      throw NothingToExportException()
    }
    // The lead-in rendered and dropped, in pieces that end right where it does, so no piece holds both.
    let skipped = AVAudioFramePosition((max(0, skip) * rate).rounded())
    let total = skipped + AVAudioFramePosition(length * rate)
    // Offline rendering has no live input, so a render that produces nothing shouldn't repeat; stop
    // rather than spin if it does.
    var stalls = 0
    // A sweeping filter or a volume line is moved between pieces of the render, so the pieces are kept
    // to about 10 ms (as often as playback moves them) rather than the 85 ms a full buffer holds.
    let piece = moving.isEmpty ? AVAudioFramePosition(buffer.frameCapacity) : min(AVAudioFramePosition(buffer.frameCapacity), 480)
    while engine.manualRenderingSampleTime < total {
      let done = engine.manualRenderingSampleTime
      let leadIn = done < skipped
      let left = (leadIn ? skipped : total) - done
      let frames = AVAudioFrameCount(min(piece, left))
      let t = from + Double(done) / rate
      for chain in moving { chain.follow(at: t) }
      clock.move(to: t)
      switch try engine.renderOffline(frames, to: buffer) {
      case .success:
        if leadIn { continue }
        if scale != 1, let data = buffer.floatChannelData {
          for ch in 0..<Int(buffer.format.channelCount) {
            for i in 0..<Int(buffer.frameLength) { data[ch][i] *= scale }
          }
        }
        try each(buffer)
      case .insufficientDataFromInputNode, .cannotDoInCurrentContext:
        stalls += 1
        if stalls > 100 { throw NothingToExportException() }
      case .error:
        throw NothingToExportException()
      @unknown default:
        throw NothingToExportException()
      }
    }
  }

  /// modules/song-audio/index.ts `EXPORT_RATE`: change one, change the other.
  static let exportRate = 48000.0

  static func exportMix(clips: [ClipRecord], mix: [MixRecord], length: Double, name: String, segments: [SegmentRecord], master: MasterRecord, format: String, kWeights: [Double], truePeak: [Double], from: Double, skip: Double = 0, songReverb: SongReverbRecord, wholeMix: WholeMixRecord) throws -> [String: Any] {
    let (out, path) = try ExportFile.create(name: name, format: format, rate: exportRate)
    let meter = LoudnessMeter(kWeights: kWeights, truePeak: truePeak, rate: exportRate)
    try renderMix(clips: clips, mix: mix, length: length, segments: segments, master: master, from: from, skip: skip, songReverb: songReverb, wholeMix: wholeMix) { buffer in
      meter.add(buffer)
      try out.write(from: buffer)
    }
    var result = meter.report
    result["path"] = path
    return result
  }

  /// `{ airplay, name }`: whether the current output is an AirPlay speaker, and the name iOS gives it.
  static func airPlayReport() -> [String: Any] {
    guard let out = AVAudioSession.sharedInstance().currentRoute.outputs.first(where: { $0.portType == .airPlay }) else {
      return ["airplay": false, "name": ""]
    }
    return ["airplay": true, "name": out.portName]
  }

  static func routeReport() -> [String: Any] {
    let session = AVAudioSession.sharedInstance()
    // The same kinds as `outputKind`, AirPlay its own: it has its own delay (Settings, Recording delay).
    return [
      "output": Self.outputKind(),
      "inputLatency": session.inputLatency + session.ioBufferDuration,
      "outputLatency": session.outputLatency + session.ioBufferDuration,
    ]
  }
}

internal final class SwapFailedException: Exception {
  override var reason: String { "The song couldn't be changed while playing." }
}

internal final class LiveRecordingException: Exception {
  override var reason: String { "Recording couldn't start while playing." }
}

internal final class SeekFailedException: Exception {
  override var reason: String { "The playhead couldn't be moved while playing." }
}

internal final class NothingToExportException: Exception {
  override var reason: String { "The mix couldn't be made." }
}

internal final class CutFailedException: Exception {
  override var reason: String { "The recording couldn't be cut into passes." }
}

internal final class SamplesFailedException: Exception {
  override var reason: String { "The recording couldn't be read or written." }
}

internal final class StretchFailedException: GenericException<String> {
  override var reason: String { param }
}

internal final class JoinFailedException: GenericException<String> {
  override var reason: String { param }
}

/// JS knows it by the first sentence (src/core/engineRetry.ts).
internal final class EngineStartException: GenericException<String> {
  override var reason: String { "The audio didn't start. Close Tinpan and open it again, then try again. Details: \(param)." }
}

internal final class HitsNotHeardException: Exception {
  override var reason: String { "The audio didn't start. Close Tinpan and open it again." }
}

internal final class NoMicrophoneException: Exception {
  override var reason: String { "No microphone is available." }
}

/// One `openRead` session: a file read a piece at a time through one converter, so the pieces join as
/// one read would have given them, resampled or not.
final class SampleReader {
  let channels: Int
  let rate: Double
  /// About how many frames the whole read gives (the converter can give a few more or fewer), so the
  /// reading side can make room for them once rather than joining pieces at the end.
  let expected: Int
  private let source: AVAudioFile
  private let inFormat: AVAudioFormat
  private let converter: AVAudioConverter
  private let outBuffer: AVAudioPCMBuffer
  private var left: AVAudioFramePosition
  private var done = false
  private var readError: Error?
  private static let chunk: AVAudioFrameCount = 32768

  init(path: String, rate asked: Double, from: Double, length: Double, stereo: Bool) throws {
    let file = try AVAudioFile(forReading: URL(fileURLWithPath: path))
    let format = file.processingFormat
    let count = stereo && format.channelCount >= 2 ? 2 : 1
    let outRate = asked > 0 ? asked : format.sampleRate
    // Float, so nothing past full scale is clipped and a 24-bit recording keeps its quiet detail.
    guard outRate > 0,
          let outFormat = AVAudioFormat(commonFormat: .pcmFormatFloat32, sampleRate: outRate, channels: AVAudioChannelCount(count), interleaved: true),
          let made = AVAudioConverter(from: format, to: outFormat) else { throw SamplesFailedException() }
    // Mixes every channel into the ones asked for, rather than keeping only the first. Unconfirmed without a
    // build that a converter mixes stereo down to mono this way; a mono recording (the iPhone's own) doesn't
    // need it, and a stereo one read as two channels is copied as it is.
    made.downmix = format.channelCount > AVAudioChannelCount(count)
    let first = max(0, min(file.length, AVAudioFramePosition(from * format.sampleRate)))
    let end = length > 0 ? min(file.length, first + AVAudioFramePosition(length * format.sampleRate)) : file.length
    file.framePosition = first
    let outCapacity = AVAudioFrameCount(Double(SampleReader.chunk) * outRate / format.sampleRate) + 4096
    guard let buffer = AVAudioPCMBuffer(pcmFormat: outFormat, frameCapacity: outCapacity) else { throw SamplesFailedException() }
    channels = count
    rate = outRate
    expected = Int((Double(max(0, end - first)) * outRate / format.sampleRate).rounded(.up))
    source = file
    inFormat = format
    converter = made
    outBuffer = buffer
    left = max(0, end - first)
  }

  /// At least `want` frames (one converter pass past it at most), or what's left; empty once it's all read.
  func next(frames want: Int) throws -> Data {
    var data = Data()
    var produced = 0
    while !done && produced < want {
      var error: NSError?
      outBuffer.frameLength = 0
      let status = converter.convert(to: outBuffer, error: &error) { _, inputStatus in
        if self.left <= 0 {
          inputStatus.pointee = .endOfStream
          return nil
        }
        let frames = AVAudioFrameCount(min(AVAudioFramePosition(SampleReader.chunk), self.left))
        guard let input = AVAudioPCMBuffer(pcmFormat: self.inFormat, frameCapacity: frames) else {
          inputStatus.pointee = .endOfStream
          return nil
        }
        do {
          try self.source.read(into: input, frameCount: frames)
        } catch {
          self.readError = error
          inputStatus.pointee = .endOfStream
          return nil
        }
        if input.frameLength == 0 {
          self.left = 0
          inputStatus.pointee = .endOfStream
          return nil
        }
        self.left -= AVAudioFramePosition(input.frameLength)
        inputStatus.pointee = .haveData
        return input
      }
      if status == .error {
        if let error = error { throw error }
        throw SamplesFailedException()
      }
      // Interleaved, so the one buffer holds every channel's samples, frame by frame.
      if outBuffer.frameLength > 0, let channel = outBuffer.floatChannelData?[0] {
        data.append(UnsafeBufferPointer(start: channel, count: Int(outBuffer.frameLength) * channels))
        produced += Int(outBuffer.frameLength)
      }
      if status == .endOfStream || status == .inputRanDry { done = true }
    }
    if let readError = readError { throw readError }
    return data
  }
}

/// How `renderInstrument` makes the file (src/state/instrumentSound.ts): how long, at what rate, and where its level is rounded off.
struct InstrumentRecord: Record {
  @Field var seconds: Double = 0
  @Field var rate: Double = 44100
  @Field var knee: Double = 0.9
  @Field var top: Double = 0.98
  @Field var beat: BeatRecord?
}

/// One `openWrite` session: a new file written the way a recording is, a piece at a time.
final class SampleWriter {
  let path: String
  private var file: AVAudioFile?
  private let count: Int
  private let buffer: AVAudioPCMBuffer
  /// How many frames have been written so far.
  private(set) var frames = 0

  init(rate: Double, channels: Int) throws {
    let n = channels >= 2 ? 2 : 1
    guard rate > 0,
          let format = AVAudioFormat(commonFormat: .pcmFormatFloat32, sampleRate: rate, channels: AVAudioChannelCount(n), interleaved: false),
          let made = AVAudioPCMBuffer(pcmFormat: format, frameCapacity: 65536) else { throw SamplesFailedException() }
    let take = try TakeFile.create(prefix: "synth", rate: rate, channels: n)
    path = take.path
    file = take.file
    count = n
    buffer = made
  }

  /// Adds base64 32-bit float little-endian PCM, `count` channels interleaved; the file's buffer keeps each channel apart.
  func write(_ samples: String) throws {
    guard let file = file, let data = Data(base64Encoded: samples), let outs = buffer.floatChannelData else { throw SamplesFailedException() }
    let total = data.count / (4 * count)
    let chunk = Int(buffer.frameCapacity)
    try data.withUnsafeBytes { (raw: UnsafeRawBufferPointer) in
      var at = 0
      while at < total {
        let frames = min(chunk, total - at)
        for ch in 0..<count {
          let out = outs[ch]
          for i in 0..<frames {
            let bits = UInt32(littleEndian: raw.loadUnaligned(fromByteOffset: ((at + i) * count + ch) * 4, as: UInt32.self))
            out[i] = Float(bitPattern: bits)
          }
        }
        buffer.frameLength = AVAudioFrameCount(frames)
        try file.write(from: buffer)
        at += frames
        self.frames += frames
      }
    }
  }

  /// Lets the file go, which closes it and writes its header.
  func close() {
    file = nil
  }
}
