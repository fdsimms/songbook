import AVFoundation

// Temporary: whether the amount of Apple's echo, distortion and reverb can be moved without a step (issue 458), and how each blends its two sounds.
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

/// The amount at `n` samples: up and down over 0 to 50% twice a second.
func amount(_ n: Int) -> Double { 25 - 25 * cos(4 * Double.pi * Double(n) / rate) }

for a in apples {
  let unit = a.make()
  let p = unit.auAudioUnit.parameterTree?.parameter(withID: a.mix, scope: kAudioUnitScope_Global, element: 0)
  print("\(a.name): amount \(p?.identifier ?? "none") \(p?.displayName ?? "") \(p?.minValue ?? -1) to \(p?.maxValue ?? -1), can ramp \(p?.flags.contains(.flag_CanRamp) ?? false)")
  let ways: [(String, (AVAudioUnitEffect, Int) -> Void)] = [
    ("set at once", { u, n in setMix(u, a, amount(n)) }),
    ("scheduleParameterBlock ramp", { u, n in
      guard let p = u.auAudioUnit.parameterTree?.parameter(withID: a.mix, scope: kAudioUnitScope_Global, element: 0) else { return }
      u.auAudioUnit.scheduleParameterBlock(AUEventSampleTimeImmediate, 480, p.address, AUValue(amount(n + 480)))
    }),
    ("AudioUnitScheduleParameters ramp", { u, n in
      var event = AudioUnitParameterEvent()
      event.scope = kAudioUnitScope_Global
      event.element = 0
      event.parameter = a.mix
      event.eventType = AUParameterEventType(rawValue: 2)!
      event.eventValues.ramp.startBufferOffset = 0
      event.eventValues.ramp.durationInFrames = 480
      event.eventValues.ramp.startValue = AudioUnitParameterValue(amount(n))
      event.eventValues.ramp.endValue = AudioUnitParameterValue(amount(n + 480))
      let status = AudioUnitScheduleParameters(u.audioUnit, &event, 1)
      if status != noErr && n == 0 { print("  refused: \(status)") }
    }),
    ("30 of them 16 samples apart", { u, n in
      for k in 0..<30 {
        var event = AudioUnitParameterEvent()
        event.scope = kAudioUnitScope_Global
        event.element = 0
        event.parameter = a.mix
        event.eventType = AUParameterEventType(rawValue: 1)!
        event.eventValues.immediate.bufferOffset = UInt32(k * 16)
        event.eventValues.immediate.value = AudioUnitParameterValue(amount(n + k * 16))
        let status = AudioUnitScheduleParameters(u.audioUnit, &event, 1)
        if status != noErr && n == 0 && k == 0 { print("  refused: \(status)") }
      }
    }),
    ("AudioUnitSetParameter with an offset, 16 samples apart", { u, n in
      for k in 0..<30 { AudioUnitSetParameter(u.audioUnit, a.mix, kAudioUnitScope_Global, 0, AudioUnitParameterValue(amount(n + k * 16)), UInt32(k * 16)) }
    }),
  ]
  for (name, move) in ways {
    do {
      let unit = a.make()
      setMix(unit, a, 0)
      let out = try play(unit, piece: 480, sound: tone) { n in move(unit, n) }
      print("  \(name): \(f(above4k(out))) dB above 4 kHz, level \(f(rms(out[48000...]), 4))")
    } catch { print("  \(name) failed: \(error)") }
  }
  // Slower, as a line over a section is: none to half over two seconds.
  do {
    let unit = a.make()
    let out = try play(unit, piece: 480, sound: tone) { n in setMix(unit, a, 25 * Double(n) / rate) }
    print("  none to half over 2 s, set at once each time: \(f(above4k(out))) dB above 4 kHz")
  } catch { print("  slow failed: \(error)") }
  // How it blends: the sound at an amount is dry times one gain and wet times another. Both found by least squares from noise.
  do {
    let wetUnit = a.make()
    setMix(wetUnit, a, 100)
    let wet = try play(wetUnit, piece: 480, seconds: 1, sound: noise) { _ in }
    let dry = (0..<wet.count).map(noise)
    var line = "  blends as dry and wet:"
    for percent in [0.0, 10, 25, 50, 75, 90, 100] {
      let unit = a.make()
      setMix(unit, a, percent)
      let out = try play(unit, piece: 480, seconds: 1, sound: noise) { _ in }
      var dd = 0.0, dw = 0.0, ww = 0.0, od = 0.0, ow = 0.0
      for n in 14400..<48000 { dd += dry[n] * dry[n]; dw += dry[n] * wet[n]; ww += wet[n] * wet[n]; od += out[n] * dry[n]; ow += out[n] * wet[n] }
      let det = dd * ww - dw * dw
      let g = (od * ww - ow * dw) / det, h = (ow * dd - od * dw) / det
      let left = (14400..<48000).map { out[$0] - g * dry[$0] - h * wet[$0] }
      line += " \(Int(percent))%: \(f(g, 4)) \(f(h, 4)) (left over \(f(20 * log10(max(1e-9, rms(left[...]))))) dB)"
    }
    print(line)
  } catch { print("  blend failed: \(error)") }
}
