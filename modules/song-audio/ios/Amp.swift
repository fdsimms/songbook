import AVFoundation

/// A guitar amp and its speaker: an Audio Unit of the app's own, since iOS comes with none. It's in a track's chain (a
/// step `rewire` places like any effect) and in the Guitar tab's. What a setting sounds like is src/core/amp.ts
/// (`nativeAmp`, through `nativeEffects`), and `AmpKernel.process` runs its `amplify` sample for sample, which is where
/// it's tested. Change one, change the other.
///
/// Built like `SaturationUnit`, and made with `OwnUnits.make`.
final class AmpUnit: AUAudioUnit {
  static let componentDescription = AudioComponentDescription(
    componentType: kAudioUnitType_Effect,
    componentSubType: PluginHost.code("ampl"),
    componentManufacturer: PluginHost.code("Tinp"),
    componentFlags: 0,
    componentFlagsMask: 0
  )

  private static let registered: Void = {
    AUAudioUnit.registerSubclass(AmpUnit.self, as: componentDescription, name: "Tinpan: Amp", version: 1)
  }()

  /// A new amp, off, to attach to an engine.
  static func make() -> AVAudioUnit {
    _ = registered
    return OwnUnits.make(componentDescription)
  }

  /// Sets an amp made by `make`: on or off, and its numbers in the order of `Value`. A list of another length, which
  /// only a mismatch with src/core/amp.ts could send, leaves the sound as it is.
  static func set(_ node: AVAudioUnit, on: Bool, values: [Double]) {
    guard let tree = node.auAudioUnit.parameterTree else { return }
    if values.count == Value.allCases.count {
      for (i, v) in values.enumerated() where v.isFinite { tree.parameter(withAddress: firstValue + AUParameterAddress(i))?.value = AUValue(v) }
    }
    tree.parameter(withAddress: onAddress)?.value = on ? 1 : 0
  }

  /// The numbers the sound is made from: src/core/amp.ts `AMP_VALUES`, in its order (tests/core/amp.test.ts reads this list).
  enum Value: Int, CaseIterable {
    case tightAt, tightQ
    case focusAt, focusDb, focusQ
    case firstDb, firstBias
    case coupleAt, smoothAt
    case secondDb, secondBias
    case bassAt, bassDb
    case midAt, midDb, midQ
    case trebleAt, trebleDb
    case powerDb
    case cabLowAt, cabLowQ
    case thumpAt, thumpDb, thumpQ
    case dipAt, dipDb, dipQ
    case biteAt, biteDb, biteQ
    case topAt, topQ1, topQ2
    case out
  }

  /// Parameter addresses: the switch, then each `Value` after it.
  private static let onAddress: AUParameterAddress = 0
  private static let firstValue: AUParameterAddress = 1

  private let kernel = AmpKernel()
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
    func param(_ identifier: String, _ address: AUParameterAddress, _ min: AUValue, _ max: AUValue, _ unit: AudioUnitParameterUnit) -> AUParameter {
      AUParameterTree.createParameter(withIdentifier: identifier, name: identifier, address: address, min: min, max: max, unit: unit, unitName: nil, flags: [.flag_IsReadable, .flag_IsWritable], valueStrings: nil, dependentParameters: nil)
    }
    var all = [param("on", Self.onAddress, 0, 1, .boolean)]
    for v in Value.allCases { all.append(param("\(v)", Self.firstValue + AUParameterAddress(v.rawValue), -200, 24000, .generic)) }
    tree = AUParameterTree.createTree(withChildren: all)
    let kernel = self.kernel
    let on = Self.onAddress
    let first = Self.firstValue
    tree.implementorValueObserver = { parameter, value in
      if parameter.address == on { kernel.turn(on: value >= 0.5) } else { kernel.set(Int(parameter.address - first), Double(value)) }
    }
    tree.implementorValueProvider = { parameter in
      if parameter.address == on { return kernel.isOn ? 1 : 0 }
      return AUValue(kernel.value(Int(parameter.address - first)))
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

  /// The delay oversampling adds (src/core/amp.ts `AMP_DELAY`), so a host can make up for it.
  override var latency: TimeInterval { Double(AmpKernel.delay) / outputBus.format.sampleRate }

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

/// src/core/amp.ts `amplify`, sample by sample on the render thread: a high-pass and a push in front, up to four times the
/// rate, the first curve, a high-pass and a low-pass, the second curve, the tone knobs, the power stage, back down to
/// the track's rate, then the speaker. Turning a knob moves its numbers over about 10 ms, `block` samples at a time, so
/// it doesn't crackle; held still, it's exactly `amplify`. The histories are rings written twice over (at `p` and
/// `p + size`), so the newest-first run the filters read is always one stretch of memory.
final class AmpKernel {
  static let most = 8
  /// src/core/amp.ts `AMP_OVER` and `AMP_TAPS`, worked out the same way.
  static let over = 4
  static let taps: [Double] = {
    let count = 97
    let middle = (count - 1) / 2
    let span = Double(count - 1)
    var taps = (0..<count).map { j -> Double in
      let k = Double(j - middle) / Double(over)
      let turn = 2 * Double.pi * Double(j) / span
      let w = 0.42 - 0.5 * cos(turn) + 0.08 * cos(2 * turn)
      return (k == 0 ? 1 : sin(Double.pi * k) / (Double.pi * k)) * w
    }
    var sums = [Double](repeating: 0, count: over)
    for j in 0..<count { sums[j % over] += taps[j] }
    for j in 0..<count { taps[j] /= sums[j % over] * Double(over) }
    return taps
  }()
  /// src/core/amp.ts `AMP_DELAY`: samples late at the track's own rate.
  static let delay = (taps.count - 1) / over
  /// How many samples in the filter going up reads, and going down.
  private static let inSize = (taps.count + over - 1) / over
  private static let upSize = taps.count
  /// How often the filters are worked out again while a knob moves, in samples.
  private static let block = 16
  private static let valueCount = AmpUnit.Value.allCases.count
  /// The filters in the order `amplify` runs them: two in front, three for tone, six for the speaker. Each has five
  /// numbers, and two samples of memory a channel.
  private static let front = 0..<2
  private static let tone = 2..<5
  private static let cab = 5..<11
  private static let filterCount = 11

  private var on = false
  private var rate = 48000.0
  /// How much of the way to a knob's new place is left after `block` samples.
  private var glide = 0.0
  /// What the numbers are set to, and where they are on the way there.
  private let target = UnsafeMutablePointer<Double>.allocate(capacity: valueCount)
  private let now = UnsafeMutablePointer<Double>.allocate(capacity: valueCount)
  private let c = UnsafeMutablePointer<Double>.allocate(capacity: filterCount * 5)
  private let z = UnsafeMutablePointer<Double>.allocate(capacity: most * filterCount * 2)
  /// Worked out from `now` with the filters (`work`).
  private var first = 1.0
  private var second = 1.0
  private var power = 1.0
  private var couple = 0.0
  private var smooth = 0.0
  /// What the high-pass and low-pass between the stages hold, for each channel.
  private let slow = UnsafeMutablePointer<Double>.allocate(capacity: most)
  private let soft = UnsafeMutablePointer<Double>.allocate(capacity: most)
  /// The taps, where the render thread reads them without touching Swift's array.
  private let h = UnsafeMutablePointer<Double>.allocate(capacity: taps.count)
  /// Each channel's latest samples in (`inSize`) and at four times the rate (`upSize`), each ring written twice over,
  /// and where its newest sample is.
  private let ins = UnsafeMutablePointer<Double>.allocate(capacity: most * 2 * inSize)
  private let ups = UnsafeMutablePointer<Double>.allocate(capacity: most * 2 * upSize)
  private let inAt = UnsafeMutablePointer<Int>.allocate(capacity: most)
  private let upAt = UnsafeMutablePointer<Int>.allocate(capacity: most)
  /// Whether the histories were cleared since the amp was last on, so off costs nothing.
  private var cleared = true

  init() {
    target.initialize(repeating: 0, count: Self.valueCount)
    now.initialize(repeating: 0, count: Self.valueCount)
    c.initialize(repeating: 0, count: Self.filterCount * 5)
    z.initialize(repeating: 0, count: Self.most * Self.filterCount * 2)
    slow.initialize(repeating: 0, count: Self.most)
    soft.initialize(repeating: 0, count: Self.most)
    h.initialize(from: Self.taps, count: Self.taps.count)
    ins.initialize(repeating: 0, count: Self.most * 2 * Self.inSize)
    ups.initialize(repeating: 0, count: Self.most * 2 * Self.upSize)
    inAt.initialize(repeating: 0, count: Self.most)
    upAt.initialize(repeating: 0, count: Self.most)
    prepare(rate: rate)
  }

  deinit {
    target.deallocate()
    now.deallocate()
    c.deallocate()
    z.deallocate()
    slow.deallocate()
    soft.deallocate()
    h.deallocate()
    ins.deallocate()
    ups.deallocate()
    inAt.deallocate()
    upAt.deallocate()
  }

  /// Clears every channel's histories, as when the amp is off or the format changes.
  private func clear() {
    z.update(repeating: 0, count: Self.most * Self.filterCount * 2)
    slow.update(repeating: 0, count: Self.most)
    soft.update(repeating: 0, count: Self.most)
    ins.update(repeating: 0, count: Self.most * 2 * Self.inSize)
    ups.update(repeating: 0, count: Self.most * 2 * Self.upSize)
    inAt.update(repeating: 0, count: Self.most)
    upAt.update(repeating: 0, count: Self.most)
  }

  func prepare(rate: Double) {
    self.rate = rate
    glide = exp(-Double(Self.block) / (0.01 * rate))
    now.update(from: target, count: Self.valueCount)
    work()
    clear()
  }

  var isOn: Bool { on }
  func turn(on: Bool) { self.on = on }

  func set(_ i: Int, _ value: Double) {
    if i >= 0, i < Self.valueCount { target[i] = value }
  }

  func value(_ i: Int) -> Double { i >= 0 && i < Self.valueCount ? target[i] : 0 }

  private func at(_ v: AmpUnit.Value) -> Double { now[v.rawValue] }

  /// A filter's five numbers, with a0 divided out (src/core/amp.ts `Coefficients`).
  private func put(_ filter: Int, _ b0: Double, _ b1: Double, _ b2: Double, _ a0: Double, _ a1: Double, _ a2: Double) {
    let to = c + filter * 5
    to[0] = b0 / a0
    to[1] = b1 / a0
    to[2] = b2 / a0
    to[3] = a1 / a0
    to[4] = a2 / a0
  }

  private func angle(_ hz: Double, _ rate: Double) -> Double { 2 * Double.pi * min(max(hz, 1), rate * 0.45) / rate }

  private func highPass(_ filter: Int, _ hz: Double, _ q: Double, _ rate: Double) {
    let w = angle(hz, rate)
    let alpha = sin(w) / (2 * max(q, 0.01))
    let cs = cos(w)
    put(filter, (1 + cs) / 2, -(1 + cs), (1 + cs) / 2, 1 + alpha, -2 * cs, 1 - alpha)
  }

  private func lowPass(_ filter: Int, _ hz: Double, _ q: Double, _ rate: Double) {
    let w = angle(hz, rate)
    let alpha = sin(w) / (2 * max(q, 0.01))
    let cs = cos(w)
    put(filter, (1 - cs) / 2, 1 - cs, (1 - cs) / 2, 1 + alpha, -2 * cs, 1 - alpha)
  }

  private func peak(_ filter: Int, _ hz: Double, _ db: Double, _ q: Double, _ rate: Double) {
    let w = angle(hz, rate)
    let alpha = sin(w) / (2 * max(q, 0.01))
    let cs = cos(w)
    let a = pow(10, db / 40)
    put(filter, 1 + alpha * a, -2 * cs, 1 - alpha * a, 1 + alpha / a, -2 * cs, 1 - alpha / a)
  }

  private func shelf(_ filter: Int, _ hz: Double, _ db: Double, _ rate: Double, low: Bool) {
    let w = angle(hz, rate)
    let sign: Double = low ? 1 : -1
    let cs = cos(w) * sign
    let a = pow(10, db / 40)
    let beta = 2 * a.squareRoot() * sin(w) * 0.5.squareRoot()
    let up = a + 1
    let down = a - 1
    let b0 = a * (up - down * cs + beta)
    let b1 = sign * 2 * a * (down - up * cs)
    let b2 = a * (up - down * cs - beta)
    let a0 = up + down * cs + beta
    let a1 = sign * -2 * (down + up * cs)
    let a2 = up + down * cs - beta
    put(filter, b0, b1, b2, a0, a1, a2)
  }

  /// Everything the sound is played with, from `now`.
  private func work() {
    let fast = rate * Double(Self.over)
    first = pow(10, at(.firstDb) / 20)
    second = pow(10, at(.secondDb) / 20)
    power = pow(10, at(.powerDb) / 20)
    couple = exp(-2 * Double.pi * at(.coupleAt) / fast)
    smooth = exp(-2 * Double.pi * at(.smoothAt) / fast)
    highPass(0, at(.tightAt), at(.tightQ), rate)
    peak(1, at(.focusAt), at(.focusDb), at(.focusQ), rate)
    shelf(2, at(.bassAt), at(.bassDb), fast, low: true)
    peak(3, at(.midAt), at(.midDb), at(.midQ), fast)
    shelf(4, at(.trebleAt), at(.trebleDb), fast, low: false)
    highPass(5, at(.cabLowAt), at(.cabLowQ), rate)
    peak(6, at(.thumpAt), at(.thumpDb), at(.thumpQ), rate)
    peak(7, at(.dipAt), at(.dipDb), at(.dipQ), rate)
    peak(8, at(.biteAt), at(.biteDb), at(.biteQ), rate)
    lowPass(9, at(.topAt), at(.topQ1), rate)
    lowPass(10, at(.topAt), at(.topQ2), rate)
  }

  /// Moves the numbers toward what they're set to by one block. False when they're all there.
  private func step() -> Bool {
    var moved = false
    for i in 0..<Self.valueCount where now[i] != target[i] {
      let next = target[i] + (now[i] - target[i]) * glide
      // Close enough that the rest is under what anyone could hear: there, so held still it's exact.
      now[i] = abs(next - target[i]) <= 1e-5 * max(1, abs(target[i])) ? target[i] : next
      moved = true
    }
    return moved
  }

  /// One filter's next sample (transposed direct form 2).
  @inline(__always)
  private func run(_ x: Double, _ c: UnsafeMutablePointer<Double>, _ z: UnsafeMutablePointer<Double>) -> Double {
    let y = c[0] * x + z[0]
    z[0] = c[1] * x - c[3] * y + z[1]
    z[1] = c[2] * x - c[4] * y
    return y
  }

  func process(_ input: UnsafeMutableAudioBufferListPointer, _ output: UnsafeMutableAudioBufferListPointer, frames: Int) {
    let count = min(input.count, output.count, Self.most)
    func channel(_ list: UnsafeMutableAudioBufferListPointer, _ ch: Int) -> UnsafeMutablePointer<Float>? {
      list[ch].mData?.assumingMemoryBound(to: Float.self)
    }
    guard on else {
      for ch in 0..<count {
        if let i = channel(input, ch), let o = channel(output, ch), i != o { o.update(from: i, count: frames) }
      }
      if !cleared {
        clear()
        cleared = true
      }
      return
    }
    if cleared {
      // Turned on: it starts where its knobs are.
      now.update(from: target, count: Self.valueCount)
      work()
      cleared = false
    }
    let taps = Self.taps.count
    let over = Self.over
    let inSize = Self.inSize
    let upSize = Self.upSize
    var from = 0
    while from < frames {
      let to = min(frames, from + Self.block)
      let outBefore = at(.out)
      if step() { work() }
      let outBy = (at(.out) - outBefore) / Double(to - from)
      let biasA = at(.firstBias)
      let biasB = at(.secondBias)
      let tA = tanh(biasA)
      let tB = tanh(biasB)
      let slopeA = 1 - tA * tA
      let slopeB = 1 - tB * tB
      for ch in 0..<count {
        guard let i = channel(input, ch), let o = channel(output, ch) else { continue }
        let inRing = ins + ch * 2 * inSize
        let upRing = ups + ch * 2 * upSize
        let zs = z + ch * Self.filterCount * 2
        var p = inAt[ch]
        var q = upAt[ch]
        var held = slow[ch]
        var softened = soft[ch]
        for n in from..<to {
          var x = Double(i[n])
          for f in Self.front { x = run(x, c + f * 5, zs + f * 2) }
          p -= 1
          if p < 0 { p += inSize }
          inRing[p] = x
          inRing[p + inSize] = x
          let xs = inRing + p
          var down = 0.0
          for phase in 0..<over {
            var up = 0.0
            var j = phase
            var back = 0
            while j < taps {
              up += h[j] * xs[back]
              j += over
              back += 1
            }
            var y = (tanh(first * Double(over) * up + biasA) - tA) / slopeA
            held = couple * held + (1 - couple) * y
            y -= held
            softened = smooth * softened + (1 - smooth) * y
            y = (tanh(second * softened + biasB) - tB) / slopeB
            for f in Self.tone { y = run(y, c + f * 5, zs + f * 2) }
            y = tanh(power * y)
            q -= 1
            if q < 0 { q += upSize }
            upRing[q] = y
            upRing[q + upSize] = y
            // The filter is read once the first of the four is in, which makes the delay a whole number of samples.
            if phase == 0 {
              let vs = upRing + q
              for k in 0..<taps { down += h[k] * vs[k] }
            }
          }
          for f in Self.cab { down = run(down, c + f * 5, zs + f * 2) }
          o[n] = Float((outBefore + outBy * Double(n - from + 1)) * down)
        }
        inAt[ch] = p
        upAt[ch] = q
        slow[ch] = held
        soft[ch] = softened
      }
      from = to
    }
  }
}
