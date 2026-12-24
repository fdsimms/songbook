import AVFoundation

// Temporary: measures whether the effects' amounts step as a line over the song moves them (issue 458), and what a clip's gain stage costs.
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

/// Two seconds of a low tone, or a steady level, through `unit`, with `move` called before each piece.
func play(_ unit: AVAudioUnit, piece: Int, tone: Bool = true, _ move: (Double) -> Void) throws -> [Double] {
  let engine = AVAudioEngine()
  try engine.enableManualRenderingMode(.offline, format: stereo, maximumFrameCount: 4096)
  var at = 0
  let source = AVAudioSourceNode(format: stereo) { _, _, count, list in
    for n in 0..<Int(count) {
      let s = tone ? 0.25 * sin(2 * Double.pi * 220 * Double(at) / rate) : 0.25
      at += 1
      for side in UnsafeMutableAudioBufferListPointer(list) { side.mData!.assumingMemoryBound(to: Float.self)[n] = Float(s) }
    }
    return noErr
  }
  engine.attach(source)
  engine.attach(unit)
  engine.connect(source, to: unit, format: stereo)
  engine.connect(unit, to: engine.mainMixerNode, format: stereo)
  move(0)
  try engine.start()
  defer { engine.stop() }
  let buffer = AVAudioPCMBuffer(pcmFormat: engine.manualRenderingFormat, frameCapacity: 4096)!
  var out: [Double] = []
  while out.count < Int(2 * rate) {
    move(Double(out.count) / rate)
    _ = try engine.renderOffline(AVAudioFrameCount(piece), to: buffer)
    for n in 0..<Int(buffer.frameLength) { out.append(Double(buffer.floatChannelData![0][n])) }
  }
  return out
}

struct Amount { let name: String; let make: () -> AVAudioUnit; let set: (AVAudioUnit, Double) -> Void }
/// `share` from 0 to 1 is the amount, over the range the app's lines move it in.
let amounts: [Amount] = [
  Amount(name: "control: volume (own unit)", make: { TrackLevelUnit.make() }, set: { TrackLevelUnit.setGain($0, $1) }),
  Amount(name: "echo", make: {
    let echo = AVAudioUnitDelay()
    echo.delayTime = 0.25; echo.feedback = 30; echo.lowPassCutoff = 15000
    return echo
  }, set: { ($0 as! AVAudioUnitDelay).wetDryMix = Float($1 * 50) }),
  Amount(name: "distortion", make: {
    let distortion = AVAudioUnitDistortion()
    distortion.loadFactoryPreset(.multiDistortedCubed); distortion.preGain = -6
    return distortion
  }, set: { ($0 as! AVAudioUnitDistortion).wetDryMix = Float($1 * 50) }),
  Amount(name: "reverb", make: {
    let unit = AVAudioUnitEffect(audioComponentDescription: AudioComponentDescription(componentType: kAudioUnitType_Effect, componentSubType: kAudioUnitSubType_Reverb2, componentManufacturer: kAudioUnitManufacturer_Apple, componentFlags: 0, componentFlagsMask: 0))
    AudioUnitSetParameter(unit.audioUnit, 4, kAudioUnitScope_Global, 0, 1.5, 0)
    AudioUnitSetParameter(unit.audioUnit, 5, kAudioUnitScope_Global, 0, 0.8, 0)
    return unit
  }, set: { AudioUnitSetParameter(($0 as! AVAudioUnitEffect).audioUnit, 0, kAudioUnitScope_Global, 0, AudioUnitParameterValue($1 * 50), 0) }),
  Amount(name: "saturation", make: {
    let unit = SaturationUnit.make()
    SaturationUnit.set(unit, on: true, drive: -12)
    return unit
  }, set: { SaturationUnit.setDrive($0, -12 + 24 * $1) }),
  Amount(name: "chorus", make: { let u = ModulationUnit.make(.chorus); ModulationUnit.set(u, on: true, amount: 0, period: 2, option: false); return u }, set: { ModulationUnit.setAmount($0, $1) }),
  Amount(name: "doubler", make: { let u = ModulationUnit.make(.doubler); ModulationUnit.set(u, on: true, amount: 0, period: 0, option: true); return u }, set: { ModulationUnit.setAmount($0, $1) }),
  Amount(name: "tremolo", make: { let u = ModulationUnit.make(.tremolo); ModulationUnit.set(u, on: true, amount: 0, period: 0.5, option: false); return u }, set: { ModulationUnit.setAmount($0, $1) }),
  Amount(name: "phaser", make: { let u = ModulationUnit.make(.phaser); ModulationUnit.set(u, on: true, amount: 0, period: 2, option: false); return u }, set: { ModulationUnit.setAmount($0, $1) }),
]
print("== AMOUNTS: above 4 kHz in dB under a 220 Hz tone, the amount still at none, half and all, then moving up and down twice a second every 480, 64 and 16 samples")
for a in amounts {
  do {
    var line = "\(a.name):"
    for share in [0, 0.5, 1.0] { let u = a.make(); line += " \(f(above4k(try play(u, piece: 480) { _ in a.set(u, share) })))" }
    line += " | moving"
    for piece in [480, 64, 16] { let u = a.make(); line += " \(f(above4k(try play(u, piece: piece) { t in a.set(u, 0.5 - 0.5 * cos(4 * Double.pi * t)) })))" }
    // A change made at once on a steady level: how far the sound jumps between two samples.
    let u = a.make()
    let steady = try play(u, piece: 480, tone: false) { t in a.set(u, t < 1 ? 0 : 0.5) }
    let still = zip(steady[43200..<47990], steady[43201..<47991]).map { abs($1 - $0) }.max()!
    let after = zip(steady[47990..<52800], steady[47991..<52801]).map { abs($1 - $0) }.max()!
    line += " | none to half at once on a steady 0.25: \(f(steady[47990], 4)) to \(f(steady[95000], 4)), largest step \(f(after, 6)) (before it \(f(still, 6)))"
    print(line)
  } catch { print("\(a.name) failed: \(error)") }
}

print("== COST: 200 clip players each through a gain stage")
for (name, make) in [("Apple's EQ", { AVAudioUnitEQ(numberOfBands: 1) as AVAudioUnit }), ("own unit", { TrackLevelUnit.make(glide: TrackLevelKernel.clipGlide) })] as [(String, () -> AVAudioUnit)] {
  do {
    let engine = AVAudioEngine()
    try engine.enableManualRenderingMode(.offline, format: stereo, maximumFrameCount: 512)
    let mixer = AVAudioMixerNode()
    engine.attach(mixer)
    engine.connect(mixer, to: engine.mainMixerNode, format: stereo)
    let begun = Date()
    var players: [AVAudioPlayerNode] = []
    for _ in 0..<200 {
      let player = AVAudioPlayerNode(), stage = make()
      engine.attach(player)
      engine.attach(stage)
      engine.connect(player, to: stage, format: stereo)
      engine.connect(stage, to: mixer, format: stereo)
      players.append(player)
    }
    let made = Date()
    try engine.start()
    let started = Date()
    let loop = AVAudioPCMBuffer(pcmFormat: stereo, frameCapacity: 48000)!
    loop.frameLength = 48000
    for player in players.prefix(20) { player.scheduleBuffer(loop, at: nil, options: .loops, completionHandler: nil) }
    for player in players { player.play() }
    let buffer = AVAudioPCMBuffer(pcmFormat: engine.manualRenderingFormat, frameCapacity: 512)!
    let playing = Date()
    for _ in 0..<938 { _ = try engine.renderOffline(512, to: buffer) }
    print("\(name): made and connected in \(f(made.timeIntervalSince(begun) * 1000)) ms, started in \(f(started.timeIntervalSince(made) * 1000)) ms, 10 s of sound (20 of them playing) in \(f(Date().timeIntervalSince(playing) * 1000)) ms")
    engine.stop()
  } catch { print("\(name) failed: \(error)") }
}
