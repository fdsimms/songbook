import AVFoundation

// Runs the app's own Audio Units (DeEsser.swift, Width.swift, Saturation.swift, Modulation.swift) in a
// real AVAudioEngine on a Mac and fails when one turned on, or wired in and off, passes no sound; then
// renders fitted versions through Apple's time-pitch (Stretch.swift) and checks them (at the end).
// Nothing else runs the Swift, so this is the one check that the units play at all.
// Built and run by run.sh, on the iOS workflow's Mac.

/// The one part of Plugins.swift the units use (that file needs ExpoModulesCore).
enum PluginHost {
  static func code(_ text: String) -> OSType {
    var value: OSType = 0
    for byte in Array(text.utf8).prefix(4) { value = (value << 8) | OSType(byte) }
    return value
  }
}

func rms(_ buffer: AVAudioPCMBuffer) -> Double {
  guard let data = buffer.floatChannelData, buffer.frameLength > 0 else { return 0 }
  var sum = 0.0
  var count = 0
  for ch in 0..<Int(buffer.format.channelCount) {
    for n in 0..<Int(buffer.frameLength) {
      let x = Double(data[ch][n])
      if x.isNaN { return .nan }
      sum += x * x
      count += 1
    }
  }
  return (sum / Double(max(1, count))).squareRoot()
}

/// A 440 Hz tone, a little wider on the left so width has sides to work on.
func tone(_ format: AVAudioFormat) -> AVAudioSourceNode {
  var phase = 0.0
  let step = 2 * Double.pi * 440 / format.sampleRate
  return AVAudioSourceNode(format: format) { _, _, frames, list in
    let buffers = UnsafeMutableAudioBufferListPointer(list)
    for n in 0..<Int(frames) {
      let s = sin(phase)
      phase += step
      for (ch, b) in buffers.enumerated() {
        b.mData?.assumingMemoryBound(to: Float.self)[n] = Float(s * (ch == 0 ? 0.3 : 0.2))
      }
    }
    return noErr
  }
}

/// Makes the units the way the app does: `OwnUnits.prepare` off the main queue, then `make` on it.
func prepared(tracks: Int) -> Double {
  var done = false
  let start = Date()
  OwnUnits.prepare(tracks: tracks) { done = true }
  while !done && Date().timeIntervalSince(start) < 60 {
    RunLoop.main.run(mode: .default, before: Date(timeIntervalSinceNow: 0.01))
  }
  return Date().timeIntervalSince(start)
}

struct Case {
  let name: String
  let make: () -> AVAudioUnit
  let set: (AVAudioUnit, Bool) -> Void
}

let cases: [Case] = [
  Case(name: "de-esser", make: { DeEsserUnit.make() }, set: { node, on in
    let tree = node.auAudioUnit.parameterTree
    func put(_ p: DeEsserUnit.Param, _ v: AUValue) { tree?.parameter(withAddress: p.rawValue)?.value = v }
    put(.frequency, 6000); put(.threshold, -10.5); put(.range, 6.5); put(.ratio, 4); put(.attack, 0.001); put(.release, 0.06)
    put(.on, on ? 1 : 0)
  }),
  Case(name: "width", make: { WidthUnit.make() }, set: { WidthUnit.set($0, on: $1, sides: 1.5) }),
  Case(name: "mono", make: { WidthUnit.make() }, set: { WidthUnit.set($0, on: $1, sides: 0) }),
  Case(name: "saturation", make: { SaturationUnit.make() }, set: { SaturationUnit.set($0, on: $1, drive: 3.6) }),
  Case(name: "chorus", make: { ModulationUnit.make(.chorus) }, set: { ModulationUnit.set($0, on: $1, amount: 0.5, period: 2, option: false) }),
  Case(name: "doubler", make: { ModulationUnit.make(.doubler) }, set: { ModulationUnit.set($0, on: $1, amount: 0.5, period: 0, option: true) }),
  Case(name: "tremolo", make: { ModulationUnit.make(.tremolo) }, set: { ModulationUnit.set($0, on: $1, amount: 0.5, period: 0.5, option: false) }),
  Case(name: "phaser", make: { ModulationUnit.make(.phaser) }, set: { ModulationUnit.set($0, on: $1, amount: 0.5, period: 2, option: false) }),
]

var lastInfo = ""
final class Counts { var calls = 0; var errors = 0; var frames = 0 }

/// tone -> mixer -> unit -> main mixer, rendered offline for a second. Returns the output's RMS, or a failure.
func render(_ unit: AVAudioUnit, rate: Double, setUp: (AVAudioUnit) -> Void) -> Result<Double, Error> {
  let engine = AVAudioEngine()
  let format = AVAudioFormat(standardFormatWithSampleRate: rate, channels: 2)!
  do {
    try engine.enableManualRenderingMode(.offline, format: format, maximumFrameCount: 4096)
    let source = tone(format)
    let input = AVAudioMixerNode()
    engine.attach(source)
    engine.attach(input)
    engine.attach(unit)
    engine.connect(source, to: input, format: format)
    engine.connect(input, to: unit, format: format)
    engine.connect(unit, to: engine.mainMixerNode, format: format)
    setUp(unit)
    let au = unit.auAudioUnit
    let counts = Counts()
    let token = au.token(byAddingRenderObserver: { flags, _, frames, _ in
      if flags.contains(.unitRenderAction_PostRender) { counts.calls += 1; counts.frames = Int(frames) }
      if flags.contains(.unitRenderAction_PostRenderError) { counts.errors += 1 }
    })
    defer { au.removeRenderObserver(token) }
    try engine.start()
    defer {
      let failure = (au as? DeEsserUnit)?.pulled.failure ?? (au as? WidthUnit)?.pulled.failure ?? (au as? SaturationUnit)?.pulled.failure ?? (au as? ModulationUnit)?.pulled.failure ?? 0
      lastInfo += ", renders \(counts.calls), errors \(counts.errors), last frames \(counts.frames), failure \(failure)"
    }
    lastInfo = "allocated \(au.renderResourcesAllocated), max frames \(au.maximumFramesToRender), in \(au.inputBusses[0].format.sampleRate)/\(au.inputBusses[0].format.channelCount), out \(au.outputBusses[0].format.sampleRate)/\(au.outputBusses[0].format.channelCount)"
    let buffer = AVAudioPCMBuffer(pcmFormat: engine.manualRenderingFormat, frameCapacity: engine.manualRenderingMaximumFrameCount)!
    var total = 0.0
    var blocks = 0
    var rendered = 0
    while rendered < Int(rate) {
      let status = try engine.renderOffline(AVAudioFrameCount(min(4096, Int(rate) - rendered)), to: buffer)
      guard status == .success else { throw NSError(domain: "render", code: status.rawValue) }
      rendered += Int(buffer.frameLength)
      let r = rms(buffer)
      if r.isNaN { return .success(.nan) }
      total += r
      blocks += 1
    }
    engine.stop()
    engine.detach(unit)
    return .success(total / Double(max(1, blocks)))
  } catch {
    return .failure(error)
  }
}

/// Calls a unit's render block the way a host does, outside any engine, and says what came back.
func direct(_ au: AUAudioUnit, rate: Double, inPlace: Bool = false) -> String {
  let format = AVAudioFormat(standardFormatWithSampleRate: rate, channels: 2)!
  do {
    try au.inputBusses[0].setFormat(format)
    try au.outputBusses[0].setFormat(format)
    au.maximumFramesToRender = 512
    try au.allocateRenderResources()
  } catch {
    return "allocate failed: \(error)"
  }
  let out = AVAudioPCMBuffer(pcmFormat: format, frameCapacity: 512)!
  out.frameLength = 512
  let list = UnsafeMutableAudioBufferListPointer(out.mutableAudioBufferList)
  if inPlace { for i in 0..<list.count { list[i].mData = nil } }
  var ts = AudioTimeStamp()
  ts.mFlags = .sampleTimeValid
  var flags = AudioUnitRenderActionFlags()
  var pulls = 0
  let status = au.renderBlock(&flags, &ts, 256, 0, out.mutableAudioBufferList) { _, _, frames, _, list in
    pulls += 1
    for b in UnsafeMutableAudioBufferListPointer(list) {
      guard let d = b.mData?.assumingMemoryBound(to: Float.self) else { return kAudioUnitErr_InvalidParameter }
      for n in 0..<Int(frames) { d[n] = 0.25 }
    }
    return noErr
  }
  var level = 0.0
  if inPlace {
    var sum = 0.0
    for b in list { if let d = b.mData?.assumingMemoryBound(to: Float.self) { for n in 0..<256 { sum += Double(d[n] * d[n]) } } }
    level = (sum / 512).squareRoot()
  } else {
    out.frameLength = 256
    level = rms(out)
  }
  au.deallocateRenderResources()
  return "status \(status), pulls \(pulls), level \(String(format: "%.4f", level))"
}

/// A pass-through unit built like the app's, pulling its input in one of several ways (`probeVariant`),
/// to find which the engine accepts.
var probeVariant = 0
final class ProbeUnit: AUAudioUnit {
  static let description = AudioComponentDescription(componentType: kAudioUnitType_Effect, componentSubType: PluginHost.code("prob"), componentManufacturer: PluginHost.code("Tinp"), componentFlags: 0, componentFlagsMask: 0)
  static let registered: Void = { AUAudioUnit.registerSubclass(ProbeUnit.self, as: description, name: "Tinpan: Probe", version: 1) }()
  let pulled = PulledInput()
  private var inputBus: AUAudioUnitBus
  private var outputBus: AUAudioUnitBus
  private var inputs: AUAudioUnitBusArray!
  private var outputs: AUAudioUnitBusArray!
  var status: Int32 = 0
  override init(componentDescription: AudioComponentDescription, options: AudioComponentInstantiationOptions = []) throws {
    let format = AVAudioFormat(standardFormatWithSampleRate: 48000, channels: 2)!
    inputBus = try AUAudioUnitBus(format: format)
    outputBus = try AUAudioUnitBus(format: format)
    try super.init(componentDescription: componentDescription, options: options)
    inputs = AUAudioUnitBusArray(audioUnit: self, busType: .input, busses: [inputBus])
    outputs = AUAudioUnitBusArray(audioUnit: self, busType: .output, busses: [outputBus])
    maximumFramesToRender = 4096
  }
  override var inputBusses: AUAudioUnitBusArray { inputs }
  override var outputBusses: AUAudioUnitBusArray { outputs }
  override var canProcessInPlace: Bool { true }
  override func allocateRenderResources() throws {
    try super.allocateRenderResources()
    pulled.allocate(format: inputBus.format, frames: maximumFramesToRender)
  }
  override func deallocateRenderResources() {
    pulled.release()
    super.deallocateRenderResources()
  }
  override var internalRenderBlock: AUInternalRenderBlock {
    let pulled = self.pulled
    let variant = probeVariant
    return { [unowned self] actionFlags, timestamp, frames, _, outputData, _, pullInput in
      guard let pull = pullInput, let input = pulled.prepare(frames: frames) else { return kAudioUnitErr_NoConnection }
      var status: OSStatus
      switch variant {
      case 1:
        // the render's own flags passed on
        status = pull(actionFlags, timestamp, frames, 0, input)
      case 2:
        // the host's output buffers pulled into directly
        var flags = AudioUnitRenderActionFlags()
        status = pull(&flags, timestamp, frames, 0, outputData)
        self.status = status
        return status
      case 3:
        // our buffers, data left for upstream to supply
        let list = UnsafeMutableAudioBufferListPointer(input)
        for i in 0..<list.count { list[i].mData = nil }
        var flags = AudioUnitRenderActionFlags()
        status = pull(&flags, timestamp, frames, 0, input)
      case 4:
        // a copy of the timestamp, with only the sample time
        var flags = AudioUnitRenderActionFlags()
        var ts = AudioTimeStamp()
        ts.mSampleTime = timestamp.pointee.mSampleTime
        ts.mFlags = .sampleTimeValid
        status = pull(&flags, &ts, frames, 0, input)
      default:
        var flags = AudioUnitRenderActionFlags()
        status = pull(&flags, timestamp, frames, 0, input)
      }
      self.status = status
      if status != noErr { return status }
      let from = UnsafeMutableAudioBufferListPointer(input)
      let to = UnsafeMutableAudioBufferListPointer(outputData)
      for i in 0..<min(from.count, to.count) {
        if to[i].mData == nil {
          to[i].mData = from[i].mData
          to[i].mDataByteSize = from[i].mDataByteSize
        } else if to[i].mData != from[i].mData, let f = from[i].mData {
          to[i].mData!.copyMemory(from: f, byteCount: Int(frames) * 4)
        }
      }
      return noErr
    }
  }
}

var failed = false

// Control: the same graph with Apple's delay (bypassed) where a unit goes, so a failure below is the unit's.
switch render(AVAudioUnitDelay(), rate: 48000, setUp: { ($0 as! AVAudioUnitDelay).bypass = true }) {
case .success(let level): print("control (Apple's delay, bypassed): level \(String(format: "%.4f", level))")
case .failure(let error): print("control failed: \(error)")
}
_ = ProbeUnit.registered
for variant in 0...4 {
  probeVariant = variant
  let unit = AVAudioUnitEffect(audioComponentDescription: ProbeUnit.description)
  let result = render(unit, rate: 48000) { _ in }
  let status = (unit.auAudioUnit as? ProbeUnit)?.status ?? 99
  switch result {
  case .success(let level): print("probe \(variant): level \(String(format: "%.4f", level)), last pull \(status); \(lastInfo)")
  case .failure(let error): print("probe \(variant): failed \(error)")
  }
}

for c in cases {
  _ = prepared(tracks: 1)
  let unit = c.make()
  c.set(unit, false)
  print("direct \(c.name) off: \(direct(unit.auAudioUnit, rate: 48000))")
  c.set(unit, true)
  print("direct \(c.name) on:  \(direct(unit.auAudioUnit, rate: 48000))")
  print("direct \(c.name) on, in place:  \(direct(unit.auAudioUnit, rate: 48000, inPlace: true))")
}

let made = prepared(tracks: 2)
print(String(format: "OwnUnits.prepare for two tracks took %.2f s", made))

for rate in [48000.0, 44100.0] {
  for c in cases {
    for on in [true, false] {
      for how in ["app", "sync"] {
        let unit: AVAudioUnit
        if how == "app" {
          _ = prepared(tracks: 1)
          unit = c.make()
        } else {
          _ = DeEsserUnit.registered; _ = WidthUnit.registered; _ = SaturationUnit.registered; _ = ModulationUnit.registered
          let d: AudioComponentDescription
          switch c.name {
          case "de-esser": d = DeEsserUnit.componentDescription
          case "width", "mono": d = WidthUnit.componentDescription
          case "saturation": d = SaturationUnit.componentDescription
          default: d = ModulationUnit.componentDescription
          }
          unit = AVAudioUnitEffect(audioComponentDescription: d)
          if d.componentSubType == ModulationUnit.componentDescription.componentSubType {
            let kind: ModulationUnit.Kind = ["chorus": .chorus, "doubler": .doubler, "tremolo": .tremolo, "phaser": .phaser][c.name]!
            unit.auAudioUnit.parameterTree?.parameter(withAddress: ModulationUnit.Param.kind.rawValue)?.value = AUValue(kind.rawValue)
          }
        }
        let own = unit.auAudioUnit is DeEsserUnit || unit.auAudioUnit is WidthUnit || unit.auAudioUnit is SaturationUnit || unit.auAudioUnit is ModulationUnit
        let result = render(unit, rate: rate) { c.set($0, on) }
        let label = "\(Int(rate)) \(c.name) \(on ? "on " : "off") made \(how) (\(own ? "own class" : String(describing: type(of: unit.auAudioUnit))))"
        switch result {
        case .success(let level):
          let heard = level.isFinite && level > 0.01
          print("\(heard ? "ok  " : "FAIL") \(label): level \(String(format: "%.4f", level)); \(lastInfo)")
          if !heard && how == "app" { failed = true }
        case .failure(let error):
          print("FAIL \(label): \(error)")
          if how == "app" { failed = true }
        }
      }
    }
  }
}

// A fitted version (Stretch.swift): a 440 Hz tone that starts 0.25 s into a recording written as the app
// writes one (TakeFile), rendered through the time-pitch. Fails when the result isn't as long as asked,
// when the tone doesn't start where it should (the time-pitch's delay not cut off), or when it isn't at
// the pitch asked for.

/// A recording of `seconds`, silent for its first `silence`, then a 440 Hz tone, in `channels` channels.
func toneFile(channels: Int, rate: Double, seconds: Double, silence: Double) throws -> String {
  let made = try TakeFile.create(prefix: "check", rate: rate, channels: channels)
  let format = AVAudioFormat(standardFormatWithSampleRate: rate, channels: AVAudioChannelCount(channels))!
  let frames = Int(seconds * rate)
  let buffer = AVAudioPCMBuffer(pcmFormat: format, frameCapacity: AVAudioFrameCount(frames))!
  buffer.frameLength = AVAudioFrameCount(frames)
  for ch in 0..<channels {
    for n in 0..<frames {
      let t = Double(n) / rate
      buffer.floatChannelData![ch][n] = t < silence ? 0 : Float(0.4 * sin(2 * Double.pi * 440 * (t - silence)))
    }
  }
  try made.file.write(from: buffer)
  return made.path
}

for (channels, rate, cents) in [(1, 0.8, 0.0), (1, 1.25, 0.0), (1, 1.0, 200.0), (2, 0.92, -300.0), (2, 1.04, 100.0)] {
  let fileRate = 44100.0
  let label = "stretch \(channels == 2 ? "stereo" : "mono") rate \(rate) cents \(Int(cents))"
  do {
    let silence = 0.25
    let path = try toneFile(channels: channels, rate: fileRate, seconds: 2, silence: silence)
    defer { try? FileManager.default.removeItem(atPath: path) }
    // The clip is 1.75 s from 0.05 s in, so the tone starts 0.2 s into the clip.
    let from = 0.05, length = 1.75
    let outLength = length / rate
    var samples: [Float] = []
    var outChannels = 0
    try Stretch.render(path: path, from: from, length: length, rate: rate, cents: cents, outLength: outLength) { buffer in
      outChannels = Int(buffer.format.channelCount)
      let d = buffer.floatChannelData![0]
      samples.append(contentsOf: UnsafeBufferPointer(start: d, count: Int(buffer.frameLength)))
    }
    let wantFrames = Int((outLength * fileRate).rounded())
    let onset = samples.firstIndex(where: { abs($0) > 0.05 }).map { Double($0) / fileRate } ?? -1
    let wantOnset = (silence - from) / rate
    // Rising zero crossings over the steady middle of the tone.
    let a = Int((wantOnset + 0.2) * fileRate), b = samples.count - Int(0.2 * fileRate)
    var rises = 0
    if a < b { for n in (a + 1)..<b where samples[n - 1] < 0 && samples[n] >= 0 { rises += 1 } }
    let pitch = a < b ? Double(rises) / (Double(b - a) / fileRate) : 0
    let wantPitch = 440 * pow(2, cents / 1200)
    let lengthOk = abs(samples.count - wantFrames) <= 1
    // A time-pitch fades each sound in over its window, so the start is placed to within 30 ms.
    let onsetOk = abs(onset - wantOnset) < 0.03
    let pitchOk = abs(pitch - wantPitch) / wantPitch < 0.02
    let channelsOk = outChannels == channels
    let ok = lengthOk && onsetOk && pitchOk && channelsOk
    print("\(ok ? "ok  " : "FAIL") \(label): frames \(samples.count) of \(wantFrames), channels \(outChannels), tone starts at \(String(format: "%.4f", onset)) s (want \(String(format: "%.4f", wantOnset))), pitch \(String(format: "%.1f", pitch)) Hz (want \(String(format: "%.1f", wantPitch)))")
    if !ok { failed = true }
  } catch {
    print("FAIL \(label): \(error)")
    failed = true
  }
}

exit(failed ? 1 : 0)
