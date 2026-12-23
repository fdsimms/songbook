import AVFoundation

/// src/core/songBeat.ts `NativeBeat`: the song's tempo in quarter notes a minute, its time signature, and
/// where bar 1 starts in seconds.
struct SongBeat: Equatable {
  var tempo: Double
  var beats: Double
  var unit: Int
  var barOne: Double

  /// src/core/songBeat.ts `beatPosition`: change one, change the other.
  func position(at t: Double) -> (at: Double, bar: Double) {
    let at = (t - barOne) * tempo / 60
    let bar = beats * 4 / Double(max(1, unit))
    return (at, (at / bar + 1e-6).rounded(.down) * bar)
  }
}

/// Tells plugins from other apps, effects and instruments, the song's tempo and where in it they're playing,
/// so an arpeggiator or a synced echo keeps to the song. A plugin asks through the two blocks a host sets on it
/// (AUAudioUnit.h, `musicalContextBlock` and `transportStateBlock`) while it renders, and neither says which
/// moment is being asked about: a render observer on each plugin works that out as each render begins.
///
/// One of these for playback, following the transport, and one for each mix or sound made offline, moved along
/// by whoever renders it. Takes nothing from Expo, so modules/song-audio/check runs it.
///
/// Unconfirmed without a device: that iOS passes the answers on to a plugin running in its own process.
final class PluginClock {
  /// The transport, as SongAudioModule keeps it.
  struct Transport {
    var running = false
    var startAt = 0.0
    var startHost: UInt64 = 0
    /// Song seconds a second.
    var rate = 1.0
    var loopStart = 0.0
    var loopLength = 0.0

    func time(at host: UInt64) -> Double {
      guard running else { return startAt }
      return startAt + rate * (AVAudioTime.seconds(forHostTime: host) - AVAudioTime.seconds(forHostTime: startHost))
    }
  }

  fileprivate struct State {
    var beat: SongBeat?
    var transport = Transport()
    /// Where an offline render has got to; nil for playback.
    var offline: Double?
    /// Goes up with every change, so each plugin takes its place afresh.
    var version = 0
  }

  private let lock = NSLock()
  private var state = State()
  private var readers: [ObjectIdentifier: Weak] = [:]

  private struct Weak { weak var reader: PluginClockReader? }

  private func change(_ make: (inout State) -> Void) {
    lock.lock()
    make(&state)
    state.version += 1
    lock.unlock()
  }

  /// The song's tempo and beat, nil when it has none: plugins then keep to their own.
  func set(beat: SongBeat?) {
    lock.lock()
    let same = state.beat == beat
    lock.unlock()
    if !same { change { $0.beat = beat } }
  }

  func set(transport: Transport) {
    change { $0.transport = transport }
  }

  /// For an offline render: the next piece rendered starts at `time` in the song.
  func move(to time: Double) {
    change { $0.offline = time }
  }

  /// The state now, or nil when it's being changed this instant: the render thread never waits.
  fileprivate func read() -> State? {
    guard lock.try() else { return nil }
    defer { lock.unlock() }
    return state
  }

  /// Has `unit` told the song's time, at `rate` samples a second. Before it's attached to an engine, since a
  /// plugin takes the blocks when it gets ready to render. Again with the same unit only changes its rate.
  /// On the main queue for playback's; an offline render's clock is only used where it renders.
  func follow(_ unit: AVAudioUnit, rate: Double) {
    let au = unit.auAudioUnit
    readers = readers.filter { $0.value.reader != nil }
    if let known = readers[ObjectIdentifier(au)]?.reader {
      known.rate = rate
      return
    }
    // The unit's blocks keep the reader, and the reader this clock, so all three go with the unit.
    let reader = PluginClockReader(clock: self, rate: rate)
    readers[ObjectIdentifier(au)] = Weak(reader: reader)
    _ = au.token(byAddingRenderObserver: { flags, stamp, _, _ in
      if flags.contains(.unitRenderAction_PreRender) { reader.began(stamp.pointee) }
    })
    au.musicalContextBlock = { tempo, beats, unit, position, toNextBeat, bar in
      guard let beat = reader.beat else { return false }
      let (at, barAt) = beat.position(at: reader.time)
      tempo?.pointee = beat.tempo
      beats?.pointee = beat.beats
      unit?.pointee = beat.unit
      position?.pointee = at
      toNextBeat?.pointee = Int(((at.rounded(.up) - at) * 60 / beat.tempo * reader.rate).rounded())
      bar?.pointee = barAt
      return true
    }
    au.transportStateBlock = { flags, sample, cycleStart, cycleEnd in
      var now: AUHostTransportStateFlags = reader.moving ? [.moving] : []
      if reader.changed { now.insert(.changed) }
      flags?.pointee = now
      sample?.pointee = reader.time * reader.rate
      cycleStart?.pointee = 0
      cycleEnd?.pointee = 0
      return true
    }
  }
}

/// Where in the song one plugin's render is, worked out as each render begins. Read on the render thread.
final class PluginClockReader {
  private let clock: PluginClock
  var rate: Double
  private(set) var beat: SongBeat?
  private(set) var time = 0.0
  private(set) var moving = false
  /// Whether playback started, stopped or jumped since the last render.
  private(set) var changed = false
  private var state = PluginClock.State()
  /// The time and sample the render's place is counted on from, so it moves by exactly what's rendered.
  private var from: (time: Double, sample: Double, version: Int)?
  /// How far that may drift from the transport's own clock before it's taken afresh.
  private static let drift = 0.05

  fileprivate init(clock: PluginClock, rate: Double) {
    self.clock = clock
    self.rate = rate
    if let now = clock.read() { beat = now.beat }
  }

  fileprivate func began(_ stamp: AudioTimeStamp) {
    if let now = clock.read() { state = now }
    beat = state.beat
    let sample = stamp.mSampleTime
    let was = (time: time, moving: moving)
    let transport = state.transport
    var t: Double
    if let offline = state.offline {
      moving = true
      t = counted(sample) ?? start(at: offline, sample)
    } else if transport.running {
      moving = true
      // A node before the speed change may have no host time of its own: the moment it's asked is close.
      let host = stamp.mFlags.contains(.hostTimeValid) && stamp.mHostTime > 0 ? stamp.mHostTime : mach_absolute_time()
      let clockSays = transport.time(at: host)
      t = counted(sample) ?? start(at: clockSays, sample)
      if abs(t - clockSays) > Self.drift { t = start(at: clockSays, sample) }
      // Round a loop every pass is where that part of the song is (`moveSweeps`).
      if transport.loopLength > 0, t >= transport.loopStart {
        t = transport.loopStart + fmod(t - transport.loopStart, transport.loopLength)
      }
    } else {
      moving = false
      from = nil
      t = transport.startAt
    }
    time = t
    changed = moving != was.moving || (moving && (t < was.time || t > was.time + 0.5))
  }

  /// The time counted on from the last place taken, or nil when there's none since the clock last changed.
  private func counted(_ sample: Double) -> Double? {
    guard let from = from, from.version == state.version, rate > 0, sample >= from.sample else { return nil }
    return from.time + (sample - from.sample) / rate
  }

  private func start(at t: Double, _ sample: Double) -> Double {
    from = (t, sample, state.version)
    return t
  }
}
