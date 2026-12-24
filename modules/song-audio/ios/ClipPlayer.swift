import AVFoundation

/// The gain stage a clip with its own volume (`ClipRecord.gain`) plays through, between its player and
/// its track's chain, so the track's effects hear the clip at its new level. Nil at 1, when the player
/// goes straight to the chain, unless `live`: playback makes one for every clip, so `setClipGains` can
/// change a clip's volume while it plays (a stage can't be added to a running engine without a glitch). It is an `AVAudioUnitEQ` with its one band bypassed, using its overall
/// gain, like `TrackChain.trim`, and carries the same open risk: unconfirmed from Apple's docs that
/// `globalGain` applies while every band is bypassed. If a clip's volume is never heard, that's why.
/// `globalGain` goes from -96 to +24 dB, so -36 to +12 fits.
func clipGainStage(_ gain: Double, engine: AVAudioEngine, live: Bool = false) -> AVAudioUnitEQ? {
  guard gain > 0, live || abs(gain - 1) > 1e-6 else { return nil }
  let stage = AVAudioUnitEQ(numberOfBands: 1)
  stage.bands[0].bypass = true
  stage.bypass = false
  stage.globalGain = Float(20 * log10(gain))
  engine.attach(stage)
  return stage
}

/// Connects a clip's player to its track's chain, through its gain stage when it has one.
func connectClip(_ player: AVAudioPlayerNode, through stage: AVAudioUnitEQ?, to mixer: AVAudioNode, format: AVAudioFormat, engine: AVAudioEngine) {
  if let stage {
    engine.connect(player, to: stage, format: format)
    engine.connect(stage, to: mixer, format: format)
  } else {
    engine.connect(player, to: mixer, format: format)
  }
}

/// Turns something down at a moment, off the main queue: an edit is heard while the screen is still drawing it,
/// and the main queue can be busy for longer than a crossfade lasts. Strict, since a timer iOS may put off by a
/// tenth of its wait would leave a clip sounding over the one that took its place.
enum FadeTimer {
  static let queue = DispatchQueue(label: "tinpan.fades", qos: .userInteractive)
  static let step = 0.002

  /// Calls `turn` with how much is left, from just under 1 down to 0, over `length` seconds from host time `at` (seconds); once, with 0, when `length` is 0.
  static func start(at: Double, length: Double, turn: @escaping (Double) -> Void) -> DispatchSourceTimer {
    let timer = DispatchSource.makeTimerSource(flags: .strict, queue: queue)
    let steps = max(1, Int((length / step).rounded()))
    var done = 0
    timer.setEventHandler { [weak timer] in
      done += 1
      turn(max(0, 1 - Double(done) / Double(steps)))
      if done >= steps { timer?.cancel() }
    }
    timer.schedule(deadline: DispatchTime(uptimeNanoseconds: UInt64(max(0, at) * 1e9)), repeating: step, leeway: .nanoseconds(0))
    timer.resume()
    return timer
  }
}

/// A clip's player on its way out while the song plays on: something else plays in its place, or nothing does.
/// It is turned down by its gain stage rather than stopped, since a stop is at once and cuts mid-sound, and
/// taken off the engine once it has been silent a while.
final class ClipLeaving {
  let player: AVAudioPlayerNode
  let stage: AVAudioUnitEQ?
  /// The host time, in seconds, it is silent from.
  private(set) var gone: Double = .infinity
  private let level: Float
  private var timer: DispatchSourceTimer?

  init(player: AVAudioPlayerNode, stage: AVAudioUnitEQ?) {
    self.player = player
    self.stage = stage
    level = stage?.globalGain ?? 0
  }

  deinit { timer?.cancel() }

  /// Down to nothing over `fade` seconds from host time `at` (seconds). Said again, the new time takes the old one's place.
  func leave(at: Double, fade: Double) {
    timer?.cancel()
    gone = at + fade
    timer = FadeTimer.start(at: at, length: fade) { [player, stage, level] left in Self.turn(player, stage, level: level, left: left) }
  }

  /// `left` of the clip's own `level` (dB), from 1 to 0. The player's own volume as well at 0: it reaches the
  /// mixer only when nothing is between them, which the stage is.
  static func turn(_ player: AVAudioPlayerNode, _ stage: AVAudioUnitEQ?, level: Float, left: Double) {
    stage?.globalGain = left <= 0 ? -96 : max(-96, level + Float(20 * log10(left)))
    if stage == nil || left <= 0 { player.volume = Float(max(0, left)) }
  }

  /// Off the engine, stopped first.
  func detach(from engine: AVAudioEngine) {
    timer?.cancel()
    player.stop()
    if player.engine != nil { engine.detach(player) }
    if let stage = stage, stage.engine != nil { engine.detach(stage) }
  }
}
