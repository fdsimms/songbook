import AVFoundation

/// A track's volume and pan, and a clip's own volume: an Audio Unit of the app's own. Apple's do both, but
/// measured on a Mac (issues 457 and 458, modules/song-audio/check) a mixer's pan only turns one side down, so what a
/// stereo track had only on the left was gone once it was panned right, and an EQ's overall gain, the one way
/// past 0 dB, jumps to each new value, a buzz along a volume line. This one glides from sample to sample.
/// What it does is src/core/trackLevel.ts `TrackLevel`, which `TrackLevelKernel` runs step for step and
/// which is where it's tested. Change one, change the other.
///
/// Built like `DeEsserUnit`, and made with `OwnUnits.make`. Never off: at full level in the middle it passes
/// the sound through as it is.
final class TrackLevelUnit: AUAudioUnit {
  static let componentDescription = AudioComponentDescription(
    componentType: kAudioUnitType_Effect,
    componentSubType: PluginHost.code("levl"),
    componentManufacturer: PluginHost.code("Tinp"),
    componentFlags: 0,
    componentFlagsMask: 0
  )

  private static let registered: Void = {
    AUAudioUnit.registerSubclass(TrackLevelUnit.self, as: componentDescription, name: "Tinpan: Level", version: 1)
  }()

  /// A new level, at 1 and in the middle, to attach to an engine. It takes `glide` seconds to reach what it's set to.
  static func make(glide: Double = TrackLevelKernel.glide) -> AVAudioUnit {
    _ = registered
    let node = OwnUnits.make(componentDescription)
    node.auAudioUnit.parameterTree?.parameter(withAddress: Param.glide.rawValue)?.value = AUValue(glide)
    return node
  }

  /// Sets how loud it plays, 1 as it is and up to `mostGain`.
  static func setGain(_ node: AVAudioUnit, _ gain: Double) {
    node.auAudioUnit.parameterTree?.parameter(withAddress: Param.gain.rawValue)?.value = AUValue(max(0, min(TrackLevelKernel.mostGain, gain)))
  }

  /// Sets where it sits, -1 all the way left to 1 all the way right.
  static func setPan(_ node: AVAudioUnit, _ pan: Double) {
    node.auAudioUnit.parameterTree?.parameter(withAddress: Param.pan.rawValue)?.value = AUValue(max(-1, min(1, pan)))
  }

  /// What `setGain` last set.
  static func gain(_ node: AVAudioUnit) -> Double {
    Double(node.auAudioUnit.parameterTree?.parameter(withAddress: Param.gain.rawValue)?.value ?? 1)
  }

  /// Parameter addresses, as the setters set them.
  enum Param: AUParameterAddress, CaseIterable {
    case gain = 0, pan, glide
  }

  private let kernel = TrackLevelKernel()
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
      param(.gain, "Gain", 0, AUValue(TrackLevelKernel.mostGain), .linearGain),
      param(.pan, "Pan", -1, 1, .pan),
      param(.glide, "Glide", 0, 1, .seconds),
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

/// src/core/trackLevel.ts `panShares`: how much of each side of a sound is heard on each side.
struct PanShares {
  let leftToLeft: Double
  let rightToLeft: Double
  let leftToRight: Double
  let rightToRight: Double

  init(_ pan: Double) {
    let p = min(1, max(-1, pan))
    let far = 1 - abs(p)
    let across = abs(p) / 2
    leftToLeft = p >= 0 ? far : 1 - across
    rightToLeft = p >= 0 ? 0 : across
    leftToRight = p >= 0 ? across : 0
    rightToRight = p >= 0 ? 1 - across : far
  }
}

/// src/core/trackLevel.ts `TrackLevel`, sample by sample on the render thread. Two channels are panned; any
/// other number of them only gets the volume.
final class TrackLevelKernel {
  /// src/core/trackLevel.ts `LEVEL_GLIDE`, `CLIP_GLIDE` and `MOST_GAIN`.
  static let glide = 0.01
  static let clipGlide = 0.002
  static let mostGain = pow(10, 24.0 / 20)

  private var wantedGain = 1.0
  private var wantedPan = 0.0
  private var glide = TrackLevelKernel.glide
  private var rate = 48000.0
  /// What's played now, and what it's gliding to.
  private var gain = 1.0
  private var pan = 0.0
  private var toGain = 1.0
  private var toPan = 0.0
  private var gainStep = 0.0
  private var panStep = 0.0
  /// Samples of the glide left.
  private var left = 0
  /// Nothing played yet, so what's set is where it starts, with no glide.
  private var fresh = true

  func prepare(rate: Double) {
    self.rate = rate
    fresh = true
  }

  func set(_ p: TrackLevelUnit.Param, _ value: Double) {
    switch p {
    case .gain: wantedGain = max(0, min(Self.mostGain, value))
    case .pan: wantedPan = max(-1, min(1, value))
    case .glide: glide = max(0, value)
    }
  }

  func value(_ p: TrackLevelUnit.Param) -> Double {
    switch p {
    case .gain: return wantedGain
    case .pan: return wantedPan
    case .glide: return glide
    }
  }

  func process(_ input: UnsafeMutableAudioBufferListPointer, _ output: UnsafeMutableAudioBufferListPointer, frames: Int) {
    let count = min(input.count, output.count)
    func channel(_ list: UnsafeMutableAudioBufferListPointer, _ ch: Int) -> UnsafeMutablePointer<Float>? {
      list[ch].mData?.assumingMemoryBound(to: Float.self)
    }
    let g = wantedGain
    let p = wantedPan
    if fresh {
      gain = g
      toGain = g
      pan = p
      toPan = p
      left = 0
      fresh = false
    } else if g != toGain || p != toPan {
      toGain = g
      toPan = p
      left = max(1, Int((glide * rate).rounded()))
      gainStep = (g - gain) / Double(left)
      panStep = (p - pan) / Double(left)
    }
    let l = count == 2 ? channel(input, 0) : nil, r = count == 2 ? channel(input, 1) : nil
    let outL = count == 2 ? channel(output, 0) : nil, outR = count == 2 ? channel(output, 1) : nil
    var n = 0
    while n < frames, left > 0 {
      left -= 1
      if left == 0 {
        gain = toGain
        pan = toPan
      } else {
        gain += gainStep
        pan += panStep
      }
      if let l, let r, let outL, let outR {
        let shares = PanShares(pan)
        let a = Double(l[n]) * gain
        let b = Double(r[n]) * gain
        outL[n] = Float(a * shares.leftToLeft + b * shares.rightToLeft)
        outR[n] = Float(a * shares.leftToRight + b * shares.rightToRight)
      } else {
        for ch in 0..<count {
          if let i = channel(input, ch), let o = channel(output, ch) { o[n] = Float(Double(i[n]) * gain) }
        }
      }
      n += 1
    }
    guard n < frames else { return }
    // Nothing moving from here on: the same few numbers for every sample.
    let still = gain
    if let l, let r, let outL, let outR, pan != 0 {
      let shares = PanShares(pan)
      while n < frames {
        let a = Double(l[n]) * still
        let b = Double(r[n]) * still
        outL[n] = Float(a * shares.leftToLeft + b * shares.rightToLeft)
        outR[n] = Float(a * shares.leftToRight + b * shares.rightToRight)
        n += 1
      }
      return
    }
    for ch in 0..<count {
      guard let i = channel(input, ch), let o = channel(output, ch) else { continue }
      if still == 1 {
        if i != o { (o + n).update(from: i + n, count: frames - n) }
      } else {
        for k in n..<frames { o[k] = Float(Double(i[k]) * still) }
      }
    }
  }
}
