import AVFoundation

/// Chorus, Doubler, Tremolo and Phaser: an Audio Unit of the app's own, one per effect in a track's
/// chain (each a step `rewire` places like any effect), set to its kind when it's made. What a setting
/// means is src/core/modulation.ts (through `nativeEffects`), and `ModulationKernel.process` runs its
/// `modulate` sample for sample, which is where it's tested. Change one, change the other.
///
/// Chorus, Tremolo and Phaser move in time with the song: where each is in its cycle comes from the song
/// time, which `TrackChain.follow(at:)` hands over (`setTime`) as the timeline moves. The kernel keeps
/// its own clock between, so the cycle runs smoothly, and only sets it from the song time when playback
/// starts again or the timeline jumps (a loop going round, a seek).
///
/// Built like `WidthUnit`, and made with `OwnUnits.make` (`AVAudioUnit.instantiate`) for the same reason.
final class ModulationUnit: AUAudioUnit {
  static let componentDescription = AudioComponentDescription(
    componentType: kAudioUnitType_Effect,
    componentSubType: PluginHost.code("modu"),
    componentManufacturer: PluginHost.code("Tinp"),
    componentFlags: 0,
    componentFlagsMask: 0
  )

  static let registered: Void = {
    AUAudioUnit.registerSubclass(ModulationUnit.self, as: componentDescription, name: "Tinpan: Modulation", version: 1)
  }()

  /// The effects, by the number the `kind` parameter takes.
  enum Kind: Int {
    case chorus = 0, doubler, tremolo, phaser
  }

  /// A new effect of `kind`, off, to attach to an engine.
  static func make(_ kind: Kind) -> AVAudioUnit {
    _ = registered
    let node = OwnUnits.make(componentDescription)
    node.auAudioUnit.parameterTree?.parameter(withAddress: Param.kind.rawValue)?.value = AUValue(kind.rawValue)
    return node
  }

  /// Sets an effect made by `make`: on or off, its amount (0 to 1), seconds per cycle, and its option
  /// (the doubler's spread, the tremolo's choppy).
  static func set(_ node: AVAudioUnit, on: Bool, amount: Double, period: Double, option: Bool) {
    guard let tree = node.auAudioUnit.parameterTree else { return }
    setAmount(node, amount)
    tree.parameter(withAddress: Param.period.rawValue)?.value = AUValue(max(0, min(120, period)))
    tree.parameter(withAddress: Param.option.rawValue)?.value = option ? 1 : 0
    tree.parameter(withAddress: Param.on.rawValue)?.value = on ? 1 : 0
  }

  /// Sets only the amount, as a line over the song moves it (`TrackChain.effectLines(at:)`).
  static func setAmount(_ node: AVAudioUnit, _ amount: Double) {
    node.auAudioUnit.parameterTree?.parameter(withAddress: Param.amount.rawValue)?.value = AUValue(max(0, min(1, amount)))
  }

  /// Tells it where the timeline is, in song seconds (`TrackChain.follow(at:)`).
  static func setTime(_ node: AVAudioUnit, _ t: Double) {
    node.auAudioUnit.parameterTree?.parameter(withAddress: Param.time.rawValue)?.value = AUValue(t)
  }

  /// Parameter addresses, as `set` sets them.
  enum Param: AUParameterAddress, CaseIterable {
    case on = 0, kind, amount, period, option, time
  }

  private let kernel = ModulationKernel()
  private let pulled = PulledInput()
  private var inputBus: AUAudioUnitBus
  private var outputBus: AUAudioUnitBus
  private var inputs: AUAudioUnitBusArray!
  private var outputs: AUAudioUnitBusArray!
  private var tree: AUParameterTree!

  override init(componentDescription: AudioComponentDescription, options: AudioComponentInstantiationOptions = []) throws {
    let format = AVAudioFormat(standardFormatWithSampleRate: 48000, channels: 2)!
    inputBus = try AUAudioUnitBus(format: format)
    outputBus = try AUAudioUnitBus(format: format)
    try super.init(componentDescription: componentDescription, options: options)
    inputs = AUAudioUnitBusArray(audioUnit: self, busType: .input, busses: [inputBus])
    outputs = AUAudioUnitBusArray(audioUnit: self, busType: .output, busses: [outputBus])
    func param(_ p: Param, _ name: String, _ min: AUValue, _ max: AUValue, _ unit: AudioUnitParameterUnit) -> AUParameter {
      AUParameterTree.createParameter(withIdentifier: "\(p)", name: name, address: p.rawValue, min: min, max: max, unit: unit, unitName: nil, flags: [.flag_IsReadable, .flag_IsWritable], valueStrings: nil, dependentParameters: nil)
    }
    tree = AUParameterTree.createTree(withChildren: [
      param(.on, "On", 0, 1, .boolean),
      param(.kind, "Kind", 0, 3, .indexed),
      param(.amount, "Amount", 0, 1, .generic),
      param(.period, "Period", 0, 120, .seconds),
      param(.option, "Option", 0, 1, .boolean),
      param(.time, "Song time", -100_000, 100_000, .seconds),
    ])
    let kernel = self.kernel
    tree.implementorValueObserver = { parameter, value in
      guard let p = Param(rawValue: parameter.address) else { return }
      kernel.set(p, Double(value))
    }
    tree.implementorValueProvider = { parameter in
      guard let p = Param(rawValue: parameter.address) else { return 0 }
      return AUValue(kernel.value(p))
    }
    maximumFramesToRender = 4096
  }

  override var inputBusses: AUAudioUnitBusArray { inputs }
  override var outputBusses: AUAudioUnitBusArray { outputs }
  override var parameterTree: AUParameterTree? {
    get { tree }
    set {}
  }
  override var canProcessInPlace: Bool { true }

  override func allocateRenderResources() throws {
    try super.allocateRenderResources()
    let format = outputBus.format
    guard inputBus.format.channelCount == format.channelCount, inputBus.format.isStandard, format.isStandard else {
      throw NSError(domain: NSOSStatusErrorDomain, code: Int(kAudioUnitErr_FormatNotSupported))
    }
    pulled.allocate(format: inputBus.format, frames: maximumFramesToRender)
    kernel.prepare(rate: format.sampleRate)
  }

  override func deallocateRenderResources() {
    pulled.release()
    super.deallocateRenderResources()
  }

  override var internalRenderBlock: AUInternalRenderBlock {
    let kernel = self.kernel
    let pulled = self.pulled
    return { _, timestamp, frames, _, outputData, _, pullInput in
      guard let pull = pullInput, let input = pulled.prepare(frames: frames) else { return kAudioUnitErr_NoConnection }
      var flags = AudioUnitRenderActionFlags()
      let status = pull(&flags, timestamp, frames, 0, input)
      if status != noErr { return status }
      let from = UnsafeMutableAudioBufferListPointer(input)
      let to = UnsafeMutableAudioBufferListPointer(outputData)
      // In place when the host gives no buffers of its own.
      for i in 0..<min(from.count, to.count) where to[i].mData == nil {
        to[i].mData = from[i].mData
        to[i].mDataByteSize = from[i].mDataByteSize
      }
      kernel.process(from, to, frames: Int(frames), sampleTime: timestamp.pointee.mSampleTime)
      return noErr
    }
  }
}

/// src/core/modulation.ts `modulate`, sample by sample on the render thread, with the same constants.
/// The amount glides to a new value over about 10 ms, so a line moving it doesn't zipper; held still,
/// it's exactly `modulate`. The delay line is a ring per channel, newest at `at`.
final class ModulationKernel {
  /// src/core/modulation.ts `CHORUS_DELAY`, `CHORUS_DEPTH`, `DOUBLER_DELAYS`, `DOUBLER_DEPTH`,
  /// `DOUBLER_PERIODS`, `DOUBLER_LEVEL`, `PHASER_LOW`, `PHASER_HIGH`, `PHASER_FEEDBACK`, `PHASER_STAGES`
  /// and `MODULATION_LONGEST`.
  static let chorusDelay = 0.012
  static let chorusDepth = 0.004
  static let doublerDelays = (0.018, 0.027)
  static let doublerDepth = 0.0015
  static let doublerPeriods = (2.3, 3.1)
  static let doublerLevel = 0.8
  static let phaserLow = 300.0
  static let phaserHigh = 3000.0
  static let phaserFeedback = 0.4
  static let stages = 4
  static let longest = 0.03
  static let most = 8
  /// The most samples a delay line holds: `longest` at 192 kHz.
  static let room = Int((longest * 192_000).rounded(.up)) + 4
  /// How far the song time handed over may be from the kernel's own clock before the clock is set from
  /// it while playing on: more than the time between a buffer rendered and heard, less than a seek.
  static let jump = 0.5

  private var on = false
  private var kind = ModulationUnit.Kind.chorus
  private var amount = 0.0
  private var period = 0.0
  private var option = false
  private var rate = 48000.0
  private var glide = 0.0
  /// The amount as it glides.
  private var a = 0.0
  /// Song seconds at the next sample, and whether it's been set since playback last started.
  private var clock = 0.0
  private var synced = false
  /// The latest song time handed over, and how many times one has been (read on the render thread).
  private var requested = 0.0
  private var requests = 0
  private var seen = 0
  /// The sample time the next render should start at, to tell when playback started again.
  private var nextSample = -1.0
  private var size = 0
  private var at = 0
  private let lines = UnsafeMutablePointer<Double>.allocate(capacity: most * room)
  private let lastIn = UnsafeMutablePointer<Double>.allocate(capacity: most * stages)
  private let lastOut = UnsafeMutablePointer<Double>.allocate(capacity: most * stages)
  private let fed = UnsafeMutablePointer<Double>.allocate(capacity: most)
  /// Whether the state was cleared since the effect was last on, so off costs nothing.
  private var cleared = true

  init() {
    lines.initialize(repeating: 0, count: Self.most * Self.room)
    lastIn.initialize(repeating: 0, count: Self.most * Self.stages)
    lastOut.initialize(repeating: 0, count: Self.most * Self.stages)
    fed.initialize(repeating: 0, count: Self.most)
    prepare(rate: rate)
  }

  deinit {
    lines.deallocate()
    lastIn.deallocate()
    lastOut.deallocate()
    fed.deallocate()
  }

  private func clear() {
    lines.update(repeating: 0, count: Self.most * Self.room)
    lastIn.update(repeating: 0, count: Self.most * Self.stages)
    lastOut.update(repeating: 0, count: Self.most * Self.stages)
    fed.update(repeating: 0, count: Self.most)
    at = 0
  }

  func prepare(rate: Double) {
    self.rate = rate
    glide = exp(-1 / (0.01 * rate))
    size = min(Self.room, Int((Self.longest * rate).rounded(.up)) + 4)
    synced = false
    clear()
  }

  func set(_ p: ModulationUnit.Param, _ value: Double) {
    switch p {
    case .on: on = value >= 0.5
    case .kind: kind = ModulationUnit.Kind(rawValue: Int(value.rounded())) ?? .chorus
    case .amount: amount = max(0, min(1, value))
    case .period: period = max(0, value)
    case .option: option = value >= 0.5
    case .time:
      requested = value
      requests &+= 1
    }
  }

  func value(_ p: ModulationUnit.Param) -> Double {
    switch p {
    case .on: return on ? 1 : 0
    case .kind: return Double(kind.rawValue)
    case .amount: return amount
    case .period: return period
    case .option: return option ? 1 : 0
    case .time: return clock
    }
  }

  /// src/core/modulation.ts `cycleAt`.
  private static func cycle(_ t: Double, _ period: Double) -> Double {
    period > 0 ? 0.5 - 0.5 * cos(2 * Double.pi * t / period) : 0
  }

  /// A delay line's sample `delay` samples back (fractional, straight between neighbors) from `at`.
  private func readBack(_ line: UnsafeMutablePointer<Double>, _ delay: Double) -> Double {
    let whole = Int(delay)
    let part = delay - Double(whole)
    var i = at - whole
    if i < 0 { i += size }
    var j = i - 1
    if j < 0 { j += size }
    return line[i] + (line[j] - line[i]) * part
  }

  func process(_ input: UnsafeMutableAudioBufferListPointer, _ output: UnsafeMutableAudioBufferListPointer, frames: Int, sampleTime: Double) {
    let count = min(input.count, output.count, Self.most)
    func channel(_ list: UnsafeMutableAudioBufferListPointer, _ ch: Int) -> UnsafeMutablePointer<Float>? {
      list[ch].mData?.assumingMemoryBound(to: Float.self)
    }
    // Rendering didn't carry on from the last buffer: playback started again, so the clock is set from
    // the next song time handed over. Unconfirmed without a build: that the sample time an engine gives
    // an Audio Unit jumps when it's stopped and started. If the tremolo drifts off the beat after a
    // restart, this is why.
    if sampleTime != nextSample { synced = false }
    nextSample = sampleTime + Double(frames)
    if requests != seen {
      seen = requests
      if !synced || abs(requested - clock) > Self.jump {
        clock = requested
        synced = true
      }
    }
    guard on else {
      a = amount
      for ch in 0..<count {
        if let i = channel(input, ch), let o = channel(output, ch), i != o { o.update(from: i, count: frames) }
      }
      if !cleared {
        clear()
        cleared = true
      }
      clock += Double(frames) / rate
      return
    }
    cleared = false
    let stereo = count == 2
    let step = 1 / rate
    for n in 0..<frames {
      a = glide * a + (1 - glide) * amount
      let t = clock
      clock += step
      at += 1
      if at >= size { at = 0 }
      switch kind {
      case .tremolo:
        let c = Self.cycle(t, period)
        let shape = option ? max(0, min(1, (c - 0.5) * 6 + 0.5)) : c
        let g = Float(1 - 0.9 * a * shape)
        for ch in 0..<count {
          guard let i = channel(input, ch), let o = channel(output, ch) else { continue }
          o[n] = i[n] * g
        }
      case .chorus:
        for ch in 0..<count {
          guard let i = channel(input, ch), let o = channel(output, ch) else { continue }
          let x = Double(i[n])
          let line = lines + ch * Self.room
          line[at] = x
          // The right side a quarter of a cycle behind.
          let c = Self.cycle(t - (ch == 1 ? period / 4 : 0), period)
          let delay = (Self.chorusDelay + Self.chorusDepth * (2 * c - 1)) * rate
          o[n] = Float(x * (1 - 0.5 * a) + readBack(line, delay) * 0.5 * a)
        }
      case .doubler:
        guard let l = channel(input, 0) else { continue }
        let r = stereo ? channel(input, 1) : nil
        let middle = r.map { (Double(l[n]) + Double($0[n])) * 0.5 } ?? Double(l[n])
        lines[at] = middle
        let first = readBack(lines, (Self.doublerDelays.0 + Self.doublerDepth * (2 * Self.cycle(t, Self.doublerPeriods.0) - 1)) * rate)
        let second = option ? readBack(lines, (Self.doublerDelays.1 + Self.doublerDepth * (2 * Self.cycle(t, Self.doublerPeriods.1) - 1)) * rate) : first
        let level = 1 / (1 + 0.3 * a)
        for ch in 0..<count {
          guard let i = channel(input, ch), let o = channel(output, ch) else { continue }
          let copy = ch == 1 ? second : first
          o[n] = Float((Double(i[n]) + Self.doublerLevel * a * copy) * level)
        }
      case .phaser:
        let frequency = Self.phaserLow * pow(Self.phaserHigh / Self.phaserLow, Self.cycle(t, period))
        let tn = tan(Double.pi * frequency / rate)
        let k = (tn - 1) / (tn + 1)
        for ch in 0..<count {
          guard let i = channel(input, ch), let o = channel(output, ch) else { continue }
          let x = Double(i[n])
          var y = x + Self.phaserFeedback * fed[ch]
          let ins = lastIn + ch * Self.stages
          let outs = lastOut + ch * Self.stages
          for s in 0..<Self.stages {
            let v = k * y + ins[s] - k * outs[s]
            ins[s] = y
            outs[s] = v
            y = v
          }
          fed[ch] = y
          o[n] = Float(x * (1 - 0.5 * a) + y * 0.5 * a)
        }
      }
    }
  }
}
