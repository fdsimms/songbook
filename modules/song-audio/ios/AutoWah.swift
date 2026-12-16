import AVFoundation

/// Auto-wah: a resonant band that moves with how hard the part is played. An Audio Unit of the app's
/// own, in a track's chain (a step `rewire` places like any effect). What a setting means is
/// src/core/autoWah.ts (`nativeAutoWah`, through `nativeEffects`), and `AutoWahKernel.process` runs its
/// `autoWah` sample for sample, which is where it's tested. Change one, change the other.
///
/// Built like `TransientShaperUnit`, and made with `OwnUnits.make`. It adds no delay.
final class AutoWahUnit: AUAudioUnit {
  static let componentDescription = AudioComponentDescription(
    componentType: kAudioUnitType_Effect,
    componentSubType: PluginHost.code("awah"),
    componentManufacturer: PluginHost.code("Tinp"),
    componentFlags: 0,
    componentFlagsMask: 0
  )

  private static let registered: Void = {
    AUAudioUnit.registerSubclass(AutoWahUnit.self, as: componentDescription, name: "Tinpan: Auto-wah", version: 1)
  }()

  /// A new auto-wah, off, to attach to an engine.
  static func make() -> AVAudioUnit {
    _ = registered
    return OwnUnits.make(componentDescription)
  }

  /// Sets an auto-wah made by `make`: on or off, how far the follower is turned up in dB, the band's Q,
  /// whether louder playing opens it (`up`) or closes it, and the mix from 0 to 1.
  static func set(_ node: AVAudioUnit, on: Bool, drive: Double, q: Double, up: Bool, mix: Double) {
    let tree = node.auAudioUnit.parameterTree
    tree?.parameter(withAddress: Param.drive.rawValue)?.value = AUValue(max(0, min(60, drive)))
    tree?.parameter(withAddress: Param.q.rawValue)?.value = AUValue(max(0.5, min(20, q)))
    tree?.parameter(withAddress: Param.up.rawValue)?.value = up ? 1 : 0
    tree?.parameter(withAddress: Param.mix.rawValue)?.value = AUValue(max(0, min(1, mix)))
    tree?.parameter(withAddress: Param.on.rawValue)?.value = on ? 1 : 0
  }

  /// Parameter addresses, as `set` sets them.
  enum Param: AUParameterAddress, CaseIterable {
    case on = 0, drive, q, up, mix
  }

  private let kernel = AutoWahKernel()
  /// The input pulled for each render, and why the last one failed (`PulledInput.failure`).
  let pulled = PulledInput()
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
      param(.drive, "Drive", 0, 60, .decibels),
      param(.q, "Q", 0.5, 20, .generic),
      param(.up, "Up", 0, 1, .boolean),
      param(.mix, "Mix", 0, 1, .generic),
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
      pulled.render(frames: frames, timestamp: timestamp, output: outputData, pullInput: pullInput) { from, to in
        kernel.process(from, to, frames: Int(frames))
      }
    }
  }
}

/// src/core/autoWah.ts `autoWah`, sample by sample on the render thread: the louder of the channels feeds
/// the follower, which sets the band's centre (`wahFrequency`), and each channel's trapezoidal
/// state-variable filter gives its band output times 1/Q, blended in by the mix.
final class AutoWahKernel {
  static let most = 8
  /// src/core/autoWah.ts `ATTACK_MS`, `RELEASE_MS`, `LOWEST` and `HIGHEST`.
  static let attackMs = 5.0
  static let releaseMs = 80.0
  static let lowest = 300.0
  static let highest = 3000.0

  private var on = false
  private var drive = 15.0
  private var q = 4.5
  private var up = true
  private var mix = 0.8
  private var rate = 48000.0
  private var rise = 0.0
  private var fall = 0.0
  private var env = 0.0
  /// Each channel's two filter states.
  private let ic1 = UnsafeMutablePointer<Double>.allocate(capacity: most)
  private let ic2 = UnsafeMutablePointer<Double>.allocate(capacity: most)
  /// Whether the state was cleared since the effect was last on, so off costs nothing.
  private var cleared = true

  init() {
    ic1.initialize(repeating: 0, count: Self.most)
    ic2.initialize(repeating: 0, count: Self.most)
    prepare(rate: rate)
  }

  deinit {
    ic1.deallocate()
    ic2.deallocate()
  }

  private func clear() {
    env = 0
    for ch in 0..<Self.most {
      ic1[ch] = 0
      ic2[ch] = 0
    }
  }

  func prepare(rate: Double) {
    self.rate = rate
    rise = exp(-1 / (Self.attackMs * 0.001 * rate))
    fall = exp(-1 / (Self.releaseMs * 0.001 * rate))
    clear()
  }

  func set(_ p: AutoWahUnit.Param, _ value: Double) {
    switch p {
    case .on: on = value >= 0.5
    case .drive: drive = value
    case .q: q = value
    case .up: up = value >= 0.5
    case .mix: mix = value
    }
  }

  func value(_ p: AutoWahUnit.Param) -> Double {
    switch p {
    case .on: return on ? 1 : 0
    case .drive: return drive
    case .q: return q
    case .up: return up ? 1 : 0
    case .mix: return mix
    }
  }

  func process(_ input: UnsafeMutableAudioBufferListPointer, _ output: UnsafeMutableAudioBufferListPointer, frames: Int) {
    let channels = min(input.count, output.count, Self.most)
    func channel(_ list: UnsafeMutableAudioBufferListPointer, _ ch: Int) -> UnsafeMutablePointer<Float>? {
      list[ch].mData?.assumingMemoryBound(to: Float.self)
    }
    guard on else {
      for ch in 0..<channels {
        if let i = channel(input, ch), let o = channel(output, ch), i != o { o.update(from: i, count: frames) }
      }
      if !cleared {
        clear()
        cleared = true
      }
      return
    }
    cleared = false
    let k = 1 / max(0.5, q)
    let gain = pow(10, drive / 20)
    let span = Self.highest / Self.lowest
    let wet = mix
    let dry = 1 - mix
    var e = env
    for n in 0..<frames {
      var level = 0.0
      for ch in 0..<channels {
        if let i = channel(input, ch) { level = max(level, abs(Double(i[n]))) }
      }
      let coef = level > e ? rise : fall
      e = coef * e + (1 - coef) * level
      // src/core/autoWah.ts `wahFrequency`.
      let p = min(1, max(0, e) * gain)
      let centre = Self.lowest * pow(span, up ? p : 1 - p)
      let g = tan(Double.pi * centre / rate)
      let a1 = 1 / (1 + g * (g + k))
      let a2 = g * a1
      let a3 = g * a2
      for ch in 0..<channels {
        guard let i = channel(input, ch), let o = channel(output, ch) else { continue }
        let x = Double(i[n])
        let v3 = x - ic2[ch]
        let v1 = a1 * ic1[ch] + a2 * v3
        let v2 = ic2[ch] + a2 * ic1[ch] + a3 * v3
        ic1[ch] = 2 * v1 - ic1[ch]
        ic2[ch] = 2 * v2 - ic2[ch]
        o[n] = Float(x * dry + k * v1 * wet)
      }
    }
    env = e
  }
}
