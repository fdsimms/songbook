import AVFoundation

/// The de-esser in a track's chain, between compression and distortion: an Audio Unit of the app's own,
/// since Apple's multiband compressor is Mac only. What its settings mean is src/core/deess.ts
/// (`deEssSettings`, through `nativeEffects`), and `DeEsserKernel.process` runs src/core/deess.ts `deEss`
/// step for step, which is where it's tested. Change one, change the other.
///
/// Made with `OwnUnits.make` (`AVAudioUnit.instantiate`, ahead of time), not `AVAudioUnitEffect(audioComponentDescription:)`:
/// with the latter a track with the de-esser on played nothing on a device.
final class DeEsserUnit: AUAudioUnit {
  static let componentDescription = AudioComponentDescription(
    componentType: kAudioUnitType_Effect,
    componentSubType: PluginHost.code("dess"),
    componentManufacturer: PluginHost.code("Tinp"),
    componentFlags: 0,
    componentFlagsMask: 0
  )

  static let registered: Void = {
    AUAudioUnit.registerSubclass(DeEsserUnit.self, as: componentDescription, name: "Tinpan: De-esser", version: 1)
  }()

  /// A new de-esser, off, to attach to an engine.
  static func make() -> AVAudioUnit {
    _ = registered
    return OwnUnits.make(componentDescription)
  }

  /// Parameter addresses, as `TrackChain.apply` sets them.
  enum Param: AUParameterAddress, CaseIterable {
    case on = 0, frequency, threshold, range, ratio, attack, release
  }

  private let kernel = DeEsserKernel()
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
      param(.frequency, "Frequency", 1000, 16000, .hertz),
      param(.threshold, "Threshold", -40, 0, .decibels),
      param(.range, "Range", 0, 20, .decibels),
      param(.ratio, "Ratio", 1, 20, .ratio),
      param(.attack, "Attack", 0.0001, 0.1, .seconds),
      param(.release, "Release", 0.005, 1, .seconds),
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
    kernel.prepare(rate: format.sampleRate, channels: Int(format.channelCount))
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

/// Makes the app's own Audio Units (the de-esser, saturation and width) the way Apple documents for a
/// registered subclass, `AVAudioUnit.instantiate`. That call is asynchronous, and its completion can
/// need the main queue. A track is built on the main queue (`load` runs there), which is serial, so
/// waiting for the completion there can't succeed until the build returns: every unit timed out after
/// half a second (a song took many seconds to open) and was replaced by one made with
/// `AVAudioUnitEffect(audioComponentDescription:)`, which on a device plays nothing.
///
/// So the units are made ahead of time, off the main queue, where waiting is safe: `prepare` fills a
/// stock for the tracks about to be built and calls back on the main queue, and `make` only takes one
/// from it. `make` waits itself only when it isn't on the main thread (an export), and falls back to the
/// old way, saying so in the log, only when it has no choice.
enum OwnUnits {
  private static let lock = NSLock()
  private static var stock: [UInt32: [AVAudioUnit]] = [:]
  private static let queue = DispatchQueue(label: "tinpan.own-units")

  /// Which units each track needs, and how many the whole mix and Hear in mono need beyond that.
  /// Chorus, Doubler, Tremolo and Phaser are four of the same unit (Modulation.swift), so it's listed four times.
  private static let perTrack: [AudioComponentDescription] = [DeEsserUnit.componentDescription, WidthUnit.componentDescription, SaturationUnit.componentDescription]
    + Array(repeating: ModulationUnit.componentDescription, count: 4)
  private static let spare: [(AudioComponentDescription, Int)] = [(WidthUnit.componentDescription, 2), (SaturationUnit.componentDescription, 1)]

  private static func label(_ d: AudioComponentDescription) -> String {
    String(decoding: [24, 16, 8, 0].map { UInt8(truncatingIfNeeded: d.componentSubType >> UInt32($0)) }, as: UTF8.self)
  }

  /// One unit, made here and waited for. Never call it on the main queue.
  private static func instantiate(_ description: AudioComponentDescription) -> AVAudioUnit? {
    let semaphore = DispatchSemaphore(value: 0)
    let lock = NSLock()
    var made: AVAudioUnit?
    var failure: Error?
    AVAudioUnit.instantiate(with: description, options: []) { unit, error in
      lock.lock()
      made = unit
      failure = error
      lock.unlock()
      semaphore.signal()
    }
    if semaphore.wait(timeout: .now() + 5) == .timedOut {
      NSLog("Tinpan: an Audio Unit (%@) was not made within 5 seconds", label(description))
      return nil
    }
    lock.lock()
    defer { lock.unlock() }
    if made == nil { NSLog("Tinpan: an Audio Unit (%@) could not be made: %@", label(description), String(describing: failure)) }
    return made
  }

  private static func count(_ description: AudioComponentDescription) -> Int {
    lock.lock()
    defer { lock.unlock() }
    return stock[description.componentSubType]?.count ?? 0
  }

  private static func take(_ description: AudioComponentDescription) -> AVAudioUnit? {
    lock.lock()
    defer { lock.unlock() }
    guard var units = stock[description.componentSubType], !units.isEmpty else { return nil }
    let unit = units.removeLast()
    stock[description.componentSubType] = units
    return unit
  }

  /// Makes sure the stock holds what `tracks` tracks, the whole mix and Hear in mono will take, then
  /// calls `done` on the main queue (at once, when it already does). Call it on the main queue.
  static func prepare(tracks: Int, then done: @escaping () -> Void) {
    _ = DeEsserUnit.registered
    _ = WidthUnit.registered
    _ = SaturationUnit.registered
    _ = ModulationUnit.registered
    var needed: [(AudioComponentDescription, Int)] = []
    for d in perTrack { needed.append((d, tracks)) }
    for (d, extra) in spare { needed.append((d, extra)) }
    var missing: [(AudioComponentDescription, Int)] = []
    for (d, _) in needed {
      // A unit listed more than once (a track's width and the spares, the four modulation units): ask for each once, summed.
      if missing.contains(where: { $0.0.componentSubType == d.componentSubType }) { continue }
      let total = needed.filter { $0.0.componentSubType == d.componentSubType }.reduce(0) { $0 + $1.1 }
      let short = total - count(d)
      if short > 0 { missing.append((d, short)) }
    }
    if missing.isEmpty { done(); return }
    queue.async {
      for (d, n) in missing {
        for _ in 0..<n {
          guard let unit = instantiate(d) else { break }
          lock.lock()
          stock[d.componentSubType, default: []].append(unit)
          lock.unlock()
        }
      }
      DispatchQueue.main.async(execute: done)
    }
  }

  static func make(_ description: AudioComponentDescription) -> AVAudioUnit {
    if let unit = take(description) { return unit }
    if !Thread.isMainThread, let unit = instantiate(description) { return unit }
    NSLog("Tinpan: no Audio Unit (%@) was ready, so the old way of making one is used", label(description))
    return AVAudioUnitEffect(audioComponentDescription: description)
  }
}

/// Where a unit of the app's own pulls its input. AVAudioEngine refuses a pull into buffers the unit
/// supplies (every render failed with -50, paramErr, so a track with one of these units was silent), and
/// accepts one whose data pointers are left empty for it to fill: modules/song-audio/check runs each unit
/// in an engine and fails on silence. The unit's own buffer is only tried when that pull fails, for a
/// host that wants the memory given. Everything is made when the unit is allocated, so the render thread
/// never allocates.
final class PulledInput {
  private var buffer: AVAudioPCMBuffer?
  private var own: [UnsafeMutableRawPointer?] = []
  private var capacity: AUAudioFrameCount = 0

  func allocate(format: AVAudioFormat, frames: AUAudioFrameCount) {
    buffer = AVAudioPCMBuffer(pcmFormat: format, frameCapacity: frames)
    capacity = frames
    own = buffer.map { b in UnsafeMutableAudioBufferListPointer(b.mutableAudioBufferList).map { $0.mData } } ?? []
  }

  func release() {
    buffer = nil
    own = []
    capacity = 0
  }

  /// Why the last render failed, for modules/song-audio/check: 1 no input connected, 2 not allocated or
  /// too many frames, else the status pulling the input gave. 0 once one succeeds.
  private(set) var failure: Int32 = 0
  /// What the first pull of the last render gave (the one the engine fills), for the same check.
  private(set) var firstPull: Int32 = 0

  /// One render of a unit of the app's own: pulls the input, points the output at it when the host gives
  /// no buffers of its own, and calls `process` with both.
  func render(frames: AUAudioFrameCount, timestamp: UnsafePointer<AudioTimeStamp>, output: UnsafeMutablePointer<AudioBufferList>, pullInput: AURenderPullInputBlock?, process: (UnsafeMutableAudioBufferListPointer, UnsafeMutableAudioBufferListPointer) -> Void) -> AUAudioUnitStatus {
    guard let pull = pullInput else { failure = 1; return kAudioUnitErr_NoConnection }
    guard let input = prepare(frames: frames, own: false) else { failure = 2; return kAudioUnitErr_TooManyFramesToProcess }
    var flags = AudioUnitRenderActionFlags()
    var status = pull(&flags, timestamp, frames, 0, input)
    firstPull = status
    if status != noErr {
      flags = AudioUnitRenderActionFlags()
      _ = prepare(frames: frames, own: true)
      status = pull(&flags, timestamp, frames, 0, input)
    }
    if status != noErr { failure = status; return status }
    let from = UnsafeMutableAudioBufferListPointer(input)
    let to = UnsafeMutableAudioBufferListPointer(output)
    // In place when the host gives no buffers of its own.
    for i in 0..<min(from.count, to.count) where to[i].mData == nil {
      to[i].mData = from[i].mData
      to[i].mDataByteSize = from[i].mDataByteSize
    }
    process(from, to)
    failure = 0
    return noErr
  }

  /// The buffer list to pull into, its data pointers empty for the host to fill, or this buffer's own.
  private func prepare(frames: AUAudioFrameCount, own useOwn: Bool) -> UnsafeMutablePointer<AudioBufferList>? {
    guard let buffer = buffer, frames <= capacity else { return nil }
    let list = UnsafeMutableAudioBufferListPointer(buffer.mutableAudioBufferList)
    for i in 0..<list.count {
      list[i].mData = useOwn && i < own.count ? own[i] : nil
      list[i].mDataByteSize = frames * UInt32(MemoryLayout<Float>.size)
    }
    return buffer.mutableAudioBufferList
  }
}

/// src/core/deess.ts `deEss`, sample by sample on the render thread: a high-pass per channel, followers
/// of the whole and of the highs shared by every channel, and the highs turned down by `gain`.
final class DeEsserKernel {
  private var on = false
  private var frequency = 6000.0
  private var threshold = -10.5
  private var range = 6.5
  private var ratio = 4.0
  private var attack = 0.001
  private var release = 0.06

  private var rate = 48000.0
  private var channels = 0
  /// x1, x2, y1, y2 for each channel.
  private var state = UnsafeMutablePointer<Double>.allocate(capacity: 4 * 8)
  private var highs = UnsafeMutablePointer<Double>.allocate(capacity: 8)
  /// Each channel's samples in and out for the render under way.
  private var from = UnsafeMutablePointer<UnsafeMutablePointer<Float>>.allocate(capacity: 8)
  private var to = UnsafeMutablePointer<UnsafeMutablePointer<Float>>.allocate(capacity: 8)
  private var wholeLevel = 0.0
  private var highLevel = 0.0
  private var gain = 1.0
  /// The filter and followers as worked out for `frequency`, `attack` and `release` at `rate`.
  private var b0 = 0.0, b1 = 0.0, b2 = 0.0, a1 = 0.0, a2 = 0.0
  private var rise = 0.0, fall = 0.0
  private var workedOut = false

  deinit {
    state.deallocate()
    highs.deallocate()
    from.deallocate()
    to.deallocate()
  }

  func set(_ p: DeEsserUnit.Param, _ value: Double) {
    switch p {
    case .on: on = value >= 0.5
    case .frequency: frequency = value
    case .threshold: threshold = value
    case .range: range = value
    case .ratio: ratio = max(1, value)
    case .attack: attack = max(0.0001, value)
    case .release: release = max(0.005, value)
    }
    workedOut = false
  }

  func value(_ p: DeEsserUnit.Param) -> Double {
    switch p {
    case .on: return on ? 1 : 0
    case .frequency: return frequency
    case .threshold: return threshold
    case .range: return range
    case .ratio: return ratio
    case .attack: return attack
    case .release: return release
    }
  }

  func prepare(rate: Double, channels: Int) {
    self.rate = rate
    self.channels = min(8, channels)
    state.initialize(repeating: 0, count: 4 * 8)
    highs.initialize(repeating: 0, count: 8)
    wholeLevel = 0
    highLevel = 0
    gain = 1
    workedOut = false
  }

  /// src/core/deess.ts `highPass`, and the followers' coefficients.
  private func workOut() {
    let f = min(frequency, rate * 0.45)
    let w = 2 * Double.pi * f / rate
    let cosw = cos(w)
    let alpha = sin(w) / (2 * 0.5.squareRoot())
    let a0 = 1 + alpha
    b0 = (1 + cosw) / 2 / a0
    b1 = -(1 + cosw) / a0
    b2 = (1 + cosw) / 2 / a0
    a1 = -2 * cosw / a0
    a2 = (1 - alpha) / a0
    rise = exp(-1 / (attack * rate))
    fall = exp(-1 / (release * rate))
    workedOut = true
  }

  func process(_ input: UnsafeMutableAudioBufferListPointer, _ output: UnsafeMutableAudioBufferListPointer, frames: Int) {
    let count = min(channels, input.count, output.count)
    for ch in 0..<count {
      guard let i = input[ch].mData?.assumingMemoryBound(to: Float.self), let o = output[ch].mData?.assumingMemoryBound(to: Float.self) else { return }
      from[ch] = i
      to[ch] = o
    }
    if !on {
      for ch in 0..<count where from[ch] != to[ch] { to[ch].update(from: from[ch], count: frames) }
      // Settled, so turning it on later starts from silence, as `deEss` does.
      if gain != 1 || wholeLevel != 0 {
        state.update(repeating: 0, count: 4 * 8)
        wholeLevel = 0
        highLevel = 0
        gain = 1
      }
      return
    }
    if !workedOut { workOut() }
    let floor = pow(10, -60.0 / 20)
    let slope = 1 - 1 / ratio
    for n in 0..<frames {
      var peakWhole = 0.0
      var peakHigh = 0.0
      for ch in 0..<count {
        let x = Double(from[ch][n])
        let s = state + 4 * ch
        let y = b0 * x + b1 * s[0] + b2 * s[1] - a1 * s[2] - a2 * s[3]
        s[1] = s[0]
        s[0] = x
        s[3] = s[2]
        s[2] = y
        highs[ch] = y
        peakWhole = max(peakWhole, abs(x))
        peakHigh = max(peakHigh, abs(y))
      }
      wholeLevel = peakWhole > wholeLevel ? rise * wholeLevel + (1 - rise) * peakWhole : fall * wholeLevel + (1 - fall) * peakWhole
      highLevel = peakHigh > highLevel ? rise * highLevel + (1 - rise) * peakHigh : fall * highLevel + (1 - fall) * peakHigh
      var target = 1.0
      if wholeLevel > floor && highLevel > 0 {
        let over = 20 * log10(highLevel / wholeLevel) - threshold
        if over > 0 { target = pow(10, -min(range, over * slope) / 20) }
      }
      gain = target < gain ? rise * gain + (1 - rise) * target : fall * gain + (1 - fall) * target
      for ch in 0..<count {
        to[ch][n] = Float(Double(from[ch][n]) - (1 - gain) * highs[ch])
      }
    }
  }
}
