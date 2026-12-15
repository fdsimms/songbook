import AVFoundation

// Runs the app's own Audio Units (DeEsser.swift, Width.swift, Saturation.swift, Modulation.swift) in a
// real AVAudioEngine on a Mac and fails when one turned on, or wired in and off, passes no sound.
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
      let first = (au as? DeEsserUnit)?.pulled.firstPull ?? (au as? WidthUnit)?.pulled.firstPull ?? (au as? SaturationUnit)?.pulled.firstPull ?? (au as? ModulationUnit)?.pulled.firstPull ?? (au as? ProbeUnit)?.pulled.firstPull ?? 0
      lastInfo += ", renders \(counts.calls), errors \(counts.errors), last frames \(counts.frames), first pull \(first), failure \(failure)"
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

/// A pass-through unit on the units' shared render (`PulledInput.render`), with a parameter tree or
/// without (`probeTree`), to tell a fault in that render from one in the units around it.
var probeTree = false
final class ProbeUnit: AUAudioUnit {
  static let description = AudioComponentDescription(componentType: kAudioUnitType_Effect, componentSubType: PluginHost.code("prob"), componentManufacturer: PluginHost.code("Tinp"), componentFlags: 0, componentFlagsMask: 0)
  static let registered: Void = { AUAudioUnit.registerSubclass(ProbeUnit.self, as: description, name: "Tinpan: Probe", version: 1) }()
  let pulled = PulledInput()
  private var inputBus: AUAudioUnitBus
  private var outputBus: AUAudioUnitBus
  private var inputs: AUAudioUnitBusArray!
  private var outputs: AUAudioUnitBusArray!
  private var tree: AUParameterTree?
  override init(componentDescription: AudioComponentDescription, options: AudioComponentInstantiationOptions = []) throws {
    let format = AVAudioFormat(standardFormatWithSampleRate: 48000, channels: 2)!
    inputBus = try AUAudioUnitBus(format: format)
    outputBus = try AUAudioUnitBus(format: format)
    try super.init(componentDescription: componentDescription, options: options)
    inputs = AUAudioUnitBusArray(audioUnit: self, busType: .input, busses: [inputBus])
    outputs = AUAudioUnitBusArray(audioUnit: self, busType: .output, busses: [outputBus])
    if probeTree {
      let on = AUParameterTree.createParameter(withIdentifier: "on", name: "On", address: 0, min: 0, max: 1, unit: .boolean, unitName: nil, flags: [.flag_IsReadable, .flag_IsWritable], valueStrings: nil, dependentParameters: nil)
      let t = AUParameterTree.createTree(withChildren: [on])
      t.implementorValueObserver = { _, _ in }
      t.implementorValueProvider = { _ in 0 }
      tree = t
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
    pulled.allocate(format: inputBus.format, frames: maximumFramesToRender)
  }
  override func deallocateRenderResources() {
    pulled.release()
    super.deallocateRenderResources()
  }
  override var internalRenderBlock: AUInternalRenderBlock {
    let pulled = self.pulled
    return { _, timestamp, frames, _, outputData, _, pullInput in
      pulled.render(frames: frames, timestamp: timestamp, output: outputData, pullInput: pullInput) { from, to in
        for i in 0..<min(from.count, to.count) where to[i].mData != from[i].mData {
          if let f = from[i].mData, let t = to[i].mData { t.copyMemory(from: f, byteCount: Int(frames) * 4) }
        }
      }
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
for tree in [false, true] {
  probeTree = tree
  switch render(AVAudioUnitEffect(audioComponentDescription: ProbeUnit.description), rate: 48000, setUp: { _ in }) {
  case .success(let level): print("probe on the shared render, \(tree ? "with" : "no") parameter tree: level \(String(format: "%.4f", level)); \(lastInfo)")
  case .failure(let error): print("probe failed: \(error)")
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

exit(failed ? 1 : 0)
