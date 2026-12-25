import AVFoundation

/// A clip put in while the song plays (`rearrange`, SongAudioModule.swift) has to be heard from the very sample it was
/// started at: late, an edit leaves a gap where the old clip was. Each round wires one in on a running engine as the app
/// does, playing a recording as the app writes them, and finds the first frame it's heard.
///
/// The phone renders each block about when it's due, so that's what fails: 0.2 s ahead, near what the app asks for, and
/// 0.01 s, the least it goes ahead with. The same is also rendered as fast as this Mac goes, which leaves a player next to no
/// time to get ready. That's only said, since nothing the app plays while it's heard is rendered so.
func checkNewClip() -> Bool {
  do {
    let path = try steadyRecording()
    defer { try? FileManager.default.removeItem(atPath: path) }
    var ok = true
    for (what, lead, rounds) in [("0.2 s", 9700, 25), ("0.01 s", 490, 60)] {
      for paced in [true, false] {
        for prepared in [false, true] {
          var late: [Int] = []
          var never = 0
          for _ in 0..<rounds {
            if let by = try framesLate(path: path, lead: lead, paced: paced, prepared: prepared) {
              if by != 0 { late.append(by) }
            } else {
              never += 1
            }
          }
          let right = late.isEmpty && never == 0
          let fails = paced && !prepared
          let worst = late.map(abs).max() ?? 0
          print("\(right ? "ok  " : fails ? "FAIL" : "note") a new clip started \(what) ahead, \(paced ? "in time" : "as fast as it goes")\(prepared ? ", prepared first" : ""): \(late.count) of \(rounds) off, by \(late.min() ?? 0) to \(late.max() ?? 0) samples (\(String(format: "%.1f", Double(worst) / 48)) ms at most), \(never) not heard")
          if fails && !right { ok = false }
        }
      }
    }
    return ok
  } catch {
    print("FAIL a new clip started while playing: \(error)")
    return false
  }
}

private let clipRate = 48000.0
private let clipBlock = 480

/// Two seconds at a steady level, written as the app writes a take.
private func steadyRecording() throws -> String {
  let made = try TakeFile.create(prefix: "check-new-clip", rate: clipRate, channels: 1)
  let buffer = AVAudioPCMBuffer(pcmFormat: made.file.processingFormat, frameCapacity: 96000)!
  buffer.frameLength = 96000
  for n in 0..<96000 { buffer.floatChannelData![0][n] = 0.3 }
  try made.file.write(from: buffer)
  return made.path
}

/// How many frames after the one it was started at the new clip is first heard, or nil when it isn't in the 0.25 s after it.
private func framesLate(path: String, lead: Int, paced: Bool, prepared: Bool) throws -> Int? {
  let engine = AVAudioEngine()
  let format = AVAudioFormat(standardFormatWithSampleRate: clipRate, channels: 1)!
  try engine.enableManualRenderingMode(.offline, format: format, maximumFrameCount: AVAudioFrameCount(clipBlock))
  let mixer = AVAudioMixerNode()
  engine.attach(mixer)
  engine.connect(mixer, to: engine.mainMixerNode, format: format)
  func clip() throws -> AVAudioPlayerNode {
    let file = try AVAudioFile(forReading: URL(fileURLWithPath: path))
    let player = AVAudioPlayerNode()
    engine.attach(player)
    let stage = clipGainStage(1, engine: engine, live: true)
    connectClip(player, through: stage, to: mixer, format: file.processingFormat, engine: engine)
    // From partway into the recording, as a trimmed clip plays it.
    try scheduleSegment(PlayedSegment(at: 0, offset: 0.4, length: 1.5), on: player, from: file, startAt: 0, faded: FadedPieces())
    return player
  }
  let buffer = AVAudioPCMBuffer(pcmFormat: engine.manualRenderingFormat, frameCapacity: AVAudioFrameCount(clipBlock))!
  func render() throws {
    guard try engine.renderOffline(AVAudioFrameCount(clipBlock), to: buffer) == .success else { throw NSError(domain: "render", code: 0) }
  }
  let stays = try clip()
  try engine.start()
  defer { engine.stop() }
  stays.play()
  // Until the clip that stays is heard, so its own start isn't taken for the new one's.
  var before = 0
  repeat {
    try render()
    before += 1
    if before > 1 { Thread.sleep(forTimeInterval: 0.001) }
  } while buffer.floatChannelData![0][clipBlock - 1] < 0.2 && before < 40

  let comes = try clip()
  if prepared { comes.prepare(withFrameCount: AVAudioFrameCount(clipBlock * 10)) }
  comes.play(at: AVAudioTime(sampleTime: engine.manualRenderingSampleTime + AVAudioFramePosition(lead), atRate: clipRate))
  let began = ProcessInfo.processInfo.systemUptime
  var at = 0
  while at < lead + 12000 {
    // No block before the moment it's for.
    let wait = began + Double(at) / clipRate - ProcessInfo.processInfo.systemUptime
    if paced && wait > 0 { Thread.sleep(forTimeInterval: wait) }
    try render()
    for n in 0..<Int(buffer.frameLength) where buffer.floatChannelData![0][n] > 0.45 { return at + n - lead }
    at += clipBlock
  }
  return nil
}
