import AVFoundation

/// The microphone's latest samples on their way from one engine to another: written by the one recording, read by
/// the one playing, each on its own render thread. The lock is held only while a few milliseconds of samples
/// are copied. Read as soon as there is a buffer to read, and caught up when more than `most` wait (or one more buffer,
/// when that's longer: two can come before one is asked for), so what's heard stays close to what's sung.
final class MonitorRing {
  let channels: Int
  private let size: Int
  private let most: Int
  private let samples: UnsafeMutablePointer<Float>
  private let lock: UnsafeMutablePointer<os_unfair_lock>
  /// Frames written and read since the start.
  private var written = 0
  private var taken = 0
  private var flowing = false

  init(channels: Int, size: Int = 8192, most: Int = 1024) {
    self.channels = max(1, channels)
    self.size = size
    self.most = most
    samples = .allocate(capacity: self.channels * size)
    samples.initialize(repeating: 0, count: self.channels * size)
    lock = .allocate(capacity: 1)
    lock.initialize(to: os_unfair_lock())
  }

  deinit {
    samples.deallocate()
    lock.deinitialize(count: 1)
    lock.deallocate()
  }

  func write(_ frames: Int, _ source: (Int) -> UnsafePointer<Float>?) {
    guard frames > 0, frames <= size else { return }
    os_unfair_lock_lock(lock)
    defer { os_unfair_lock_unlock(lock) }
    for channel in 0..<channels {
      guard let from = source(channel) else { continue }
      let to = samples + channel * size
      for i in 0..<frames { to[(written + i) % size] = from[i] }
    }
    written += frames
    if written - taken > size { taken = written - size }
  }

  /// Fills `frames` of each channel, with silence where there is nothing to read.
  func read(_ frames: Int, _ target: (Int) -> UnsafeMutablePointer<Float>?) {
    os_unfair_lock_lock(lock)
    defer { os_unfair_lock_unlock(lock) }
    if !flowing, written - taken >= frames { flowing = true }
    if flowing, written - taken > max(most, frames) + frames { taken = written - frames }
    let ready = flowing ? min(frames, written - taken) : 0
    // Run dry: wait for a whole buffer again rather than play it in scraps.
    if ready < frames { flowing = false }
    for channel in 0..<channels {
      guard let to = target(channel) else { continue }
      let from = samples + channel * size
      for i in 0..<frames { to[i] = i < ready ? from[(taken + i) % size] : 0 }
    }
    taken += ready
  }
}

/// The microphone heard through its track while it's recorded into a song that was already playing. That
/// recording has an engine of its own (`SongAudioModule.recordLive`), so the samples cross over to the one the
/// track's effects are in. Unconfirmed without a device: that both engines run on the same clock (they share the
/// audio session), so the ring neither fills nor runs dry, and that the crossing adds only a few milliseconds.
final class LiveMonitor {
  private var sink: AVAudioSinkNode?
  private var source: AVAudioSourceNode?

  /// From `recorder`'s microphone to `destination` on `engine`. Before `recorder` starts.
  func start(from recorder: AVAudioEngine, to destination: AVAudioNode, on engine: AVAudioEngine) {
    let input = recorder.inputNode
    let format = input.outputFormat(forBus: 0)
    // One input plays in the middle; of an interface's, the first two, as when recording from a stop.
    guard format.commonFormat == .pcmFormatFloat32, !format.isInterleaved,
          let heard = AVAudioFormat(standardFormatWithSampleRate: format.sampleRate, channels: min(2, format.channelCount)) else { return }
    let ring = MonitorRing(channels: Int(heard.channelCount))
    let sink = AVAudioSinkNode { _, frames, buffers in
      let list = UnsafeMutableAudioBufferListPointer(UnsafeMutablePointer(mutating: buffers))
      ring.write(Int(frames)) { $0 < list.count ? list[$0].mData.map { UnsafePointer($0.assumingMemoryBound(to: Float.self)) } : nil }
      return noErr
    }
    let source = AVAudioSourceNode(format: heard) { _, _, frames, buffers in
      let list = UnsafeMutableAudioBufferListPointer(buffers)
      ring.read(Int(frames)) { $0 < list.count ? list[$0].mData?.assumingMemoryBound(to: Float.self) : nil }
      return noErr
    }
    recorder.attach(sink)
    recorder.connect(input, to: sink, format: format)
    engine.attach(source)
    engine.connect(source, to: destination, format: heard)
    self.sink = sink
    self.source = source
  }

  func stop() {
    if let source = source, let engine = source.engine { engine.detach(source) }
    if let sink = sink, let recorder = sink.engine { recorder.detach(sink) }
    source = nil
    sink = nil
  }
}
