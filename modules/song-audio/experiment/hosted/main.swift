import AVFoundation

// Temporary: whether an effect of Apple's plays inside a unit of the app's own, which would blend it in without a step (issue 458).
enum PluginHost {
  static func code(_ text: String) -> OSType {
    var value: OSType = 0
    for byte in Array(text.utf8).prefix(4) { value = (value << 8) | OSType(byte) }
    return value
  }
}
let rate = 48000.0
let stereo = AVAudioFormat(standardFormatWithSampleRate: rate, channels: 2)!
func f(_ x: Double, _ digits: Int = 1) -> String { String(format: "%.\(digits)f", x) }

func above4k(_ x: [Double]) -> Double {
  var y = x
  let w = 2 * Double.pi * 4000 / rate, a = sin(w) / (2 * 0.7071), c = cos(w)
  let b0 = (1 + c) / 2, b1 = -(1 + c), a0 = 1 + a, a1 = -2 * c, a2 = 1 - a
  for _ in 0..<4 {
    var x1 = 0.0, x2 = 0.0, y1 = 0.0, y2 = 0.0
    for n in 0..<y.count {
      let v = (b0 * y[n] + b1 * x1 + b0 * x2 - a1 * y1 - a2 * y2) / a0
      x2 = x1; x1 = y[n]; y2 = y1; y1 = v; y[n] = v
    }
  }
  let kept = y.dropFirst(9600)
  return 20 * log10(max(1e-9, (kept.reduce(0) { $0 + $1 * $1 } / Double(max(1, kept.count))).squareRoot()))
}


/// `seconds` of `sound` through `unit`, `piece` samples at a time, with `move` called before each piece with how many samples are done.
func play(_ unit: AVAudioUnit, piece: Int, seconds: Double = 2, sound: @escaping (Int) -> Double, _ move: (Int) -> Void) throws -> [Double] {
  let engine = AVAudioEngine()
  try engine.enableManualRenderingMode(.offline, format: stereo, maximumFrameCount: 4096)
  var at = 0
  let source = AVAudioSourceNode(format: stereo) { _, _, count, list in
    for n in 0..<Int(count) {
      let s = Float(sound(at))
      at += 1
      for side in UnsafeMutableAudioBufferListPointer(list) { side.mData!.assumingMemoryBound(to: Float.self)[n] = s }
    }
    return noErr
  }
  engine.attach(source)
  engine.attach(unit)
  engine.connect(source, to: unit, format: stereo)
  engine.connect(unit, to: engine.mainMixerNode, format: stereo)
  try engine.start()
  defer { engine.stop() }
  let buffer = AVAudioPCMBuffer(pcmFormat: engine.manualRenderingFormat, frameCapacity: 4096)!
  var out: [Double] = []
  while out.count < Int(seconds * rate) {
    move(out.count)
    let status = try engine.renderOffline(AVAudioFrameCount(piece), to: buffer)
    guard status == .success else { throw NSError(domain: "render", code: status.rawValue) }
    for n in 0..<Int(buffer.frameLength) { out.append(Double(buffer.floatChannelData![0][n])) }
  }
  return out
}
let tone: (Int) -> Double = { 0.25 * sin(2 * Double.pi * 220 * Double($0) / rate) }
/// A noise that's the same every time.
let noise: (Int) -> Double = { n in
  var x = UInt64(n &+ 1) &* 0x9E3779B97F4A7C15
  x ^= x >> 30; x = x &* 0xBF58476D1CE4E5B9; x ^= x >> 27; x = x &* 0x94D049BB133111EB; x ^= x >> 31
  return (Double(x % 1_000_000) / 1_000_000 - 0.5) * 0.5
}
func rms(_ x: ArraySlice<Double>) -> Double { (x.reduce(0) { $0 + $1 * $1 } / Double(max(1, x.count))).squareRoot() }

struct Apple { let name: String; let mix: AudioUnitParameterID; let make: () -> AVAudioUnitEffect }
let apples: [Apple] = [
  Apple(name: "echo", mix: 0, make: {
    let echo = AVAudioUnitDelay()
    echo.delayTime = 0.25; echo.feedback = 30; echo.lowPassCutoff = 15000
    return echo
  }),
  Apple(name: "distortion", mix: AudioUnitParameterID(kDistortionParam_FinalMix), make: {
    let distortion = AVAudioUnitDistortion()
    distortion.loadFactoryPreset(.multiDistortedCubed); distortion.preGain = -6
    return distortion
  }),
  Apple(name: "reverb", mix: 0, make: {
    let unit = AVAudioUnitEffect(audioComponentDescription: AudioComponentDescription(componentType: kAudioUnitType_Effect, componentSubType: kAudioUnitSubType_Reverb2, componentManufacturer: kAudioUnitManufacturer_Apple, componentFlags: 0, componentFlagsMask: 0))
    AudioUnitSetParameter(unit.audioUnit, 4, kAudioUnitScope_Global, 0, 1.5, 0)
    AudioUnitSetParameter(unit.audioUnit, 5, kAudioUnitScope_Global, 0, 0.8, 0)
    return unit
  }),
]
func setMix(_ unit: AVAudioUnitEffect, _ a: Apple, _ percent: Double) { AudioUnitSetParameter(unit.audioUnit, a.mix, kAudioUnitScope_Global, 0, AudioUnitParameterValue(percent), 0) }

/// What the render thread reads: Apple's unit's render block, and the sound to hand it.
final class Inside {
  var render: AURenderBlock?
  var wet: AVAudioPCMBuffer?
  var dry: UnsafeMutablePointer<AudioBufferList>?
  var mix = 0.0
  lazy var pull: AURenderPullInputBlock = { [unowned self] _, _, frames, _, data in
    guard let dry = self.dry else { return kAudioUnitErr_NoConnection }
    let from = UnsafeMutableAudioBufferListPointer(dry), to = UnsafeMutableAudioBufferListPointer(data)
    for ch in 0..<min(from.count, to.count) {
      if to[ch].mData == nil { to[ch].mData = from[ch].mData } else if let a = from[ch].mData, let b = to[ch].mData, a != b { memcpy(b, a, Int(frames) * 4) }
    }
    return noErr
  }
}

final class HostedUnit: AUAudioUnit {
  static let descriptions: [OSType: AudioComponentDescription] = [
    PluginHost.code("hecho"): AudioComponentDescription(componentType: kAudioUnitType_Effect, componentSubType: kAudioUnitSubType_Delay, componentManufacturer: kAudioUnitManufacturer_Apple, componentFlags: 0, componentFlagsMask: 0),
    PluginHost.code("dist"): AudioComponentDescription(componentType: kAudioUnitType_Effect, componentSubType: kAudioUnitSubType_Distortion, componentManufacturer: kAudioUnitManufacturer_Apple, componentFlags: 0, componentFlagsMask: 0),
    PluginHost.code("rvrb"): AudioComponentDescription(componentType: kAudioUnitType_Effect, componentSubType: kAudioUnitSubType_Reverb2, componentManufacturer: kAudioUnitManufacturer_Apple, componentFlags: 0, componentFlagsMask: 0),
  ]
  static func make(_ code: String) -> AVAudioUnit {
    let description = AudioComponentDescription(componentType: kAudioUnitType_Effect, componentSubType: PluginHost.code(code), componentManufacturer: PluginHost.code("Tinp"), componentFlags: 0, componentFlagsMask: 0)
    AUAudioUnit.registerSubclass(HostedUnit.self, as: description, name: "Tinpan: \(code)", version: 1)
    return OwnUnits.make(description)
  }
  let inside = Inside()
  let inner: AUAudioUnit
  private let pulled = PulledInput()
  private var inputBus: AUAudioUnitBus
  private var outputBus: AUAudioUnitBus
  private var inputs: AUAudioUnitBusArray!
  private var outputs: AUAudioUnitBusArray!
  override init(componentDescription: AudioComponentDescription, options: AudioComponentInstantiationOptions = []) throws {
    let format = AVAudioFormat(standardFormatWithSampleRate: 48000, channels: 2)!
    inputBus = try AUAudioUnitBus(format: format)
    outputBus = try AUAudioUnitBus(format: format)
    inner = try AUAudioUnit(componentDescription: HostedUnit.descriptions[componentDescription.componentSubType]!)
    try super.init(componentDescription: componentDescription, options: options)
    inputs = AUAudioUnitBusArray(audioUnit: self, busType: .input, busses: [inputBus])
    outputs = AUAudioUnitBusArray(audioUnit: self, busType: .output, busses: [outputBus])
    maximumFramesToRender = 4096
  }
  override var inputBusses: AUAudioUnitBusArray { inputs }
  override var outputBusses: AUAudioUnitBusArray { outputs }
  override func allocateRenderResources() throws {
    try super.allocateRenderResources()
    pulled.allocate(format: inputBus.format, frames: maximumFramesToRender)
    try inner.inputBusses[0].setFormat(inputBus.format)
    try inner.outputBusses[0].setFormat(outputBus.format)
    inner.maximumFramesToRender = maximumFramesToRender
    try inner.allocateRenderResources()
    inside.wet = AVAudioPCMBuffer(pcmFormat: outputBus.format, frameCapacity: maximumFramesToRender)
    inside.render = inner.renderBlock
  }
  override func deallocateRenderResources() {
    inner.deallocateRenderResources()
    pulled.release()
    super.deallocateRenderResources()
  }
  override var internalRenderBlock: AUInternalRenderBlock {
    let inside = self.inside, pulled = self.pulled
    return { _, timestamp, frames, _, outputData, _, pullInput in
      var status: AUAudioUnitStatus = noErr
      let pulledStatus = pulled.render(frames: frames, timestamp: timestamp, output: outputData, pullInput: pullInput) { from, to in
        guard let render = inside.render, let wet = inside.wet else { return }
        wet.frameLength = frames
        let list = wet.mutableAudioBufferList
        inside.dry = from.unsafeMutablePointer
        var flags = AudioUnitRenderActionFlags()
        status = render(&flags, timestamp, frames, 0, list, inside.pull)
        let wets = UnsafeMutableAudioBufferListPointer(list)
        let g = Float((1 - inside.mix).squareRoot()), h = Float(inside.mix.squareRoot())
        for ch in 0..<min(from.count, to.count) {
          let d = from[ch].mData!.assumingMemoryBound(to: Float.self), w = wets[ch].mData!.assumingMemoryBound(to: Float.self), o = to[ch].mData!.assumingMemoryBound(to: Float.self)
          for n in 0..<Int(frames) { o[n] = d[n] * g + w[n] * h }
        }
      }
      return status == noErr ? pulledStatus : status
    }
  }
}

for (a, code) in zip(apples, ["hecho", "dist", "rvrb"]) {
  do {
    let percent = 30.0
    let alone = a.make()
    setMix(alone, a, percent)
    let was = try play(alone, piece: 512, seconds: 1, sound: noise) { _ in }
    let node = HostedUnit.make(code)
    guard let unit = node.auAudioUnit as? HostedUnit else { print("\(a.name): made as \(type(of: node.auAudioUnit))"); continue }
    // Every setting of Apple's own node, by address, with the amount at the top.
    for p in alone.auAudioUnit.parameterTree?.allParameters ?? [] { unit.inner.parameterTree?.parameter(withAddress: p.address)?.value = p.value }
    let mix = unit.inner.parameterTree?.parameter(withID: a.mix, scope: kAudioUnitScope_Global, element: 0)
    mix?.value = 100
    unit.inside.mix = percent / 100
    let now = try play(node, piece: 512, seconds: 1, sound: noise) { _ in }
    let apart = zip(was, now).map { $0 - $1 }
    print("\(a.name) inside a unit of the app's own at \(percent)%: level \(f(rms(now[...]), 4)), Apple's alone \(f(rms(was[...]), 4)), apart by \(f(20 * log10(max(1e-9, rms(apart[...]))))) dB; settings \(unit.inner.parameterTree?.allParameters.count ?? 0), amount \(mix?.value ?? -1)")
  } catch { print("\(a.name) failed: \(error)") }
}
