import AVFoundation

/// One click of the metronome or the count-in, at timeline time `time`.
struct Click {
  var time: Double
  var accent: Bool
  var medium: Bool
}

/// The metronome and the count-in. When and which clicks play is src/core/timeline.ts `clicksFor`; this queues them.
///
/// Two players take turns, both wired in before the engine starts, so the clicks can change while the song plays
/// (the metronome turned on or off, a new tempo, src/core/run.ts `clickChange`): the new ones are queued on the
/// one that's idle, which starts at the moment of the change as the other goes quiet. Emptying and refilling
/// one player would lose any click due while that was done.
final class ClickTrack {
  private let players = [AVAudioPlayerNode(), AVAudioPlayerNode()]
  /// The player heard now, and the timeline time of its first sample.
  private var heard = 0
  private var origin = 0.0
  /// While a change is waiting for its moment: the other player's first sample, and the host time (seconds) it's heard from.
  private var waiting: (origin: Double, host: Double)?
  private var hush: DispatchSourceTimer?

  private(set) var rate: Double = 0
  private var accent: AVAudioPCMBuffer?
  private var medium: AVAudioPCMBuffer?
  private var beat: AVAudioPCMBuffer?

  /// 0 to 1 (Settings, Click volume).
  var volume: Float = 1 {
    didSet {
      players[heard].volume = volume
      if waiting != nil { players[1 - heard].volume = volume }
    }
  }

  static func makeClick(frequency: Double, rate: Double, loud: Float) -> AVAudioPCMBuffer? {
    guard let format = AVAudioFormat(standardFormatWithSampleRate: rate, channels: 1) else { return nil }
    let frames = AVAudioFrameCount(rate * 0.04)
    guard let buffer = AVAudioPCMBuffer(pcmFormat: format, frameCapacity: frames), let data = buffer.floatChannelData?[0] else { return nil }
    buffer.frameLength = frames
    for i in 0..<Int(frames) {
      let t = Double(i) / rate
      data[i] = Float(sin(2 * Double.pi * frequency * t) * exp(-t * 90)) * loud
    }
    return buffer
  }

  /// Wires the players into `mixer` at `rate`, unless they are already. With the music, so the clicks keep in time with it when it's slowed down.
  func prepare(engine: AVAudioEngine, into mixer: AVAudioNode, rate: Double) {
    for player in players where player.engine == nil {
      engine.attach(player)
      self.rate = 0
    }
    guard rate > 0, rate != self.rate || accent == nil else { return }
    self.rate = rate
    accent = Self.makeClick(frequency: 1760, rate: rate, loud: 0.7)
    medium = Self.makeClick(frequency: 1480, rate: rate, loud: 0.6)
    beat = Self.makeClick(frequency: 1175, rate: rate, loud: 0.5)
    guard let format = accent?.format else { return }
    for player in players { engine.connect(player, to: mixer, format: format) }
  }

  /// Starts at `when` with timeline time `start`, playing the clicks from there on.
  func start(_ clicks: [Click], from start: Double, at when: AVAudioTime) {
    stop()
    queue(clicks, from: start, on: players[heard])
    origin = start
    players[heard].play(at: when)
  }

  /// Plays `clicks` in place of those queued, from timeline time `start`, heard at `when`: `host` in seconds on the
  /// host clock (the check renders with no hardware, where only a sample time can be played at). A change made while another waits takes its place, and the clicks heard now go on until the new moment.
  func change(to clicks: [Click], from start: Double, at when: AVAudioTime, host: Double) {
    settle()
    hush?.cancel()
    let next = players[1 - heard]
    let now = players[heard]
    next.stop()
    next.volume = volume
    queue(clicks, from: start, on: next)
    waiting = (start, host)
    next.play(at: when)
    hush = FadeTimer.start(at: host, length: 0) { _ in now.volume = 0 }
    DispatchQueue.main.asyncAfter(deadline: DispatchTime(uptimeNanoseconds: UInt64(host * 1e9))) { [weak self] in self?.settle() }
  }

  /// Once a change's moment has passed, the player it silenced is stopped and is the idle one.
  private func settle() {
    guard let change = waiting, AVAudioTime.seconds(forHostTime: mach_absolute_time()) >= change.host else { return }
    waiting = nil
    hush?.cancel()
    players[heard].stop()
    heard = 1 - heard
    origin = change.origin
    players[heard].volume = volume
  }

  /// The timeline moved under the clicks by `by` seconds (Loop turned off part way round, src/core/run.ts `onward`).
  func shift(by: Double) {
    origin += by
    if let change = waiting { waiting = (change.origin + by, change.host) }
  }

  func stop() {
    hush?.cancel()
    waiting = nil
    for player in players { player.stop() }
    players[heard].volume = volume
  }

  private func queue(_ clicks: [Click], from start: Double, on player: AVAudioPlayerNode) {
    guard rate > 0, let accent = accent, let medium = medium, let beat = beat else { return }
    for click in clicks where click.time >= start {
      let t = AVAudioFramePosition((click.time - start) * rate)
      player.scheduleBuffer(click.accent ? accent : (click.medium ? medium : beat), at: AVAudioTime(sampleTime: t, atRate: rate))
    }
  }

  /// The timeline time last rendered and the host time (seconds) it goes out at, from the clicks' own count of
  /// samples: the hardware's clock and the host's run a few parts in a million apart, so after minutes of playing,
  /// a place worked out from when playback started is some samples off what is heard. Nil when it can't be read.
  /// Playing has a click player running even with no clicks.
  func rendered() -> (time: Double, host: Double)? {
    settle()
    let player = players[heard]
    guard player.isPlaying, let last = player.lastRenderTime, last.isHostTimeValid, last.isSampleTimeValid,
          let own = player.playerTime(forNodeTime: last), own.isSampleTimeValid, own.sampleRate > 0, own.sampleTime >= 0 else { return nil }
    return (origin + Double(own.sampleTime) / own.sampleRate, AVAudioTime.seconds(forHostTime: last.hostTime))
  }
}
