import AVFoundation

// Temporary: measures how Apple's mixer pans stereo and how it and the EQ follow a value that changes, for issues 457 and 458.
let rate = 48000.0
let stereo = AVAudioFormat(standardFormatWithSampleRate: rate, channels: 2)!
func f(_ x: Double, _ digits: Int = 5) -> String { String(format: "%.\(digits)f", x) }

func signal(_ make: @escaping (Int) -> (Double, Double)) -> AVAudioSourceNode {
  var n = 0
  return AVAudioSourceNode(format: stereo) { _, _, frames, list in
    let b = UnsafeMutableAudioBufferListPointer(list)
    for i in 0..<Int(frames) {
      let (l, r) = make(n)
      n += 1
      b[0].mData!.assumingMemoryBound(to: Float.self)[i] = Float(l)
      b[1].mData!.assumingMemoryBound(to: Float.self)[i] = Float(r)
    }
    return noErr
  }
}

struct Track { let engine: AVAudioEngine; let trim: AVAudioUnitEQ; let output: AVAudioMixerNode; let destination: AVAudioMixerNode; let send: AVAudioMixerNode; let filter: AVAudioUnitEQ }
/// The end of a track's chain as the app wires it: source, filter, trim, output, then to the mix and two sends at once.
func track(_ source: AVAudioSourceNode, frames: AVAudioFrameCount = 4096) throws -> Track {
  let engine = AVAudioEngine()
  try engine.enableManualRenderingMode(.offline, format: stereo, maximumFrameCount: frames)
  let input = AVAudioMixerNode(), trim = AVAudioUnitEQ(numberOfBands: 1), output = AVAudioMixerNode(), destination = AVAudioMixerNode(), send = AVAudioMixerNode(), echoSend = AVAudioMixerNode()
  let filter = AVAudioUnitEQ(numberOfBands: 1)
  filter.bands[0].filterType = .resonantLowPass
  filter.bands[0].bypass = false
  filter.bypass = true
  trim.bands[0].bypass = true
  trim.bypass = false
  for node in [source, input, filter, trim, output, destination, send, echoSend] as [AVAudioNode] { engine.attach(node) }
  engine.connect(source, to: input, format: stereo)
  engine.connect(input, to: filter, format: stereo)
  engine.connect(filter, to: trim, format: stereo)
  engine.connect(trim, to: output, format: stereo)
  engine.connect(output, to: [AVAudioConnectionPoint(node: destination, bus: 0), AVAudioConnectionPoint(node: send, bus: 0), AVAudioConnectionPoint(node: echoSend, bus: 0)], fromBus: 0, format: stereo)
  engine.connect(send, to: engine.mainMixerNode, fromBus: 0, toBus: 1, format: stereo)
  engine.connect(echoSend, to: engine.mainMixerNode, fromBus: 0, toBus: 2, format: stereo)
  engine.connect(destination, to: engine.mainMixerNode, fromBus: 0, toBus: 0, format: stereo)
  send.outputVolume = 0
  echoSend.outputVolume = 0
  try engine.start()
  return Track(engine: engine, trim: trim, output: output, destination: destination, send: send, filter: filter)
}
func pull(_ t: Track, _ frames: Int, piece: Int, before: (Int) -> Void = { _ in }) throws -> ([Double], [Double]) {
  let buffer = AVAudioPCMBuffer(pcmFormat: t.engine.manualRenderingFormat, frameCapacity: 4096)!
  var l: [Double] = [], r: [Double] = []
  while l.count < frames {
    before(l.count)
    _ = try t.engine.renderOffline(AVAudioFrameCount(min(piece, frames - l.count)), to: buffer)
    for n in 0..<Int(buffer.frameLength) { l.append(Double(buffer.floatChannelData![0][n])); r.append(Double(buffer.floatChannelData![1][n])) }
  }
  return (l, r)
}

func pans() throws {
  print("== PAN: what reaches left and right of a level only on the left, only on the right, and on both")
  for p in [-1.0, -0.75, -0.5, -0.25, 0, 0.25, 0.5, 0.75, 1] {
    var line = "pan \(f(p, 2)):"
    for (name, level) in [("L", (0.5, 0.0)), ("R", (0.0, 0.5)), ("both", (0.5, 0.5))] {
      let t = try track(signal { _ in level })
      t.output.pan = Float(p)
      _ = try pull(t, 9600, piece: 480)
      let (l, r) = try pull(t, 480, piece: 480)
      line += "  \(name) -> \(f(l[400] / 0.5, 4)) \(f(r[400] / 0.5, 4))"
      t.engine.stop()
    }
    print(line)
  }
  let t = try track(signal { _ in (0.5, 0.0) })
  t.output.pan = 1; t.send.outputVolume = 1; t.destination.outputVolume = 0
  _ = try pull(t, 9600, piece: 480)
  let (l, r) = try pull(t, 480, piece: 480)
  print("through the send, pan 1, L only: \(f(l[400] / 0.5, 4)) \(f(r[400] / 0.5, 4))")
}

/// Where a value set at once between two pieces is heard: the largest step between samples and how long it takes.
func steps() throws {
  print("== STEP: a value changed at once from one piece to the next, on a steady 0.5")
  let changes: [(String, (Track) -> Void)] = [
    ("outputVolume 1 to 0.5", { $0.output.outputVolume = 0.5 }),
    ("outputVolume 1 to 0.99", { $0.output.outputVolume = 0.99 }),
    ("trim globalGain 0 to 6 dB", { $0.trim.globalGain = 6 }),
    ("trim globalGain 0 to -96 dB", { $0.trim.globalGain = -96 }),
    ("pan 0 to 0.5", { $0.output.pan = 0.5 }),
    ("send 0 to 0.5", { $0.send.outputVolume = 0.5 }),
  ]
  for piece in [480, 1024] {
    for (name, change) in changes {
      let t = try track(signal { _ in (0.5, 0.5) })
      _ = try pull(t, 9600, piece: piece)
      let (before, _) = try pull(t, piece, piece: piece)
      change(t)
      let (after, _) = try pull(t, 9600, piece: piece)
      let all = [before.last!] + after
      var worst = 0.0, last = 0
      for n in 1..<all.count { let d = abs(all[n] - all[n - 1]); worst = max(worst, d); if d > 1e-7 { last = n } }
      print("piece \(piece), \(name): \(f(before.last!)) to \(f(after.last!)); largest step \(f(worst, 6)); settled after \(last) samples; first \((1...6).map { f(all[$0]) }.joined(separator: " "))")
      t.engine.stop()
    }
  }
}

/// A volume line from 0 to -30 dB over a tenth of a second, followed every 10 ms as the app does.
func lines() throws {
  print("== LINE: 0 to -30 dB over 0.1 s on a steady 0.5, set every piece")
  for piece in [480, 64] {
    let t = try track(signal { _ in (0.5, 0.5) })
    _ = try pull(t, 9600, piece: piece)
    let (l, _) = try pull(t, 9600, piece: piece) { done in t.output.outputVolume = Float(pow(10, -30 * min(1, Double(done) / 4800) / 20)) }
    var worst = 0.0, off = 0.0
    for n in 1..<l.count { worst = max(worst, abs(l[n] - l[n - 1])); off = max(off, abs(l[n] - 0.5 * pow(10, -30 * min(1, Double(n) / 4800) / 20))) }
    print("piece \(piece): largest step \(f(worst, 6)) (a smooth line's is 0.000360); furthest from the line \(f(off)); around a change: \((476..<486).map { f(l[$0]) }.joined(separator: " "))")
    t.engine.stop()
  }
}

/// What's left above 4 kHz: the steps' own sound, since the tone under them is low.
func above4k(_ x: [Double]) -> Double {
  var y = x
  for _ in 0..<4 {
    let w = 2 * Double.pi * 4000 / rate, a = sin(w) / (2 * 0.7071), c = cos(w)
    let b0 = (1 + c) / 2, b1 = -(1 + c), b2 = (1 + c) / 2, a0 = 1 + a, a1 = -2 * c, a2 = 1 - a
    var x1 = 0.0, x2 = 0.0, y1 = 0.0, y2 = 0.0
    for n in 0..<y.count {
      let v = (b0 * y[n] + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2) / a0
      x2 = x1; x1 = y[n]; y2 = y1; y1 = v; y[n] = v
    }
  }
  var sum = 0.0, most = 0.0
  for v in y.dropFirst(4800) { sum += v * v; most = max(most, abs(v)) }
  return 20 * log10(max(1e-9, (sum / Double(max(1, y.count - 4800))).squareRoot()))
}

func sounds() throws {
  print("== SOUND: a 220 Hz tone at 0.5 while something moves; what's above 4 kHz, in dB (lower is cleaner)")
  let tone: (Int) -> (Double, Double) = { n in let s = 0.5 * sin(2 * Double.pi * 220 * Double(n) / rate); return (s, s) }
  func run(_ name: String, _ piece: Int, _ set: @escaping (Track, Double) -> Void, start: (Track) -> Void = { _ in }) throws {
    let t = try track(signal(tone))
    start(t); set(t, 0)
    _ = try pull(t, 9600, piece: piece)
    let (l, _) = try pull(t, 96000, piece: piece) { done in set(t, Double(done) / rate) }
    print("\(name), every \(piece) samples: \(f(above4k(l), 1)) dB")
    t.engine.stop()
  }
  let filterOn: (Track) -> Void = { $0.filter.bypass = false; $0.filter.bands[0].bandwidth = 0.5 }
  let sweep: (Double) -> Double = { t in 200 * pow(20, 0.5 + 0.5 * cos(2 * Double.pi * t / 0.5)) }
  for piece in [480, 1024, 64, 16] {
    try run("nothing moving", piece, { _, _ in })
    try run("volume up and down 12 dB twice a second", piece, { t, s in t.output.outputVolume = Float(pow(10, (-6 + 6 * cos(4 * Double.pi * s)) / 20)) })
    try run("volume down 40 dB in 50 ms, over and over", piece, { t, s in t.output.outputVolume = Float(pow(10, -40 * fmod(s, 0.05) / 0.05 / 20)) })
    try run("trim up and down 12 dB twice a second", piece, { t, s in t.trim.globalGain = Float(6 - 6 * cos(4 * Double.pi * s)) })
    try run("pan side to side twice a second", piece, { t, s in t.output.pan = Float(sin(4 * Double.pi * s)) })
    try run("filter still at 4 kHz", piece, { t, _ in t.filter.bands[0].frequency = 4000 }, start: filterOn)
    try run("filter sweeping 200 Hz to 4 kHz twice a second", piece, { t, s in t.filter.bands[0].frequency = Float(sweep(s)) }, start: filterOn)
  }
}

/// Whether Apple's units take a ramp (`scheduleParameterBlock`), and what it leaves.
func ramps() throws {
  print("== RAMPS: the parameters, and a ramp over each piece")
  let t = try track(signal { _ in (0.5, 0.5) })
  for (name, au) in [("mixer", t.output.auAudioUnit), ("eq", t.filter.auAudioUnit)] {
    for p in (au.parameterTree?.allParameters ?? []).prefix(24) {
      print("\(name) \(p.address) \(p.identifier) \(p.displayName) \(p.minValue)...\(p.maxValue) now \(p.value) ramps \(p.flags.contains(.flag_CanRamp))")
    }
    print("\(name): \(au.parameterTree?.allParameters.count ?? -1) parameters")
  }
  t.engine.stop()
  func ramped(_ name: String, _ unit: @escaping (Track) -> AUAudioUnit, _ find: (AUParameter) -> Bool, _ value: @escaping (Double) -> Double, start: (Track) -> Void) throws {
    let t = try track(signal { n in let s = 0.5 * sin(2 * Double.pi * 220 * Double(n) / rate); return (s, s) })
    start(t)
    guard let p = unit(t).parameterTree?.allParameters.first(where: find) else { print("\(name): no such parameter"); return }
    let block = unit(t).scheduleParameterBlock
    p.value = AUValue(value(0))
    _ = try pull(t, 9600, piece: 480)
    let (l, _) = try pull(t, 96000, piece: 480) { done in block(AUEventSampleTimeImmediate, 480, p.address, AUValue(value(Double(done + 480) / rate))) }
    let peak = l.map { abs($0) }.max() ?? 0
    print("\(name), a 480 sample ramp each 480: above 4 kHz \(f(above4k(l), 1)) dB, peak \(f(peak, 3)), value after \(p.value)")
    t.engine.stop()
  }
  try ramped("eq frequency", { $0.filter.auAudioUnit }, { $0.maxValue > 10000 && $0.value > 20 }, { 200 * pow(20, 0.5 + 0.5 * cos(2 * Double.pi * $0 / 0.5)) }, start: { $0.filter.bypass = false; $0.filter.bands[0].bandwidth = 0.5; $0.filter.bands[0].frequency = 4000 })
}

for (name, run) in [("pans", pans), ("steps", steps), ("lines", lines), ("sounds", sounds), ("ramps", ramps)] as [(String, () throws -> Void)] {
  do { try run() } catch { print("\(name) failed: \(error)") }
}
