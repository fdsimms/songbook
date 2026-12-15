import AVFoundation

/// Changing what a node plays into while the engine runs. A player upstream of a connection that is
/// broken, even for an instant, goes silent for good: it still says it's playing, and reconnecting,
/// `play()` and rescheduling don't bring it back until it's loaded again. So never `disconnectNodeOutput`
/// a node with players behind it: `hold` it on a path that stays connected (a mixer that leads to the
/// output), change what's downstream, then `join` it to the new path. check/main.swift plays through both.
enum LiveWiring {
  /// Leaves `source` connected to `keep` alone, so what it used to play into can be taken apart.
  static func hold(_ source: AVAudioNode, on keep: AVAudioMixerNode, engine: AVAudioEngine, format: AVAudioFormat) {
    engine.connect(source, to: keep, fromBus: 0, toBus: 0, format: format)
  }

  /// Connects `source`, held on `keep`, to `points` as well. From `hold`'s single connection:
  /// AVAudioEngine throws when one set of several connections is replaced by another.
  static func join(_ source: AVAudioNode, to points: [AVAudioConnectionPoint], keeping keep: AVAudioMixerNode, engine: AVAudioEngine, format: AVAudioFormat) {
    engine.connect(source, to: points + [AVAudioConnectionPoint(node: keep, bus: 0)], fromBus: 0, format: format)
  }
}
