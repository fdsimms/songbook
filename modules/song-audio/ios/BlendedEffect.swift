import AVFoundation

/// Apple's echo, reverb or distortion on a track, with the sound going in and the effect's own mixed here: an Audio
/// Unit of the app's own with Apple's inside it. Apple's mix jumps to each new amount, and none of the three can
/// ramp it (measured on a Mac for issue 458: a click when the amount is changed, a buzz along its line), so Apple's
/// plays the effect alone and this mixes it in, gliding from sample to sample.
/// The mixing is src/core/blend.ts `Blend`, which `BlendKernel` runs step for step and which is where it's tested.
/// Change one, change the other. modules/song-audio/check holds it to what Apple's own mix plays.
///
/// Built like `DeEsserUnit`, and made with `OwnUnits.make`. Off, Apple's doesn't run and the sound goes through as it is.
final class BlendedEffectUnit: AUAudioUnit {
  enum Kind: String, CaseIterable {
    case echo, reverb, distortion

    fileprivate var code: OSType {
      switch self {
      case .echo: return PluginHost.code("bech")
      case .reverb: return PluginHost.code("brev")
      case .distortion: return PluginHost.code("bdis")
      }
    }

    fileprivate var apples: OSType {
      switch self {
      case .echo: return kAudioUnitSubType_Delay
      case .reverb: return kAudioUnitSubType_Reverb2
      case .distortion: return kAudioUnitSubType_Distortion
      }
    }

    /// Apple's setting for how much is heard, in percent: kDelayParam_WetDryMix, kReverb2Param_DryWetMix, kDistortionParam_FinalMix.
    var mix: AudioUnitParameterID { self == .distortion ? 15 : 0 }
    /// src/core/blend.ts `BlendCurve`: whether the two sounds keep their power as they're mixed, or are a straight share each.
    var keepsPower: Bool { self != .reverb }
    /// Apple's distortion changes the sound a little with none of it mixed in, so a second one, with none, plays the dry sound.
    var colors: Bool { self == .distortion }

    fileprivate var description: AudioComponentDescription {
      AudioComponentDescription(componentType: kAudioUnitType_Effect, componentSubType: code, componentManufacturer: PluginHost.code("Tinp"), componentFlags: 0, componentFlagsMask: 0)
    }
  }

  private static let registered: Void = {
    for kind in Kind.allCases {
      AUAudioUnit.registerSubclass(BlendedEffectUnit.self, as: kind.description, name: "Tinpan: \(kind.rawValue)", version: 1)
    }
  }()

  /// A new one, off, to attach to an engine.
  static func make(_ kind: Kind) -> AVAudioUnit {
    _ = registered
    return OwnUnits.make(kind.description)
  }

  /// Turns it on or off. On again after a rest, what was still ringing in it is gone, as when Apple's stops being bypassed.
  static func set(_ node: AVAudioUnit, on: Bool) {
    guard let unit = node.auAudioUnit as? BlendedEffectUnit else { return }
    if on && unit.kernel.resting { unit.effects.forEach { $0.reset() } }
    unit.parameterTree?.parameter(withAddress: Param.on.rawValue)?.value = on ? 1 : 0
  }

  /// Sets how much is heard, in percent, as src/core/effects.ts gives it.
  static func setMix(_ node: AVAudioUnit, _ percent: Double) {
    node.auAudioUnit.parameterTree?.parameter(withAddress: Param.amount.rawValue)?.value = AUValue(max(0, min(100, percent)) / 100)
  }

  /// Sets one of Apple's own settings, any but the mix.
  static func set(_ node: AVAudioUnit, _ id: AudioUnitParameterID, _ value: Double) {
    guard let unit = node.auAudioUnit as? BlendedEffectUnit, id != unit.kind.mix else { return }
    unit.effects.forEach { $0.set(id, value) }
  }

  /// Makes a distortion one of Apple's kinds.
  static func load(_ node: AVAudioUnit, preset: AVAudioUnitDistortionPreset) {
    for (id, value) in DistortionPresets.settings(preset) { set(node, id, value) }
  }

  /// Parameter addresses, as the setters set them.
  enum Param: AUParameterAddress, CaseIterable {
    case on = 0, amount
  }

  let kind: Kind
  /// Apple's: the effect alone, then for a kind that colors the dry sound, another with none of it.
  let effects: [AppleEffect]
  private let kernel: BlendKernel
  /// The input pulled for each render, and why the last one failed (`PulledInput.failure`).
  let pulled = PulledInput()
  private var inputBus: AUAudioUnitBus
  private var outputBus: AUAudioUnitBus
  private var inputs: AUAudioUnitBusArray!
  private var outputs: AUAudioUnitBusArray!
  private var tree: AUParameterTree!

  override init(componentDescription: AudioComponentDescription, options: AudioComponentInstantiationOptions = []) throws {
    guard let kind = Kind.allCases.first(where: { $0.code == componentDescription.componentSubType }) else {
      throw NSError(domain: NSOSStatusErrorDomain, code: Int(kAudioUnitErr_InvalidElement))
    }
    let format = AVAudioFormat(standardFormatWithSampleRate: 48000, channels: 2)!
    self.kind = kind
    effects = (kind.colors ? [100.0, 0] : [100]).map { AppleEffect(kind.apples, mix: kind.mix, percent: $0) }
    kernel = BlendKernel(keepsPower: kind.keepsPower, colors: kind.colors)
    inputBus = try AUAudioUnitBus(format: format)
    outputBus = try AUAudioUnitBus(format: format)
    try super.init(componentDescription: componentDescription, options: options)
    inputs = AUAudioUnitBusArray(audioUnit: self, busType: .input, busses: [inputBus])
    outputs = AUAudioUnitBusArray(audioUnit: self, busType: .output, busses: [outputBus])
    func param(_ p: Param, _ name: String, _ unit: AudioUnitParameterUnit) -> AUParameter {
      AUParameterTree.createParameter(withIdentifier: "\(p)", name: name, address: p.rawValue, min: 0, max: 1, unit: unit, unitName: nil, flags: [.flag_IsReadable, .flag_IsWritable], valueStrings: nil, dependentParameters: nil)
    }
    tree = AUParameterTree.createTree(withChildren: [param(.on, "On", .boolean), param(.amount, "Amount", .generic)])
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
    for effect in effects { effect.allocate(format: format, frames: maximumFramesToRender) }
    kernel.prepare(rate: format.sampleRate)
  }

  override func deallocateRenderResources() {
    pulled.release()
    for effect in effects { effect.release() }
    super.deallocateRenderResources()
  }

  override func reset() {
    super.reset()
    for effect in effects { effect.reset() }
  }

  /// Why Apple's couldn't be made or run, for modules/song-audio/check: 0 while it can.
  var failure: OSStatus { effects.first { $0.failure != noErr }?.failure ?? noErr }

  override var internalRenderBlock: AUInternalRenderBlock {
    let kernel = self.kernel
    let pulled = self.pulled
    let whole = effects[0]
    let none = effects.count > 1 ? effects[1] : nil
    return { _, timestamp, frames, _, outputData, _, pullInput in
      pulled.render(frames: frames, timestamp: timestamp, output: outputData, pullInput: pullInput) { from, to in
        if kernel.resting {
          kernel.pass(from, to, frames: Int(frames))
          return
        }
        // Nothing from Apple's: the sound as it is rather than silence.
        guard let wet = whole.render(from, frames: frames, timestamp: timestamp) else {
          kernel.pass(from, to, frames: Int(frames))
          return
        }
        kernel.process(from, dry: none?.render(from, frames: frames, timestamp: timestamp), wet: wet, to, frames: Int(frames))
      }
    }
  }
}

/// The settings of Apple's distortion for each of its kinds, read from an `AVAudioUnitDistortion` that loaded it, since only that loads one by name.
/// A mix is made off the main queue, so more than one may ask at once.
private enum DistortionPresets {
  private static let lock = NSLock()
  private static var known: [Int: [(AudioUnitParameterID, Double)]] = [:]

  static func settings(_ preset: AVAudioUnitDistortionPreset) -> [(AudioUnitParameterID, Double)] {
    lock.lock()
    defer { lock.unlock() }
    if let found = known[preset.rawValue] { return found }
    let unit = AVAudioUnitDistortion()
    unit.loadFactoryPreset(preset)
    // AudioUnitParameters.h's kDistortionParam_..., 0 the delay to 14 the soft clip's gain; 15, the mix, is the app's.
    let found = (0..<AudioUnitParameterID(15)).map { id -> (AudioUnitParameterID, Double) in
      var value = AudioUnitParameterValue(0)
      AudioUnitGetParameter(unit.audioUnit, id, kAudioUnitScope_Global, 0, &value)
      return (id, Double(value))
    }
    known[preset.rawValue] = found
    return found
  }
}

/// One of Apple's effects run by hand rather than by an engine, always at the same mix: `render` hands it a sound and gives back what it made of it.
final class AppleEffect {
  private var unit: AudioUnit?
  private let mix: AudioUnitParameterID
  private var ready = false
  private var made: AVAudioPCMBuffer?
  /// What it's handed when it has no buffer of its own for the sound: a copy, since it may work in place.
  private var spare: AVAudioPCMBuffer?
  /// The sound for the render under way.
  private var sound: UnsafeMutableAudioBufferListPointer?
  /// The first thing that went wrong setting it up, or what its last render gave. 0 is nothing.
  private(set) var failure: OSStatus = noErr

  init(_ subType: OSType, mix: AudioUnitParameterID, percent: Double) {
    self.mix = mix
    var description = AudioComponentDescription(componentType: kAudioUnitType_Effect, componentSubType: subType, componentManufacturer: kAudioUnitManufacturer_Apple, componentFlags: 0, componentFlagsMask: 0)
    guard let component = AudioComponentFindNext(nil, &description) else {
      failure = kAudioUnitErr_InvalidElement
      return
    }
    failure = AudioComponentInstanceNew(component, &unit)
    set(mix, percent)
  }

  deinit {
    guard let unit else { return }
    AudioUnitUninitialize(unit)
    AudioComponentInstanceDispose(unit)
  }

  func set(_ id: AudioUnitParameterID, _ value: Double) {
    guard let unit else { return }
    AudioUnitSetParameter(unit, id, kAudioUnitScope_Global, 0, AudioUnitParameterValue(value), 0)
  }

  /// Clears what's still ringing in it.
  func reset() {
    guard let unit, ready else { return }
    AudioUnitReset(unit, kAudioUnitScope_Global, 0)
  }

  func allocate(format: AVAudioFormat, frames: AUAudioFrameCount) {
    release()
    guard let unit else { return }
    failure = noErr
    func put<T>(_ id: AudioUnitPropertyID, _ scope: AudioUnitScope, _ value: T) {
      let status = withUnsafePointer(to: value) { AudioUnitSetProperty(unit, id, scope, 0, $0, UInt32(MemoryLayout<T>.size)) }
      if status != noErr && failure == noErr { failure = status }
    }
    put(kAudioUnitProperty_StreamFormat, kAudioUnitScope_Input, format.streamDescription.pointee)
    put(kAudioUnitProperty_StreamFormat, kAudioUnitScope_Output, format.streamDescription.pointee)
    put(kAudioUnitProperty_MaximumFramesPerSlice, kAudioUnitScope_Global, UInt32(frames))
    put(kAudioUnitProperty_SetRenderCallback, kAudioUnitScope_Input, AURenderCallbackStruct(inputProc: Self.handOver, inputProcRefCon: Unmanaged.passUnretained(self).toOpaque()))
    guard failure == noErr else { return }
    failure = AudioUnitInitialize(unit)
    made = AVAudioPCMBuffer(pcmFormat: format, frameCapacity: frames)
    spare = AVAudioPCMBuffer(pcmFormat: format, frameCapacity: frames)
    ready = failure == noErr && made != nil && spare != nil
  }

  func release() {
    if let unit, ready { AudioUnitUninitialize(unit) }
    ready = false
    made = nil
    spare = nil
  }

  /// Gives it the sound it asks for, on the render thread.
  private static let handOver: AURenderCallback = { me, _, _, _, frames, list in
    let effect = Unmanaged<AppleEffect>.fromOpaque(me).takeUnretainedValue()
    guard let sound = effect.sound, let list else { return kAudioUnitErr_NoConnection }
    let to = UnsafeMutableAudioBufferListPointer(list)
    for ch in 0..<min(sound.count, to.count) {
      if to[ch].mData == nil, let spare = effect.spare?.floatChannelData {
        to[ch].mData = UnsafeMutableRawPointer(spare[ch])
        to[ch].mDataByteSize = frames * 4
      }
      if let from = sound[ch].mData, let into = to[ch].mData { memcpy(into, from, Int(frames) * 4) }
    }
    return noErr
  }

  func render(_ sound: UnsafeMutableAudioBufferListPointer, frames: AUAudioFrameCount, timestamp: UnsafePointer<AudioTimeStamp>) -> UnsafeMutableAudioBufferListPointer? {
    guard let unit, ready, let made else { return nil }
    self.sound = sound
    // Read once, after the length: each read resets the list (see `PulledInput`).
    made.frameLength = frames
    let list = made.mutableAudioBufferList
    var flags = AudioUnitRenderActionFlags()
    failure = AudioUnitRender(unit, &flags, timestamp, 0, frames, list)
    self.sound = nil
    return failure == noErr ? UnsafeMutableAudioBufferListPointer(list) : nil
  }
}

/// src/core/blend.ts `Blend`, sample by sample on the render thread.
final class BlendKernel {
  /// src/core/blend.ts `Levels`.
  private struct Levels: Equatable {
    var plain = 1.0
    var dry = 0.0
    var wet = 0.0
  }

  private static let off = Levels()
  private let keepsPower: Bool
  private let colors: Bool
  private var on = false
  private var amount = 0.0
  private var rate = 48000.0
  /// What's played now, and what it's gliding to.
  private var now = BlendKernel.off
  private var to = BlendKernel.off
  private var step = Levels(plain: 0, dry: 0, wet: 0)
  /// Samples of the glide left.
  private var left = 0
  /// Nothing played yet, so what's set is where it starts, with no glide.
  private var fresh = true

  init(keepsPower: Bool, colors: Bool) {
    self.keepsPower = keepsPower
    self.colors = colors
  }

  func prepare(rate: Double) {
    self.rate = rate
    fresh = true
  }

  func set(_ p: BlendedEffectUnit.Param, _ value: Double) {
    switch p {
    case .on: on = value >= 0.5
    case .amount: amount = max(0, min(1, value))
    }
  }

  func value(_ p: BlendedEffectUnit.Param) -> Double {
    switch p {
    case .on: return on ? 1 : 0
    case .amount: return amount
    }
  }

  /// src/core/blend.ts `blendShares`.
  static func shares(_ amount: Double, keepsPower: Bool) -> (dry: Double, wet: Double) {
    let a = min(1, max(0, amount))
    return keepsPower ? ((1 - a).squareRoot(), a.squareRoot()) : (1 - a, a)
  }

  private var wanted: Levels {
    guard on else { return Self.off }
    let (dry, wet) = Self.shares(amount, keepsPower: keepsPower)
    return colors ? Levels(plain: 0, dry: dry, wet: wet) : Levels(plain: dry, dry: 0, wet: wet)
  }

  /// Off and done fading out, so the effect needn't run and the sound goes through as it is.
  var resting: Bool { !on && (fresh || (left == 0 && now == Self.off)) }

  private static func channel(_ list: UnsafeMutableAudioBufferListPointer, _ ch: Int) -> UnsafeMutablePointer<Float>? {
    list[ch].mData?.assumingMemoryBound(to: Float.self)
  }

  /// The sound as it is.
  func pass(_ input: UnsafeMutableAudioBufferListPointer, _ output: UnsafeMutableAudioBufferListPointer, frames: Int) {
    if fresh {
      now = Self.off
      to = Self.off
      left = 0
      fresh = false
    }
    for ch in 0..<min(input.count, output.count) {
      if let i = Self.channel(input, ch), let o = Self.channel(output, ch), i != o { o.update(from: i, count: frames) }
    }
  }

  func process(_ input: UnsafeMutableAudioBufferListPointer, dry: UnsafeMutableAudioBufferListPointer?, wet: UnsafeMutableAudioBufferListPointer, _ output: UnsafeMutableAudioBufferListPointer, frames: Int) {
    let next = wanted
    if fresh {
      now = next
      to = next
      left = 0
      fresh = false
    } else if next != to {
      to = next
      left = max(1, Int((TrackLevelKernel.glide * rate).rounded()))
      let n = Double(left)
      step = Levels(plain: (next.plain - now.plain) / n, dry: (next.dry - now.dry) / n, wet: (next.wet - now.wet) / n)
    }
    // The glide goes the same way for every channel, so each starts from where it stood.
    let from = now, end = to, by = step, before = left
    for ch in 0..<min(input.count, output.count, wet.count) {
      guard let i = Self.channel(input, ch), let w = Self.channel(wet, ch), let o = Self.channel(output, ch) else { continue }
      let d = dry.flatMap { ch < $0.count ? Self.channel($0, ch) : nil } ?? i
      var level = from
      var rest = before
      for n in 0..<frames {
        if rest > 0 {
          rest -= 1
          if rest == 0 {
            level = end
          } else {
            level.plain += by.plain
            level.dry += by.dry
            level.wet += by.wet
          }
        }
        o[n] = Float(Double(i[n]) * level.plain + Double(d[n]) * level.dry + Double(w[n]) * level.wet)
      }
      now = level
      left = rest
    }
  }
}
