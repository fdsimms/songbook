import AVFoundation
import ExpoModulesCore

/// A guitar plugged into the device, heard through its own effects whatever else plays (the Guitar tab). It has an engine
/// of its own, input to effects to output, so the one playing songs is never rewired for it and stopping a song doesn't
/// stop it. What the effects are set to, which of an interface's inputs is the guitar and whether it may be heard at all
/// are decided in src/core/guitar.ts and src/core/guitarInput.ts.
///
/// While it's on, everything else that needs the input (a recording, listening while a song plays, the tuner) is handed what
/// this hears (`hear`) instead of opening the input again. Unconfirmed without a device: that two engines in one app play
/// at once with this one's input open, with the short buffer `openGuitar` asks for and no crackle under a song with many effects.
final class Guitar {
  /// What the track id of every sound it's played through starts with (src/core/guitarSounds.ts `GUITAR_TRACK`), and the one heard now.
  static let prefix = "guitar-"
  private(set) var trackId = ""

  private(set) var engine: AVAudioEngine?
  private(set) var chain: TrackChain?
  /// The input the guitar is on, counted from 0, and the format the microphone's samples arrive in.
  private(set) var channel = 0
  private(set) var format: AVAudioFormat?
  private var sink: AVAudioSinkNode?
  private var source: AVAudioSourceNode?
  /// Moves the effects that go round in time (a tremolo, a sweeping filter), which in a song follow the playhead. A guitar has none, so
  /// they count from when it was turned on.
  private var timer: Timer?
  /// The plugins it had open when it last stopped, for the next start to wire in again: one like an amp takes seconds to open.
  private var kept: [PluginSlot] = []

  /// Who is handed the microphone's samples, by name. Called on the tap's thread with the lock held, so `unhear` returns
  /// once a call in progress is done; none of them calls back here.
  private let lock = NSLock()
  private var ears: [String: (AVAudioPCMBuffer, AVAudioTime) -> Void] = [:]

  var on: Bool { engine != nil }

  func runs(on engine: AVAudioEngine) -> Bool { self.engine === engine }

  static func owns(_ trackId: String) -> Bool { trackId.hasPrefix(prefix) }

  /// Starts with input `channel` through `mix`. Throws with nothing left behind when it can't.
  func start(channel: Int, mix: MixRecord, clock: PluginClock, reported: @escaping (String, String?) -> Void) throws {
    stop()
    let engine = AVAudioEngine()
    let input = engine.inputNode
    let format = input.outputFormat(forBus: 0)
    guard format.sampleRate > 0, format.channelCount > 0 else { throw NoMicrophoneException() }
    let played = engine.mainMixerNode.outputFormat(forBus: 0)
    let room = SongReverbBus(engine: engine, format: played, destination: engine.mainMixerNode)
    let chain = TrackChain(engine: engine, format: played, destination: engine.mainMixerNode, songReverb: room)
    trackId = mix.trackId
    chain.apply(mix)
    chain.reported = reported
    chain.setPlugins(mix.plugins, clock: clock, opening: nil, kept: { [weak self] r in
      guard let self = self, let i = self.kept.firstIndex(where: { $0.id == r.id && $0.component == PluginHost.key(r) }) else { return nil }
      return self.kept.remove(at: i)
    })
    kept = []
    self.engine = engine
    self.chain = chain
    self.format = format
    self.channel = max(0, min(Int(format.channelCount) - 1, channel))
    do {
      if format.channelCount == 1 {
        try refusable { engine.connect(input, to: chain.input, format: format) }
      } else {
        try pick(self.channel, of: input, format: format, on: engine, into: chain.input)
      }
      try input.tapMicrophone(bufferSize: 1024, format: format) { [weak self] buffer, when in
        guard let self = self else { return }
        self.lock.lock()
        defer { self.lock.unlock() }
        for ear in self.ears.values { ear(buffer, when) }
      }
      engine.prepare()
      try engine.start()
      startMoving()
    } catch {
      stop()
      if let refused = error as? InputRefused { throw EngineStartException(refused.reason) }
      if error is EngineStartException { throw error }
      throw EngineStartException("guitar, error \((error as NSError).code)")
    }
  }

  /// One input of several, in the middle: a mixer would play the first on the left and the next on the right. The samples
  /// cross from the input to the output side through a ring kept as short as it can be (LiveMonitor.swift).
  private func pick(_ channel: Int, of input: AVAudioInputNode, format: AVAudioFormat, on engine: AVAudioEngine, into destination: AVAudioNode) throws {
    guard format.commonFormat == .pcmFormatFloat32, !format.isInterleaved,
          let one = AVAudioFormat(standardFormatWithSampleRate: format.sampleRate, channels: 1) else { throw NoMicrophoneException() }
    let ring = MonitorRing(channels: 1, most: 256)
    let sink = AVAudioSinkNode { _, frames, buffers in
      let list = UnsafeMutableAudioBufferListPointer(UnsafeMutablePointer(mutating: buffers))
      ring.write(Int(frames)) { _ in channel < list.count ? list[channel].mData.map { UnsafePointer($0.assumingMemoryBound(to: Float.self)) } : nil }
      return noErr
    }
    let source = AVAudioSourceNode(format: one) { _, _, frames, buffers in
      let list = UnsafeMutableAudioBufferListPointer(buffers)
      ring.read(Int(frames)) { $0 < list.count ? list[$0].mData?.assumingMemoryBound(to: Float.self) : nil }
      return noErr
    }
    engine.attach(sink)
    engine.attach(source)
    self.sink = sink
    self.source = source
    try refusable {
      engine.connect(input, to: sink, format: format)
      engine.connect(source, to: destination, format: one)
    }
  }

  private func startMoving() {
    let began = SongAudioModule.now()
    let timer = Timer(timeInterval: 0.01, repeats: true) { [weak self] _ in
      guard let chain = self?.chain, chain.moving else { return }
      chain.follow(at: SongAudioModule.now() - began)
    }
    RunLoop.main.add(timer, forMode: .common)
    self.timer = timer
  }

  func apply(_ mix: MixRecord, clock: PluginClock) {
    trackId = mix.trackId
    chain?.apply(mix)
    chain?.setPlugins(mix.plugins, clock: clock, opening: nil)
  }

  /// Hands `ear` every buffer of the microphone's until `unhear`. Under a name already there, in its place.
  func hear(_ name: String, _ ear: @escaping (AVAudioPCMBuffer, AVAudioTime) -> Void) {
    lock.lock()
    ears[name] = ear
    lock.unlock()
  }

  func unhear(_ name: String) {
    lock.lock()
    ears[name] = nil
    lock.unlock()
  }

  func stop() {
    guard let engine = engine else { return }
    timer?.invalidate()
    timer = nil
    // Before the lock: removing the tap waits for a call in progress, which may be waiting on it.
    engine.inputNode.removeTap(onBus: 0)
    engine.stop()
    lock.lock()
    ears = [:]
    lock.unlock()
    if let chain = chain { kept = chain.release(from: engine) }
    chain = nil
    sink = nil
    source = nil
    format = nil
    self.engine = nil
  }

  /// Lets go of plugins kept for the next start, once it's been turned off.
  func forget() { kept = [] }
}
