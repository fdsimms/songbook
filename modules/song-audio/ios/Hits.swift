import AVFoundation

/// The drum sounds heard the moment a pad or a row's name is tapped (src/state/drumAudio.ts), while the
/// Drums editor is on screen: each sound's samples held in memory, played on a few players of their own
/// wired straight into the main mixer, so a tap only queues a buffer on a player that is already there.
/// Loading the sound as a clip instead stopped the engine, rebuilt the graph and started it again on
/// every tap, which was heard as a long delay. The players are never part of a `load`, so a song
/// loaded or played meanwhile leaves them alone. check/main.swift plays them.
final class LiveHits {
  /// Players taken in turn, so a hit rings on under the next instead of being cut off by it.
  static let voices = 6

  private var players: [AVAudioPlayerNode] = []
  private var buffers: [AVAudioPCMBuffer] = []
  private var next = 0

  var armed: Bool { !players.isEmpty }

  /// Each file's samples, in the order given.
  static func read(_ paths: [String]) throws -> [AVAudioPCMBuffer] {
    try paths.map { path in
      let file = try AVAudioFile(forReading: URL(fileURLWithPath: path))
      guard let buffer = AVAudioPCMBuffer(pcmFormat: file.processingFormat, frameCapacity: AVAudioFrameCount(file.length)) else {
        throw NSError(domain: "hits", code: 1)
      }
      try file.read(into: buffer)
      return buffer
    }
  }

  /// Holds `buffers` (all in one format) to be played by index, and wires the players in if they aren't
  /// already. Again with new buffers only swaps what they hold.
  func arm(buffers: [AVAudioPCMBuffer], engine: AVAudioEngine) {
    // The players are wired in the buffers' format, so another format needs them wired again.
    if let held = self.buffers.first?.format, let given = buffers.first?.format, held != given { disarm(engine: engine) }
    self.buffers = buffers
    if players.isEmpty { attach(to: engine) }
  }

  /// Plays sound `index` now. Nothing happens while the engine isn't running (a player started then
  /// raises an exception) or no sounds are held.
  func hit(_ index: Int, engine: AVAudioEngine) {
    guard engine.isRunning, index >= 0, index < buffers.count, !players.isEmpty else { return }
    let player = players[next]
    next = (next + 1) % players.count
    player.stop()
    player.scheduleBuffer(buffers[index], at: nil, options: [], completionHandler: nil)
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
    buffers = []
    next = 0
  }

  private func attach(to engine: AVAudioEngine) {
    guard let format = buffers.first?.format else { return }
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
