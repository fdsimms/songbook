import AVFoundation

/// The drum sounds and 808 notes heard the moment a pad, a row's name or a lane cell is tapped
/// (src/state/drumAudio.ts), while the Drums editor is on screen: each sound's samples held in memory, played on a few players of their own
/// wired straight into the main mixer, so a tap only queues a buffer on a player that is already there.
/// Loading the sound as a clip instead stopped the engine, rebuilt the graph and started it again on
/// every tap, which was heard as a long delay. The players are never part of a `load`, so a song
/// loaded or played meanwhile leaves them alone. check/main.swift plays them.
final class LiveHits {
  /// Players taken in turn, so a hit rings on under the next instead of being cut off by it.
  static let voices = 6

  private var players: [AVAudioPlayerNode] = []
  /// Each sound's samples by the file they came from, all in `format`.
  private var buffers: [String: AVAudioPCMBuffer] = [:]
  private var format: AVAudioFormat?
  private var next = 0

  var armed: Bool { !players.isEmpty }

  /// A file's samples.
  static func read(_ path: String) throws -> AVAudioPCMBuffer {
    let file = try AVAudioFile(forReading: URL(fileURLWithPath: path))
    guard let buffer = AVAudioPCMBuffer(pcmFormat: file.processingFormat, frameCapacity: AVAudioFrameCount(file.length)) else {
      throw NSError(domain: "hits", code: 1)
    }
    try file.read(into: buffer)
    return buffer
  }

  /// A copy of a sound's samples, `level` times as loud. Nil when there's no memory for one or its samples aren't floats, which a file's always are here.
  private static func scaled(_ buffer: AVAudioPCMBuffer, by level: Float) -> AVAudioPCMBuffer? {
    guard let from = buffer.floatChannelData, let copy = AVAudioPCMBuffer(pcmFormat: buffer.format, frameCapacity: buffer.frameLength), let to = copy.floatChannelData else { return nil }
    copy.frameLength = buffer.frameLength
    // An interleaved buffer has its channels side by side in one run of samples.
    let runs = buffer.format.isInterleaved ? 1 : Int(buffer.format.channelCount)
    let samples = Int(buffer.frameLength) * buffer.stride
    for run in 0..<runs {
      for n in 0..<samples { to[run][n] = from[run][n] * level }
    }
    return copy
  }

  /// Holds each of `paths`' samples to be played by `hit`, and wires the players in if they aren't already.
  func arm(paths: [String], engine: AVAudioEngine) throws {
    for path in paths where buffers[path] == nil { try hold(path, engine: engine) }
  }

  /// Plays the sound in `path` now, `gain` times as loud as it's written (1 at most, which only the very hardest hit on a turned-up row would pass), reading it first if it isn't held. Nothing happens while the engine
  /// isn't running (a player started then raises an exception) or nothing is armed.
  func hit(_ path: String, gain: Double = 1, engine: AVAudioEngine) throws {
    guard engine.isRunning, armed else { return }
    if buffers[path] == nil { try hold(path, engine: engine) }
    guard let held = buffers[path], !players.isEmpty else { return }
    // The samples themselves are made quieter, not the player: with its volume set to a half, a hit came in at 0.81 of
    // full over its first 10 ms (measured by check/main.swift), which is a drum's whole attack. The mixer most likely
    // eases into a player's new volume.
    let level = Float(min(1, max(0, gain)))
    let buffer = level == 1 ? held : Self.scaled(held, by: level) ?? held
    let player = players[next]
    next = (next + 1) % players.count
    player.stop()
    player.scheduleBuffer(buffer, at: nil, options: [], completionHandler: nil)
    player.play()
  }

  /// New players on the engine that replaced the old one (`rebuildEngine` detached them all): a player
  /// taken off an engine isn't trusted to sound again (LiveWiring.swift).
  func move(to engine: AVAudioEngine) {
    guard armed else { return }
    players = []
    attach(to: engine)
  }

  func disarm(engine: AVAudioEngine) {
    for player in players where player.engine === engine {
      player.stop()
      engine.disconnectNodeOutput(player)
      engine.detach(player)
    }
    players = []
    buffers = [:]
    format = nil
    next = 0
  }

  /// Reads `path` and holds it. The players are wired in the first sound's format, so one in another format
  /// has them wired again in its own, and the sounds held before are let go (they'd no longer play).
  private func hold(_ path: String, engine: AVAudioEngine) throws {
    let buffer = try Self.read(path)
    if let held = format, held != buffer.format { disarm(engine: engine) }
    buffers[path] = buffer
    if format == nil { format = buffer.format }
    if players.isEmpty { attach(to: engine) }
  }

  private func attach(to engine: AVAudioEngine) {
    guard let format = format else { return }
    let mixer = engine.mainMixerNode
    for _ in 0..<Self.voices {
      let player = AVAudioPlayerNode()
      engine.attach(player)
      // A mixer input of its own, leaving the clips' and the synth's connections alone.
      engine.connect(player, to: mixer, fromBus: 0, toBus: mixer.nextAvailableInputBus, format: format)
      players.append(player)
    }
  }
}
