import AVFoundation

/// Transient shaper: turns the start of each note and its tail up or down, without a threshold. An Audio
/// Unit of the app's own, in a track's chain (a step `rewire` places like any effect). What a setting
/// means is src/core/transientShaper.ts (`nativeTransientShaper`, through `nativeEffects`), and
/// `TransientShaperKernel.process` runs its `shapeTransients` sample for sample, which is where it's
/// tested. Change one, change the other.
///
/// Built like `BitcrusherUnit`, and made with `OwnUnits.make`. It looks at nothing ahead of the sound, so it adds no delay.
final class TransientShaperUnit: AUAudioUnit {
  static let componentDescription = AudioComponentDescription(
    componentType: kAudioUnitType_Effect,
    componentSubType: PluginHost.code("trns"),
    componentManufacturer: PluginHost.code("Tinp"),
    componentFlags: 0,
    componentFlagsMask: 0
  )

  private static let registered: Void = {
    AUAudioUnit.registerSubclass(TransientShaperUnit.self, as: componentDescription, name: "Tinpan: Transient shaper", version: 1)
  }()

  /// A new transient shaper, off, to attach to an engine.
  static func make() -> AVAudioUnit {
    _ = registered
    return OwnUnits.make(componentDescription)
  }

  /// Sets a transient shaper made by `make`: on or off, and its attack and sustain from -1 to 1.
  static func set(_ node: AVAudioUnit, on: Bool, attack: Double, sustain: Double) {
    let tree = node.auAudioUnit.parameterTree
    tree?.parameter(withAddress: Param.attack.rawValue)?.value = AUValue(max(-1, min(1, attack)))
    tree?.parameter(withAddress: Param.sustain.rawValue)?.value = AUValue(max(-1, min(1, sustain)))
    tree?.parameter(withAddress: Param.on.rawValue)?.value = on ? 1 : 0
  }

  /// Parameter addresses, as `set` sets them.
  enum Param: AUParameterAddress, CaseIterable {
    case on = 0, attack, sustain
  }

  private let kernel = TransientShaperKernel()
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
      param(.attack, "Attack", -1, 1, .generic),
      param(.sustain, "Sustain", -1, 1, .generic),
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

/// src/core/transientShaper.ts `shapeTransients`, sample by sample on the render thread: the louder of
/// the channels feeds a fast and a slow follower, their gap in dB (`diffDb`) gives a gain for Attack and
/// Sustain (`shapeGainDb`), and every channel is multiplied by it.
final class TransientShaperKernel {
  static let most = 8
  /// src/core/transientShaper.ts: `FAST_ATTACK_MS`, `FAST_RELEASE_MS`, `SLOW_ATTACK_MS`, `SLOW_RELEASE_MS`, `DIFF_RANGE`, `MAX_GAIN_DB` and `FLOOR`.
  static let fastAttackMs = 1.0
  static let fastReleaseMs = 20.0
  static let slowAttackMs = 25.0
  static let slowReleaseMs = 100.0
  static let diffRange = 12.0
  static let maxGainDb = 12.0
  static let floor = 1e-5

  private var on = false
  private var attack = 0.0
  private var sustain = 0.0
  private var fastUp = 0.0
  private var fastDown = 0.0
  private var slowUp = 0.0
  private var slowDown = 0.0
  private var fast = 0.0
  private var slow = 0.0
  /// Whether the followers were cleared since the effect was last on, so off costs nothing.
  private var cleared = true

  init() {
    prepare(rate: 48000)
  }

  func prepare(rate: Double) {
    fastUp = exp(-1 / (Self.fastAttackMs * 0.001 * rate))
    fastDown = exp(-1 / (Self.fastReleaseMs * 0.001 * rate))
    slowUp = exp(-1 / (Self.slowAttackMs * 0.001 * rate))
    slowDown = exp(-1 / (Self.slowReleaseMs * 0.001 * rate))
    fast = 0
    slow = 0
  }

  func set(_ p: TransientShaperUnit.Param, _ value: Double) {
    switch p {
    case .on: on = value >= 0.5
    case .attack: attack = value
    case .sustain: sustain = value
    }
  }

  func value(_ p: TransientShaperUnit.Param) -> Double {
    switch p {
    case .on: return on ? 1 : 0
    case .attack: return attack
    case .sustain: return sustain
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
        fast = 0
        slow = 0
        cleared = true
      }
      return
    }
    cleared = false
    var f = fast
    var s = slow
    for n in 0..<frames {
      var level = 0.0
      for ch in 0..<channels {
        if let i = channel(input, ch) { level = max(level, abs(Double(i[n]))) }
      }
      let fk = level > f ? fastUp : fastDown
      f = fk * f + (1 - fk) * level
      let sk = level > s ? slowUp : slowDown
      s = sk * s + (1 - sk) * level
      let diff = 20 * log10(max(f, Self.floor)) - 20 * log10(max(s, Self.floor))
      // src/core/transientShaper.ts `shapeGainDb`.
      let up = min(max(diff, 0), Self.diffRange) / Self.diffRange
      let down = min(max(-diff, 0), Self.diffRange) / Self.diffRange
      let gain = pow(10, (attack * up + sustain * down) * Self.maxGainDb / 20)
      for ch in 0..<channels {
        if let i = channel(input, ch), let o = channel(output, ch) { o[n] = Float(Double(i[n]) * gain) }
      }
    }
    fast = f
    slow = s
  }
}
