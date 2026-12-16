import AVFoundation

/// Bitcrusher: fewer bits and a lower sample rate, for a grainy, old-sampler sound. An Audio Unit of the
/// app's own, in a track's chain (a step `rewire` places like any effect). What a setting means is
/// src/core/bitcrusher.ts (`nativeBitcrusher`, through `nativeEffects`), and `BitcrusherKernel.process`
/// runs its `crush` sample for sample, which is where it's tested. Change one, change the other.
///
/// Built like `SaturationUnit`, and made with `OwnUnits.make`. It adds no delay.
final class BitcrusherUnit: AUAudioUnit {
  static let componentDescription = AudioComponentDescription(
    componentType: kAudioUnitType_Effect,
    componentSubType: PluginHost.code("crsh"),
    componentManufacturer: PluginHost.code("Tinp"),
    componentFlags: 0,
    componentFlagsMask: 0
  )

  private static let registered: Void = {
    AUAudioUnit.registerSubclass(BitcrusherUnit.self, as: componentDescription, name: "Tinpan: Bitcrusher", version: 1)
  }()

  /// A new bitcrusher, off, to attach to an engine.
  static func make() -> AVAudioUnit {
    _ = registered
    return OwnUnits.make(componentDescription)
  }

  /// Sets a bitcrusher made by `make`: on or off, the bits kept, how many samples each reading is held for, and the mix from 0 to 1.
  static func set(_ node: AVAudioUnit, on: Bool, bits: Double, hold: Double, mix: Double) {
    let tree = node.auAudioUnit.parameterTree
    tree?.parameter(withAddress: Param.bits.rawValue)?.value = AUValue(max(1, min(24, bits)))
    tree?.parameter(withAddress: Param.hold.rawValue)?.value = AUValue(max(1, min(256, hold)))
    tree?.parameter(withAddress: Param.mix.rawValue)?.value = AUValue(max(0, min(1, mix)))
    tree?.parameter(withAddress: Param.on.rawValue)?.value = on ? 1 : 0
  }

  /// Parameter addresses, as `set` sets them.
  enum Param: AUParameterAddress, CaseIterable {
    case on = 0, bits, hold, mix
  }

  private let kernel = BitcrusherKernel()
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
      param(.bits, "Bits", 1, 24, .generic),
      param(.hold, "Hold", 1, 256, .generic),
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
    kernel.prepare()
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

/// src/core/bitcrusher.ts `crush`, sample by sample on the render thread: every `hold` samples a channel
/// reads its input, rounds it to the levels `bits` bits allow (half a step away from silence, as `roundAway`
/// does there) and holds it, and the result is blended in by `mix`. Each channel keeps its own held value
/// and count between renders, so a hold that spans two renders carries on.
final class BitcrusherKernel {
  static let most = 8

  private var on = false
  private var bits = 8.0
  private var hold = 1.0
  private var mix = 1.0
  /// Each channel's held value, and how many samples into its hold it is.
  private let held = UnsafeMutablePointer<Double>.allocate(capacity: most)
  private let count = UnsafeMutablePointer<Int>.allocate(capacity: most)
  /// Whether the state was cleared since the effect was last on, so off costs nothing.
  private var cleared = true

  init() {
    held.initialize(repeating: 0, count: Self.most)
    count.initialize(repeating: 0, count: Self.most)
  }

  deinit {
    held.deallocate()
    count.deallocate()
  }

  func prepare() {
    for ch in 0..<Self.most {
      held[ch] = 0
      count[ch] = 0
    }
  }

  func set(_ p: BitcrusherUnit.Param, _ value: Double) {
    switch p {
    case .on: on = value >= 0.5
    case .bits: bits = value
    case .hold: hold = value
    case .mix: mix = value
    }
  }

  func value(_ p: BitcrusherUnit.Param) -> Double {
    switch p {
    case .on: return on ? 1 : 0
    case .bits: return bits
    case .hold: return hold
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
        prepare()
        cleared = true
      }
      return
    }
    cleared = false
    // src/core/bitcrusher.ts `crushSample`: the levels each side of silence.
    let levels = pow(2, bits - 1)
    let every = max(1, Int(hold.rounded()))
    let wet = mix
    let dry = 1 - mix
    for ch in 0..<channels {
      guard let i = channel(input, ch), let o = channel(output, ch) else { continue }
      var h = held[ch]
      var n = count[ch]
      for s in 0..<frames {
        let x = Double(i[s])
        if n == 0 { h = (min(1, max(-1, x)) * levels).rounded() / levels }
        n += 1
        if n >= every { n = 0 }
        o[s] = Float(x * dry + h * wet)
      }
      held[ch] = h
      count[ch] = n
    }
  }
}
