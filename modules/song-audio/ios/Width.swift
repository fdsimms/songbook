import AVFoundation

/// Stereo width: an Audio Unit of the app's own, since Apple has no mid/side effect. It's in a track's
/// chain (a step `rewire` places like any effect), after the whole mix's Glue, and on the way out for
/// Hear in mono (at width 0). What a setting means is src/core/width.ts (`nativeWidth`, through
/// `nativeEffects` and `nativeWholeMix`), and `WidthKernel.process` runs its `widen` sample for
/// sample, which is where it's tested. Change one, change the other.
///
/// Built like `DeEsserUnit` and unconfirmed the same way without a build: that a subclass registered
/// with `registerSubclass` can be made at once with `AVAudioUnitEffect(audioComponentDescription:)`.
final class WidthUnit: AUAudioUnit {
  static let componentDescription = AudioComponentDescription(
    componentType: kAudioUnitType_Effect,
    componentSubType: PluginHost.code("wdth"),
    componentManufacturer: PluginHost.code("Tinp"),
    componentFlags: 0,
    componentFlagsMask: 0
  )

  private static let registered: Void = {
    AUAudioUnit.registerSubclass(WidthUnit.self, as: componentDescription, name: "Tinpan: Width", version: 1)
  }()

  /// A new width, off, to attach to an engine.
  static func make() -> AVAudioUnitEffect {
    _ = registered
    return AVAudioUnitEffect(audioComponentDescription: componentDescription)
  }

  /// Sets a width made by `make`: on or off, and how loud the sides are (0 mono, 1 as it was, 2 twice).
  static func set(_ node: AVAudioUnitEffect, on: Bool, sides: Double) {
    guard let tree = node.auAudioUnit.parameterTree else { return }
    tree.parameter(withAddress: Param.sides.rawValue)?.value = AUValue(max(0, min(2, sides)))
    tree.parameter(withAddress: Param.on.rawValue)?.value = on ? 1 : 0
  }

  /// Parameter addresses, as `set` sets them.
  enum Param: AUParameterAddress, CaseIterable {
    case on = 0, sides
  }

  private let kernel = WidthKernel()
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
      param(.sides, "Sides", 0, 2, .generic),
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

/// src/core/width.ts `widen`, sample by sample on the render thread: the middle (what both sides share)
/// kept, the sides (what differs) times `sides`. Anything but two channels passes through as it is.
final class WidthKernel {
  private var on = false
  private var sides = 1.0

  func set(_ p: WidthUnit.Param, _ value: Double) {
    switch p {
    case .on: on = value >= 0.5
    case .sides: sides = max(0, min(2, value))
    }
  }

  func value(_ p: WidthUnit.Param) -> Double {
    switch p {
    case .on: return on ? 1 : 0
    case .sides: return sides
    }
  }

  func process(_ input: UnsafeMutableAudioBufferListPointer, _ output: UnsafeMutableAudioBufferListPointer, frames: Int) {
    let count = min(input.count, output.count)
    func channel(_ list: UnsafeMutableAudioBufferListPointer, _ ch: Int) -> UnsafeMutablePointer<Float>? {
      list[ch].mData?.assumingMemoryBound(to: Float.self)
    }
    guard on, count == 2, let l = channel(input, 0), let r = channel(input, 1), let outL = channel(output, 0), let outR = channel(output, 1) else {
      for ch in 0..<count {
        if let i = channel(input, ch), let o = channel(output, ch), i != o { o.update(from: i, count: frames) }
      }
      return
    }
    let s = Float(sides)
    for n in 0..<frames {
      let middle = (l[n] + r[n]) * 0.5
      let side = (l[n] - r[n]) * 0.5 * s
      outL[n] = middle + side
      outR[n] = middle - side
    }
  }
}
