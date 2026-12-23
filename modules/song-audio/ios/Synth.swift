import AVFoundation

/// The synth a Keys track is played on live (src/ui/song/PlayKeys.tsx): an instrument of the app's own that
/// takes MIDI notes and plays them into the track's chain, so a key sounds through the track's effects the
/// moment it goes down, while the song plays or not. What a note sounds like is src/core/liveSynth.ts:
/// `SynthKernel.render` runs `LiveSynth.render` step for step, which is where it's tested (and checked
/// there against the note track's own sound, `renderNotes`). Change one, change the other.
///
/// The voice is chosen by MIDI program change, 0 to 8 in the order of src/core/synth.ts `SYNTH_VOICES`
/// (bright, hollow, soft, warm, organ, electricPiano, piano, noiseUp, noiseDown), so everything the unit is told is a MIDI message.
final class SynthUnit: AUAudioUnit {
  static let componentDescription = AudioComponentDescription(
    componentType: kAudioUnitType_MusicDevice,
    componentSubType: PluginHost.code("synt"),
    componentManufacturer: PluginHost.code("Tinp"),
    componentFlags: 0,
    componentFlagsMask: 0
  )

  private static let registered: Void = {
    AUAudioUnit.registerSubclass(SynthUnit.self, as: componentDescription, name: "Tinpan: Synth", version: 1)
  }()

  /// A new synth, silent until a note comes, to attach to an engine.
  static func make() -> AVAudioUnitMIDIInstrument {
    _ = registered
    return AVAudioUnitMIDIInstrument(audioComponentDescription: componentDescription)
  }

  private let kernel = SynthKernel()
  private var outputBus: AUAudioUnitBus!
  private var inputs: AUAudioUnitBusArray!
  private var outputs: AUAudioUnitBusArray!

  override init(componentDescription: AudioComponentDescription, options: AudioComponentInstantiationOptions = []) throws {
    let format = AVAudioFormat(standardFormatWithSampleRate: 48000, channels: 2)!
    outputBus = try AUAudioUnitBus(format: format)
    try super.init(componentDescription: componentDescription, options: options)
    inputs = AUAudioUnitBusArray(audioUnit: self, busType: .input, busses: [])
    outputs = AUAudioUnitBusArray(audioUnit: self, busType: .output, busses: [outputBus])
    maximumFramesToRender = 4096
  }

  override var inputBusses: AUAudioUnitBusArray { inputs }
  override var outputBusses: AUAudioUnitBusArray { outputs }

  override func allocateRenderResources() throws {
    try super.allocateRenderResources()
    let format = outputBus.format
    guard format.isStandard else {
      throw NSError(domain: NSOSStatusErrorDomain, code: Int(kAudioUnitErr_FormatNotSupported))
    }
    kernel.prepare(rate: format.sampleRate, frames: Int(maximumFramesToRender), channels: Int(format.channelCount))
  }

  override func deallocateRenderResources() {
    kernel.freeBuffers()
    super.deallocateRenderResources()
  }

  override var internalRenderBlock: AUInternalRenderBlock {
    let kernel = self.kernel
    return { _, timestamp, frames, _, outputData, events, _ in
      kernel.render(at: timestamp.pointee.mSampleTime, frames: Int(frames), output: outputData, events: events)
      return noErr
    }
  }
}

/// `LiveSynth` (src/core/liveSynth.ts) in Swift, on the render thread: fixed storage, nothing allocated
/// while rendering.
final class SynthKernel {
  /// src/core/liveSynth.ts `MAX_VOICES`.
  static let maxVoices = 16
  /// src/core/liveSynth.ts `STEAL_RELEASE`: how long a note whose place another took falls away over.
  static let stealRelease = 0.005
  /// src/core/noteSound.ts `PER_NOTE`.
  static let perNote = 0.3
  /// src/core/noteSound.ts `SOFT_KNEE` and `SOFT_TOP`: where `softClip` starts rounding off, and the most it lets through.
  static let knee = 0.6
  static let top = 0.98
  /// src/core/synth.ts `WARM_PHASES` and `WARM_DETUNE`.
  static let warmPhases: [Double] = [0, 0.12, 0.31]
  static let warmDetune = 8.0
  /// src/core/synth.ts `ORGAN_HARMONICS`: how loud Organ's sine at 1, 2, 3 and 4 times the note's frequency is.
  static let organHarmonics: [Double] = [0.65, 0.52, 0.36, 0.23]

  /// src/core/synth.ts `VOICE`, in `SYNTH_VOICES` order: attack and release in seconds, low-pass in Hz (0 is none).
  static let shapes: [(attack: Double, release: Double, lowPass: Double)] = [
    (0.005, 0.08, 7000), // bright
    (0.005, 0.08, 5000), // hollow
    (0.015, 0.15, 0), // soft
    (0.25, 0.6, 2500), // warm
    (0.005, 0.04, 0), // organ
    (0.0015, 0.18, 0), // electricPiano
    (0.0015, 0.18, 0), // piano
    (0.02, 0.03, 0), // noiseUp
    (0.005, 0.3, 0), // noiseDown
  ]
  /// The first of the struck voices (Struck.swift), src/core/struck.ts `STRUCK_VOICES`, and after them the first of the
  /// noise sweeps (Sweep.swift), src/core/sweep.ts `SWEEP_VOICES`.
  static let firstStruck = 5
  static let firstSweep = 7

  struct Voice {
    var active = false
    var pitch = 0
    /// The synth voice it began on, which it keeps when another is picked while it sounds.
    var voice = 0
    var gain = 0.0
    var dt = 0.0
    var dtLow = 0.0
    var dtHigh = 0.0
    var p0 = 0.0
    var p1 = 0.0
    var p2 = 0.0
    var k = 0
    /// The level when let go, or -1 while held (`LiveSynth`'s null).
    var from = -1.0
    /// Let go while the pedal was down, so still held until it comes up.
    var sustained = false
    var r = 0
    var order = 0
    /// Another note took its place: it falls away over `stealRelease`, and no longer counts toward `maxVoices`.
    var stolen = false
  }

  /// Room for `maxVoices` notes playing and as many falling away after another took their place.
  private var voices = [Voice](repeating: Voice(), count: SynthKernel.maxVoices * 2)
  /// A struck note's state, for each of `voices`.
  private let struck = (0..<SynthKernel.maxVoices * 2).map { _ in Struck() }
  /// A noise sweep's state, for each of `voices`.
  private let sweeps = (0..<SynthKernel.maxVoices * 2).map { _ in Sweep() }
  /// The next samples of a struck note or a sweep.
  private var block: UnsafeMutablePointer<Double>?
  private var voice = 3
  private var rate = 48000.0
  private var attack = 1
  private var release = 1
  private var steal = 1
  private var lowPassA = 0.0
  private var y = 0.0
  private var started = 0
  private var pedalDown = false
  private var mono: UnsafeMutablePointer<Float>?
  private var frames = 0
  /// Where a channel the host left without memory is rendered.
  private var spare: [UnsafeMutablePointer<Float>] = []

  func prepare(rate: Double, frames: Int, channels: Int) {
    freeBuffers()
    self.rate = rate
    self.frames = frames
    mono = UnsafeMutablePointer<Float>.allocate(capacity: frames)
    block = UnsafeMutablePointer<Double>.allocate(capacity: frames)
    spare = (0..<max(1, channels)).map { _ in UnsafeMutablePointer<Float>.allocate(capacity: frames) }
    for i in voices.indices { voices[i].active = false }
    y = 0
    setVoice(voice)
  }

  func freeBuffers() {
    mono?.deallocate()
    mono = nil
    block?.deallocate()
    block = nil
    for p in spare { p.deallocate() }
    spare = []
  }

  private func setVoice(_ v: Int) {
    voice = min(8, max(0, v))
    let shape = Self.shapes[voice]
    attack = max(1, Int((shape.attack * rate).rounded()))
    release = max(1, Int((shape.release * rate).rounded()))
    steal = max(1, Int((Self.stealRelease * rate).rounded()))
    lowPassA = shape.lowPass > 0 ? 1 - exp(-2 * Double.pi * shape.lowPass / rate) : 0
  }

  private func level(_ v: Voice) -> Double {
    v.k < attack ? Double(v.k) / Double(attack) : 1
  }

  /// `LiveSynth.levelNow`: any note's level now, held or partway through falling away.
  private func levelNow(_ v: Voice) -> Double {
    if v.from < 0 { return level(v) }
    return v.from * (1 - Double(v.r) / Double(v.stolen ? steal : release))
  }

  /// The active voice `which` picks that started first.
  private func oldest(_ which: (Voice) -> Bool) -> Int? {
    var best: Int?
    for i in voices.indices where voices[i].active && which(voices[i]) {
      if best == nil || voices[i].order < voices[best!].order { best = i }
    }
    return best
  }

  /// `LiveSynth.letGo`: starts the release of every held voice `which` picks.
  private func letGo(_ which: (Voice) -> Bool) {
    for i in voices.indices where voices[i].active && voices[i].from < 0 && which(voices[i]) {
      voices[i].from = level(voices[i])
      voices[i].sustained = false
    }
  }

  private func noteOff(_ pitch: Int) {
    if pedalDown {
      for i in voices.indices where voices[i].active && voices[i].pitch == pitch && voices[i].from < 0 {
        voices[i].sustained = true
      }
    } else {
      letGo { $0.pitch == pitch }
    }
  }

  private func pedal(_ down: Bool) {
    pedalDown = down
    if !down { letGo { $0.sustained } }
  }

  private func allOff() {
    pedalDown = false
    letGo { _ in true }
  }

  private func noteOn(_ pitch: Int, _ velocity: Int) {
    // A key struck again starts afresh, pedal or not.
    letGo { $0.pitch == pitch }
    var playing = 0
    for v in voices where v.active && !v.stolen { playing += 1 }
    if playing >= Self.maxVoices {
      // The one let go longest ago, or else the oldest held only by the pedal, or else the oldest key down.
      // It falls away over `steal` rather than stopping dead.
      if let t = oldest({ !$0.stolen && $0.from >= 0 }) ?? oldest({ !$0.stolen && $0.sustained }) ?? oldest({ !$0.stolen }) {
        voices[t].from = levelNow(voices[t])
        voices[t].r = 0
        voices[t].sustained = false
        voices[t].stolen = true
      }
    }
    // With every slot taken (as many falling away as playing), the oldest falling away stops.
    guard let i = voices.firstIndex(where: { !$0.active }) ?? oldest({ $0.stolen }) else { return }
    // src/core/synth.ts `noteFrequency`, `warmSteps`; src/core/noteSound.ts `velocityGain`.
    let frequency = 440 * pow(2, (Double(pitch) - 69) / 12)
    let dt = frequency / rate
    let v = Double(min(127, max(1, velocity)))
    if voice >= Self.firstSweep {
      sweeps[i].start(up: voice == Self.firstSweep, pitch: pitch, length: Int((Sweep.live * rate).rounded()), rate: rate)
    } else if voice >= Self.firstStruck {
      struck[i].start(piano: voice > Self.firstStruck, f: frequency, velocity: v, rate: rate)
    }
    voices[i] = Voice(
      active: true, pitch: pitch, voice: voice, gain: Self.perNote * pow(v / 127, 0.75),
      dt: dt, dtLow: dt * pow(2, -Self.warmDetune / 1200), dtHigh: dt * pow(2, Self.warmDetune / 1200),
      p0: Self.warmPhases[0], p1: Self.warmPhases[1], p2: Self.warmPhases[2],
      k: 0, from: -1, sustained: false, r: 0, order: started, stolen: false
    )
    started += 1
  }

  private func midi(_ status: UInt8, _ d1: UInt8, _ d2: UInt8) {
    switch status & 0xF0 {
    case 0x90: if d2 > 0 { noteOn(Int(d1), Int(d2)) } else { noteOff(Int(d1)) }
    case 0x80: noteOff(Int(d1))
    case 0xC0: setVoice(Int(d1))
    case 0xB0:
      // The sustain pedal (down from 64), reset all controllers (the pedal up), all notes off, and all sound off.
      if d1 == 64 { pedal(d2 >= 64) } else if d1 == 121 { pedal(false) } else if d1 == 123 || d1 == 120 { allOff() }
    default: break
    }
  }

  /// src/core/synth.ts `blep`.
  @inline(__always) private static func blep(_ t: Double, _ dt: Double) -> Double {
    if t < dt {
      let x = t / dt
      return x + x - x * x - 1
    }
    if t > 1 - dt {
      let x = (t - 1) / dt
      return x * x + x + x + 1
    }
    return 0
  }

  /// src/core/synth.ts `voiceWave`.
  @inline(__always) private static func wave(_ voice: Int, _ p0: Double, _ p1: Double, _ p2: Double, _ dt: Double, _ dtLow: Double, _ dtHigh: Double) -> Double {
    switch voice {
    case 0: return 2 * p0 - 1 - blep(p0, dt)
    case 1:
      let half = p0 < 0.5 ? p0 + 0.5 : p0 - 0.5
      return (p0 < 0.5 ? 1 : -1) + blep(p0, dt) - blep(half, dt)
    case 2:
      let p = 2 * Double.pi * p0
      return sin(p) + 0.25 * sin(2 * p) + 0.1 * sin(3 * p)
    case 3:
      return (2 * p0 - 1 - blep(p0, dt) + 2 * p1 - 1 - blep(p1, dtLow) + 2 * p2 - 1 - blep(p2, dtHigh)) / 3
    default:
      let p = 2 * Double.pi * p0
      var x = 0.0
      for h in 1...organHarmonics.count {
        if Double(h) * dt >= 0.5 { break }
        x += organHarmonics[h - 1] * sin(Double(h) * p)
      }
      return x
    }
  }

  /// src/core/noteSound.ts `softClip`.
  @inline(__always) private static func softClip(_ x: Double) -> Double {
    let a = abs(x)
    if a <= knee { return x }
    let room = top - knee
    let y = knee + room * tanh((a - knee) / room)
    return x < 0 ? -y : y
  }

  /// `LiveSynth.render`: `count` samples into `out` from `offset`.
  private func renderSpan(_ out: UnsafeMutablePointer<Float>, _ offset: Int, _ count: Int) {
    for s in offset..<(offset + count) { out[s] = 0 }
    for i in voices.indices where voices[i].active {
      var v = voices[i]
      let fall = v.stolen ? steal : release
      let hit = v.voice >= Self.firstStruck ? block : nil
      if let hit = hit {
        if v.voice >= Self.firstSweep { sweeps[i].fill(hit, count) } else { struck[i].fill(hit, count) }
      }
      var done = false
      for s in offset..<(offset + count) {
        let env: Double
        if v.from < 0 {
          env = v.k < attack ? Double(v.k) / Double(attack) : 1
        } else {
          if v.r >= fall {
            done = true
            break
          }
          env = v.from * (1 - Double(v.r) / Double(fall))
          v.r += 1
        }
        let x = hit.map { $0[s - offset] } ?? Self.wave(v.voice, v.p0, v.p1, v.p2, v.dt, v.dtLow, v.dtHigh)
        out[s] += Float(x * env * v.gain)
        v.p0 += v.dt
        if v.p0 >= 1 { v.p0 -= 1 }
        if v.voice == 3 {
          v.p1 += v.dtLow
          if v.p1 >= 1 { v.p1 -= 1 }
          v.p2 += v.dtHigh
          if v.p2 >= 1 { v.p2 -= 1 }
        }
        v.k += 1
      }
      if done || (v.from >= 0 && v.r >= fall) { v.active = false }
      voices[i] = v
    }
    if lowPassA > 0 {
      var y = self.y
      for s in offset..<(offset + count) {
        y += (Double(out[s]) - y) * lowPassA
        out[s] = Float(y)
      }
      self.y = y
    }
    for s in offset..<(offset + count) { out[s] = Float(Self.softClip(Double(out[s]))) }
  }

  /// Renders `frames` samples to every channel of `output`, acting on each MIDI event at its sample.
  /// Unconfirmed without a device: an event sent with `AUEventSampleTimeImmediate` may arrive with that
  /// value rather than a sample time in this buffer; either way it's clamped to the buffer, so at worst
  /// it's acted on at the buffer's start.
  func render(at sampleTime: Double, frames: Int, output: UnsafeMutablePointer<AudioBufferList>, events: UnsafePointer<AURenderEvent>?) {
    let buffers = UnsafeMutableAudioBufferListPointer(output)
    guard let mono = mono, frames <= self.frames else {
      for b in buffers { if let d = b.mData { memset(d, 0, Int(b.mDataByteSize)) } }
      return
    }
    var at = 0
    var event = events
    while let e = event {
      let head = e.pointee.head
      if head.eventType == .MIDI {
        let m = e.pointee.MIDI
        let offset = Int64(m.eventSampleTime) - Int64(sampleTime)
        let when = Int(max(Int64(at), min(Int64(frames), offset)))
        if when > at {
          renderSpan(mono, at, when - at)
          at = when
        }
        midi(m.data.0, m.data.1, m.data.2)
      }
      event = UnsafePointer(head.next)
    }
    if at < frames { renderSpan(mono, at, frames - at) }
    for (i, b) in buffers.enumerated() {
      if b.mData == nil, i < spare.count {
        buffers[i].mData = UnsafeMutableRawPointer(spare[i])
        buffers[i].mDataByteSize = UInt32(frames * MemoryLayout<Float>.size)
      }
      guard let d = buffers[i].mData else { continue }
      memcpy(d, mono, frames * MemoryLayout<Float>.size)
    }
  }
}

/// The synth while a keyboard is open: attached to the engine and wired into the played track's chain
/// (or the main mixer while the track has none), and the way notes reach it from JavaScript's thread.
///
/// An instrument from another app (src/core/instruments.ts) can take the synth's place: the same keys, wired
/// in at the same spot. It's opened by the caller, who keeps it, so it's only taken off the engine here.
final class LiveKeys {
  private(set) var unit: AVAudioUnit?
  /// Whether `unit` is another app's instrument, and the format settled for what it gives out.
  private var foreign = false
  private var format: AVAudioFormat?
  /// What tells the instrument the song's tempo (PluginClock.swift).
  private var clock: PluginClock?
  private(set) var trackId: String?
  private var program: UInt8 = 3
  private let lock = NSLock()
  private var send: AUScheduleMIDIEventBlock?

  var armed: Bool { unit != nil }

  /// Attaches the synth, or `instrument` when there is one, if it isn't already, sets the synth's voice, and
  /// wires it into `destination`. False, leaving what was open as it was, when the instrument can't be wired in.
  @discardableResult
  func arm(trackId: String, voice: Int, instrument: AVAudioUnit?, clock: PluginClock, engine: AVAudioEngine, destination: AVAudioNode) -> Bool {
    let kept = instrument.map { $0 === self.unit } ?? (self.unit != nil && !foreign)
    if !kept {
      var settled: AVAudioFormat?
      if let instrument = instrument {
        settled = InstrumentRender.outputFormat(instrument, rate: Self.rate(of: engine))
        if settled == nil { return false }
        clock.follow(instrument, rate: Self.rate(of: engine))
      }
      if self.unit != nil { disarm(engine: engine) }
      let unit = instrument ?? SynthUnit.make()
      if unit.engine == nil { engine.attach(unit) }
      self.unit = unit
      foreign = instrument != nil
      format = settled
    }
    guard let unit = self.unit else { return false }
    self.clock = clock
    self.trackId = trackId
    program = UInt8(min(SynthKernel.shapes.count - 1, max(0, voice)))
    connect(engine: engine, to: destination)
    lock.lock()
    send = unit.auAudioUnit.scheduleMIDIEventBlock
    lock.unlock()
    // Its own presets are the instrument's: a program change would move it off the one picked.
    if foreign {
      if !kept { release() }
    } else {
      note(0xC0, program, 0)
    }
    return true
  }

  private static func rate(of engine: AVAudioEngine) -> Double {
    let rate = engine.mainMixerNode.outputFormat(forBus: 0).sampleRate
    return rate > 0 ? rate : 48000
  }

  /// The pedal up and every key let go. An instrument is kept from one keyboard to the next, so a key held as
  /// the last one closed would otherwise still be sounding on the next.
  private func release() {
    note(0xB0, 64, 0)
    note(0xB0, 123, 0)
  }

  /// Wires the synth into `destination` again (after `load` made new chains), leaving what's playing alone.
  func connect(engine: AVAudioEngine, to destination: AVAudioNode) {
    guard let unit = unit else { return }
    engine.disconnectNodeOutput(unit)
    // A mixer input takes its next free bus, leaving the clips' connections alone (as monitoring does).
    // The hardware's rate can have changed since the instrument's format was settled; one that won't take the
    // new rate keeps the old, which the mixer converts.
    if foreign, let was = format, was.sampleRate != Self.rate(of: engine), let settled = InstrumentRender.outputFormat(unit, rate: Self.rate(of: engine)) {
      format = settled
      clock?.follow(unit, rate: settled.sampleRate)
    }
    engine.connect(unit, to: destination, format: format)
  }

  /// Attaches the synth, if one is open and was taken off its engine, to the engine that replaced it.
  func move(to engine: AVAudioEngine) {
    if let unit = unit, unit.engine == nil { engine.attach(unit) }
  }

  /// Takes the synth off whatever it was wired to, before `load` takes the chains away.
  func unplug(engine: AVAudioEngine) {
    guard let unit = unit else { return }
    engine.disconnectNodeOutput(unit)
  }

  func disarm(engine: AVAudioEngine) {
    release()
    lock.lock()
    send = nil
    lock.unlock()
    if let unit = unit {
      engine.disconnectNodeOutput(unit)
      engine.detach(unit)
    }
    unit = nil
    foreign = false
    format = nil
    trackId = nil
  }

  /// One MIDI message to the synth, from any thread.
  func note(_ status: UInt8, _ d1: UInt8, _ d2: UInt8) {
    lock.lock()
    let send = self.send
    lock.unlock()
    guard let send = send else { return }
    var bytes: [UInt8] = [status, d1, d2]
    // A program change is two bytes; the rest are three.
    let length = status & 0xF0 == 0xC0 ? 2 : 3
    send(AUEventSampleTimeImmediate, 0, length, &bytes)
  }
}
