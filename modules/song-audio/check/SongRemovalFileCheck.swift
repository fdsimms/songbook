import AVFoundation

/// Records what an engine plays (`PlayedTap`) and takes it out of a recording by the files (`SongRemovalFile`), as the app does after a
/// recording made over the speaker. The engine runs at another rate than the recording, as it can on a phone. Fails when what
/// was played isn't all there or less than 12 dB of the song goes.
func checkSongRemovalFile() -> Bool {
  let sounds = removalSounds()
  var files: [String] = []
  defer { for path in files { try? FileManager.default.removeItem(atPath: path) } }
  do {
    let from = AVAudioFormat(standardFormatWithSampleRate: sounds.rate, channels: 2)!
    let to = AVAudioFormat(standardFormatWithSampleRate: 48000, channels: 2)!
    let engine = AVAudioEngine()
    try engine.enableManualRenderingMode(.offline, format: to, maximumFrameCount: 4096)
    let player = AVAudioPlayerNode()
    engine.attach(player)
    engine.connect(player, to: engine.mainMixerNode, format: from)
    let song = AVAudioPCMBuffer(pcmFormat: from, frameCapacity: AVAudioFrameCount(sounds.frames))!
    song.frameLength = AVAudioFrameCount(sounds.frames)
    for n in 0..<sounds.frames {
      song.floatChannelData![0][n] = sounds.left[n]
      song.floatChannelData![1][n] = sounds.right[n]
    }
    let before = engine.mainMixerNode.outputFormat(forBus: 0).sampleRate
    try engine.start()
    // Once it runs, as the app does: until then the mixer can say another rate than it plays at.
    let tap = PlayedTap()
    tap.start(on: engine.mainMixerNode)
    player.scheduleBuffer(song, at: nil)
    player.play()
    let block = AVAudioPCMBuffer(pcmFormat: engine.manualRenderingFormat, frameCapacity: 4096)!
    let seconds = Double(sounds.frames) / sounds.rate
    for _ in 0..<Int(seconds * 48000 / 4096) {
      _ = try engine.renderOffline(4096, to: block)
      // The tap hears about it on a thread of its own, which rendering faster than this would leave behind.
      Thread.sleep(forTimeInterval: 0.01)
    }
    Thread.sleep(forTimeInterval: 0.3)
    let played = tap.stop()
    engine.stop()
    guard let played = played else {
      print("FAIL song removal, by its files: nothing of what played was kept; the mixer said \(before) Hz before the start; \(try plainTap(from: from, to: to))")
      return false
    }
    files.append(played.path)
    let kept = try AVAudioFile(forReading: URL(fileURLWithPath: played.path))
    let length = Double(kept.length) / kept.processingFormat.sampleRate

    let recording = try removalFile(zip(sounds.heard, sounds.voice).map { $0 + $1 }, rate: sounds.rate)
    files.append(recording)
    var last = 0.0
    guard let out = try SongRemovalFile.write(path: recording, played: played.path, from: 0, progress: { last = $0 }, stopped: { false }) else {
      print("FAIL song removal, by its files: the song wasn't found, in \(String(format: "%.1f", length)) s of what played")
      return false
    }
    files.append(out.path)
    let result = try removalSamples(out.path)
    let gone = removalDb(sounds.heard) - removalDb(zip(result, sounds.voice).map { $0 - $1 })
    let ok = gone > 12 && result.count == sounds.frames && abs(length - seconds) < 0.3 && last > 0.9 && out.taken < out.recording
    print("\(ok ? "ok  " : "FAIL") song removal, by its files: \(String(format: "%.1f", gone)) dB of the song gone, \(result.count) of \(sounds.frames) samples, \(String(format: "%.1f", length)) s of what played")
    return ok
  } catch {
    print("FAIL song removal, by its files: \(error)")
    return false
  }
}

/// What a tap that only counts hears on an engine like the check's, to tell a tap that's never called from one whose sound is turned away.
private func plainTap(from: AVAudioFormat, to: AVAudioFormat) throws -> String {
  let engine = AVAudioEngine()
  try engine.enableManualRenderingMode(.offline, format: to, maximumFrameCount: 4096)
  let player = AVAudioPlayerNode()
  engine.attach(player)
  engine.connect(player, to: engine.mainMixerNode, format: from)
  try engine.start()
  let lock = NSLock()
  var calls = 0
  var heard: AVAudioFormat?
  engine.mainMixerNode.installTap(onBus: 0, bufferSize: 1024, format: nil) { buffer, _ in
    lock.lock()
    calls += 1
    heard = buffer.format
    lock.unlock()
  }
  player.play()
  let block = AVAudioPCMBuffer(pcmFormat: engine.manualRenderingFormat, frameCapacity: 4096)!
  for _ in 0..<40 {
    _ = try engine.renderOffline(4096, to: block)
    Thread.sleep(forTimeInterval: 0.01)
  }
  Thread.sleep(forTimeInterval: 0.3)
  let said = engine.mainMixerNode.outputFormat(forBus: 0)
  engine.mainMixerNode.removeTap(onBus: 0)
  engine.stop()
  lock.lock()
  defer { lock.unlock() }
  return "a plain tap was called \(calls) times with \(heard.map { "\($0)" } ?? "nothing"), where the mixer says \(said)"
}

/// `samples` as a take's file, closed by the time it returns.
func removalFile(_ samples: [Float], rate: Double) throws -> String {
  let made = try TakeFile.create(prefix: "check-bleed", rate: rate, channels: 1)
  let buffer = AVAudioPCMBuffer(pcmFormat: made.file.processingFormat, frameCapacity: AVAudioFrameCount(samples.count))!
  buffer.frameLength = AVAudioFrameCount(samples.count)
  for (n, x) in samples.enumerated() { buffer.floatChannelData![0][n] = x }
  try made.file.write(from: buffer)
  return made.path
}

/// The samples of a take's file, its first channel.
func removalSamples(_ path: String) throws -> [Float] {
  let file = try AVAudioFile(forReading: URL(fileURLWithPath: path))
  let buffer = AVAudioPCMBuffer(pcmFormat: file.processingFormat, frameCapacity: AVAudioFrameCount(file.length))!
  try file.read(into: buffer)
  return Array(UnsafeBufferPointer(start: buffer.floatChannelData![0], count: Int(buffer.frameLength)))
}
