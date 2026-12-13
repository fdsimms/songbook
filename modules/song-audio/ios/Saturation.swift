import AVFoundation

/// Saturation: an Audio Unit of the app's own, since Apple's distortion presets are all harsh. It's in a
/// track's chain (a step `rewire` places like any effect) and on the whole mix, after its EQ. What a
/// setting means is src/core/saturation.ts (`nativeSaturation`, through `nativeEffects` and
/// `nativeWholeMix`), and `SaturationKernel.process` runs its `saturate` sample for sample, which is
/// where it's tested. Change one, change the other.
///
/// Built like `WidthUnit` and unconfirmed the same way without a build: that a subclass registered with
/// `registerSubclass` can be made at once with `AVAudioUnitEffect(audioComponentDescription:)`.
final class SaturationUnit: AUAudioUnit {
  static let componentDescription = AudioComponentDescription(
    componentType: kAudioUnitType_Effect,
    componentSubType: PluginHost.code("satu"),
    componentManufacturer: PluginHost.code("Tinp"),
    componentFlags: 0,
    componentFlagsMask: 0
  )

  private static let registered: Void = {
    AUAudioUnit.registerSubclass(SaturationUnit.self, as: componentDescription, name: "Tinpan: Saturation", version: 1)
  }()

  /// A new saturation, off, to attach to an engine.
  static func make() -> AVAudioUnitEffect {
    _ = registered
    return AVAudioUnitEffect(audioComponentDescription: componentDescription)
  }

  /// Sets a saturation made by `make`: on or off, and its drive in dB.
  static func set(_ node: AVAudioUnitEffect, on: Bool, drive: Double) {
    setDrive(node, drive)
    node.auAudioUnit.parameterTree?.parameter(withAddress: Param.on.rawValue)?.value = on ? 1 : 0
  }

  /// Sets only the drive, as a line over the song moves it (`TrackChain.effectLines(at:)`).
  static func setDrive(_ node: AVAudioUnitEffect, _ drive: Double) {
    node.auAudioUnit.parameterTree?.parameter(withAddress: Param.drive.rawValue)?.value = AUValue(max(-24, min(24, drive)))
  }

  /// Parameter addresses, as `set` sets them.
  enum Param: AUParameterAddress, CaseIterable {
    case on = 0, drive
  }

  private let kernel = SaturationKernel()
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
      param(.drive, "Drive", -24, 24, .decibels),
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

/// src/core/saturation.ts `saturate`, sample by sample on the render thread: each sample through the
/// lopsided soft curve (`saturateSample`), then a one-pole high-pass at `dcCut` Hz per channel. The
/// drive glides to a new value over about 10 ms, so a line moving it doesn't zipper; held still, it's
/// exactly `saturate`.
final class SaturationKernel {
  /// src/core/saturation.ts `SATURATION_BIAS` and `DC_CUT`.
  static let bias = 0.15
  static let dcCut = 10.0
  static let most = 8

  private var on = false
  private var drive = 0.0
  private var gain = 1.0
  private var rate = 48000.0
  private var glide = 0.0
  private var cut = 0.0
  /// The last sample in and out of each channel's high-pass.
  private var lastIn = UnsafeMutablePointer<Double>.allocate(capacity: most)
  private var lastOut = UnsafeMutablePointer<Double>.allocate(capacity: most)

  init() {
    lastIn.initialize(repeating: 0, count: Self.most)
    lastOut.initialize(repeating: 0, count: Self.most)
    prepare(rate: rate)
  }

  deinit {
    lastIn.deallocate()
    lastOut.deallocate()
  }

  func prepare(rate: Double) {
    self.rate = rate
    glide = exp(-1 / (0.01 * rate))
    cut = 1 - 2 * Double.pi * Self.dcCut / rate
    for i in 0..<Self.most {
      lastIn[i] = 0
      lastOut[i] = 0
    }
  }

  func set(_ p: SaturationUnit.Param, _ value: Double) {
    switch p {
    case .on: on = value >= 0.5
    case .drive: drive = value
    }
  }

  func value(_ p: SaturationUnit.Param) -> Double {
    switch p {
    case .on: return on ? 1 : 0
    case .drive: return drive
    }
  }

  func process(_ input: UnsafeMutableAudioBufferListPointer, _ output: UnsafeMutableAudioBufferListPointer, frames: Int) {
    let count = min(input.count, output.count, Self.most)
    func channel(_ list: UnsafeMutableAudioBufferListPointer, _ ch: Int) -> UnsafeMutablePointer<Float>? {
      list[ch].mData?.assumingMemoryBound(to: Float.self)
    }
    let target = pow(10, drive / 20)
    guard on else {
      gain = target
      for ch in 0..<count {
        if let i = channel(input, ch), let o = channel(output, ch), i != o { o.update(from: i, count: frames) }
        lastIn[ch] = 0
        lastOut[ch] = 0
      }
      return
    }
    let t = tanh(Self.bias)
    let slope = 1 - t * t
    var g = gain
    for n in 0..<frames {
      g = glide * g + (1 - glide) * target
      for ch in 0..<count {
        guard let i = channel(input, ch), let o = channel(output, ch) else { continue }
        let y = (tanh(g * Double(i[n]) + Self.bias) - t) / (g * slope)
        let out = y - lastIn[ch] + cut * lastOut[ch]
        lastIn[ch] = y
        lastOut[ch] = out
        o[n] = Float(out)
      }
    }
    gain = g
  }
}
