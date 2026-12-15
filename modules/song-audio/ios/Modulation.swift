import AVFoundation

/// Chorus, a doubler, tremolo and a phaser: one Audio Unit of the app's own (Apple has none of them), made
/// four times for a track, each told which `Kind` it is. Each is a step in a track's chain (`rewire` places
/// it like any effect). What a setting means is src/core/modulation.ts (`nativeModulation`, through
/// `nativeEffects`), and `ModulationKernel.process` runs its `modulate` sample for sample, which is where it's
/// tested. Change one, change the other.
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

  /// Which effect a unit is, as src/core/modulation.ts `ModulationKind` lists them.
  enum Kind: Int {
    case chorus = 0, doubler, tremolo, phaser
  }

  /// A new unit, off, to attach to an engine.
  static func make() -> AVAudioUnit {
    _ = registered
    return OwnUnits.make(componentDescription)
  }

  /// Sets a unit made by `make`: which effect it is, on or off, its amount (0 to 1) and its sweeps per second.
  static func set(_ node: AVAudioUnit, kind: Kind, on: Bool, amount: Double, rate: Double) {
    guard let tree = node.auAudioUnit.parameterTree else { return }
    tree.parameter(withAddress: Param.kind.rawValue)?.value = AUValue(kind.rawValue)
    tree.parameter(withAddress: Param.rate.rawValue)?.value = AUValue(max(0.01, min(20, rate)))
    setAmount(node, amount)
    tree.parameter(withAddress: Param.on.rawValue)?.value = on ? 1 : 0
  }

  /// Sets only the amount, as a line over the song moves it (`TrackChain.effectLines(at:)`).
  static func setAmount(_ node: AVAudioUnit, _ amount: Double) {
    node.auAudioUnit.parameterTree?.parameter(withAddress: Param.amount.rawValue)?.value = AUValue(max(0, min(1, amount)))
  }

  /// Parameter addresses, as `set` sets them.
  enum Param: AUParameterAddress, CaseIterable {
    case on = 0, kind, amount, rate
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
      param(.rate, "Rate", 0.01, 20, .hertz),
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
      kernel.process(from, to, frames: Int(frames))
      return noErr
    }
  }
}

/// src/core/modulation.ts `modulate`, sample by sample on the render thread, step for step: its constants
/// are repeated here (`chorusCenter` and the rest), and the amount glides to a new value over about 10 ms so
/// a line moving it doesn't click; held still, it's exactly `modulate`. The sweep's phase is shared by every
/// channel (as `modulate` runs the same increments on each), and each channel keeps its own ring of the
/// latest samples and its own all-pass state. Unconfirmed without a device: how each sounds, and that this
/// matches `modulate` to the sample (no test can run it).
final class ModulationKernel {
  /// src/core/modulation.ts `CHORUS_CENTER`, `CHORUS_SWING_LEAST`, `CHORUS_SWING_MOST`, `CHORUS_MIX`.
  static let chorusCenter = 0.012
  static let chorusSwingLeast = 0.001
  static let chorusSwingMost = 0.004
  static let chorusMix = 0.5
  /// `DOUBLER_DELAYS`, `DOUBLER_SWING`, `DOUBLER_RATES`, `DOUBLER_OFFSET`.
  static let doublerDelays = (0.022, 0.034)
  static let doublerSwing = 0.0015
  static let doublerRates = (0.31, 0.23)
  static let doublerOffset = 0.37
  /// `PHASER_LOW`, `PHASER_HIGH`, `PHASER_STAGES`, `PHASER_FEEDBACK`.
  static let phaserLow = 250.0
  static let phaserHigh = 3500.0
  static let stages = 4
  static let phaserFeedback = 0.6
  /// `LONGEST_DELAY`.
  static let longestDelay = 0.04
  static let most = 8

  private var on = false
  private var kind = ModulationUnit.Kind.chorus
  private var target = 0.0
  private var amount = 0.0
  private var hz = 1.0
  private var rate = 48000.0
  private var glide = 0.0
  private var size = 0
  private var write = 0
  private var phase = 0.0
  private var phaseA = 0.0
  private var phaseB = ModulationKernel.doublerOffset
  /// Each channel's latest samples (`size` of them), its all-pass stages' last input and output, and its feedback.
  private var ring: UnsafeMutablePointer<Double>
  private var xs = UnsafeMutablePointer<Double>.allocate(capacity: most * stages)
  private var ys = UnsafeMutablePointer<Double>.allocate(capacity: most * stages)
  private var fed = UnsafeMutablePointer<Double>.allocate(capacity: most)
  /// Whether the state was cleared since the effect was last on, so off costs nothing.
  private var cleared = true

  init() {
    ring = UnsafeMutablePointer<Double>.allocate(capacity: 1)
    prepare(rate: rate)
  }

  deinit {
    ring.deallocate()
    xs.deallocate()
    ys.deallocate()
    fed.deallocate()
  }

  /// Sizes the rings for `rate` and clears everything: as when the format changes.
  func prepare(rate: Double) {
    self.rate = rate
    glide = exp(-1 / (0.01 * rate))
    ring.deallocate()
    size = Int(ceil(Self.longestDelay * rate)) + 4
    ring = UnsafeMutablePointer<Double>.allocate(capacity: Self.most * size)
    clear()
  }

  private func clear() {
    ring.initialize(repeating: 0, count: Self.most * size)
    xs.initialize(repeating: 0, count: Self.most * Self.stages)
    ys.initialize(repeating: 0, count: Self.most * Self.stages)
    fed.initialize(repeating: 0, count: Self.most)
    write = 0
    phase = 0
    phaseA = 0
    phaseB = Self.doublerOffset
  }

  func set(_ p: ModulationUnit.Param, _ value: Double) {
    switch p {
    case .on: on = value >= 0.5
    case .kind: kind = ModulationUnit.Kind(rawValue: Int(value.rounded())) ?? .chorus
    case .amount: target = max(0, min(1, value))
    case .rate: hz = max(0.01, min(20, value))
    }
  }

  func value(_ p: ModulationUnit.Param) -> Double {
    switch p {
    case .on: return on ? 1 : 0
    case .kind: return Double(kind.rawValue)
    case .amount: return target
    case .rate: return hz
    }
  }

  /// The ring's sample `delay` seconds before the one just written (`write`), the two nearest blended.
  @inline(__always)
  private func tap(_ ring: UnsafeMutablePointer<Double>, _ delay: Double) -> Double {
    let at = Double(write) - delay * rate
    let whole = floor(at)
    let frac = at - whole
    var i0 = Int(whole) % size
    if i0 < 0 { i0 += size }
    let i1 = (i0 + 1) % size
    return ring[i0] + (ring[i1] - ring[i0]) * frac
  }

  func process(_ input: UnsafeMutableAudioBufferListPointer, _ output: UnsafeMutableAudioBufferListPointer, frames: Int) {
    let count = min(input.count, output.count, Self.most)
    func channel(_ list: UnsafeMutableAudioBufferListPointer, _ ch: Int) -> UnsafeMutablePointer<Float>? {
      list[ch].mData?.assumingMemoryBound(to: Float.self)
    }
    guard on else {
      amount = target
      for ch in 0..<count {
        if let i = channel(input, ch), let o = channel(output, ch), i != o { o.update(from: i, count: frames) }
      }
      if !cleared {
        clear()
        cleared = true
      }
      return
    }
    cleared = false
    var a = amount
    for n in 0..<frames {
      a = glide * a + (1 - glide) * target
      // The phaser's coefficient for where the sweep is, the same for every channel.
      var c = 0.0
      if kind == .phaser {
        let position = 0.5 - 0.5 * cos(2 * Double.pi * phase)
        let f = Self.phaserLow * pow(Self.phaserHigh / Self.phaserLow, position)
        let t = tan(Double.pi * f / rate)
        c = (t - 1) / (t + 1)
      }
      for ch in 0..<count {
        guard let i = channel(input, ch), let o = channel(output, ch) else { continue }
        let x = Double(i[n])
        let own = ring + ch * size
        own[write] = x
        var y = x
        switch kind {
        case .chorus:
          let swing = Self.chorusSwingLeast + Self.chorusSwingMost * a
          let delay = Self.chorusCenter + swing * sin(2 * Double.pi * (phase + Double(ch) / 4))
          let mix = Self.chorusMix * a
          y = x * (1 - mix) + tap(own, delay) * mix
        case .doubler:
          let (d0, d1) = ch % 2 == 0 ? Self.doublerDelays : (Self.doublerDelays.1, Self.doublerDelays.0)
          let first = tap(own, d0 + Self.doublerSwing * sin(2 * Double.pi * phaseA))
          let second = tap(own, d1 + Self.doublerSwing * sin(2 * Double.pi * phaseB))
          y = (x + (a / 2) * (first + second)) / (1 + a / 2)
        case .tremolo:
          y = x * (1 - a * (0.5 - 0.5 * cos(2 * Double.pi * phase)))
        case .phaser:
          let px = xs + ch * Self.stages
          let py = ys + ch * Self.stages
          var v = x + Self.phaserFeedback * a * fed[ch]
          for s in 0..<Self.stages {
            let stage = c * v + px[s] - c * py[s]
            px[s] = v
            py[s] = stage
            v = stage
          }
          fed[ch] = v
          y = x * (1 - a / 2) + v * (a / 2)
        }
        o[n] = Float(y)
      }
      write += 1
      if write == size { write = 0 }
      phase = (phase + hz / rate).truncatingRemainder(dividingBy: 1)
      phaseA = (phaseA + Self.doublerRates.0 / rate).truncatingRemainder(dividingBy: 1)
      phaseB = (phaseB + Self.doublerRates.1 / rate).truncatingRemainder(dividingBy: 1)
    }
    amount = a
  }
}
