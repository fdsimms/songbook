import AVFoundation

/// Why an instrument's sound couldn't be made, in words for the person.
struct InstrumentError: LocalizedError {
  let errorDescription: String?
  init(_ text: String) { errorDescription = text }
}

/// A Keys track's notes played through an instrument from another app (an Audio Unit) into a file, faster than
/// real time, on an engine of its own so playback isn't disturbed. Which notes, when each starts and stops, how
/// long the file is and where its level is rounded off are decided in TypeScript (src/core/instruments.ts);
/// this only sends them and writes what comes back.
///
/// Takes a unit that's already open and nothing from Expo, so modules/song-audio/check runs it on a Mac, with
/// Apple's own instrument in place of another app's.
enum InstrumentRender {
  /// One MIDI message and when it's sent, in seconds from the start of the file.
  struct Event {
    let at: Double
    let status: UInt8
    let d1: UInt8
    let d2: UInt8
  }

  /// src/core/instruments.ts `instrumentEvents`: time, status and two data bytes, message after message.
  static func events(_ flat: [Double]) -> [Event] {
    stride(from: 0, to: flat.count - flat.count % 4, by: 4).map { i in
      Event(at: flat[i], status: byte(flat[i + 1], 0xFF), d1: byte(flat[i + 2], 0x7F), d2: byte(flat[i + 3], 0x7F))
    }
  }

  private static func byte(_ value: Double, _ most: Double) -> UInt8 {
    UInt8(value.isFinite ? min(most, max(0, value)) : 0)
  }

  /// Settles what the instrument gives out at `rate`: stereo, else mono. Nil when it gives neither, so it's
  /// left out rather than wired in a way AVAudioEngine refuses (by raising an exception Swift can't catch).
  static func outputFormat(_ unit: AVAudioUnit, rate: Double) -> AVAudioFormat? {
    let busses = unit.auAudioUnit.outputBusses
    guard busses.count > 0, rate > 0 else { return nil }
    for channels: AVAudioChannelCount in [2, 1] {
      guard let format = AVAudioFormat(standardFormatWithSampleRate: rate, channels: channels) else { continue }
      if (try? busses[0].setFormat(format)) != nil { return format }
    }
    return nil
  }

  /// Frames rendered at a time. An event sent as "immediately" plus an offset is acted on that far into the
  /// next render, for offsets under 4096 (AUAudioUnit.h, `AUEventSampleTimeImmediate`).
  private static let piece = 512
  /// Seconds rendered before the first note and dropped, for settings that take a moment to arrive.
  private static let lead = 0.25
  /// Below this nothing at all came out.
  private static let silence: Float = 0.000001

  /// `src/core/noteSound.ts` `softClip` with its own knee: unchanged below `knee`, never past `top`.
  static func rounded(_ x: Float, knee: Float, top: Float) -> Float {
    let a = abs(x)
    if a <= knee { return x }
    let room = top - knee
    let y = knee + room * tanh((a - knee) / room)
    return x < 0 ? -y : y
  }

  /// Plays `events` through `unit` and writes `seconds` of it, stereo at `rate`, to a new file (`TakeFile`);
  /// returns its path, or nil once `cancelled` says to stop. `progress` is told how far along it is, 0 to 1.
  ///
  /// A sampler reads its sounds from disk after it's opened, and has no way to say when it's ready: it's given
  /// a moment first, and when a second of the first note comes back as nothing at all it's given longer and
  /// played again. Unconfirmed without a device: that a second or two is enough for a large one, and that one
  /// that streams from disk as it plays keeps up with being played faster than real time.
  static func write(unit: AVAudioUnit, events: [Event], seconds: Double, rate: Double, knee: Double, top: Double, beat: SongBeat?, cancelled: () -> Bool, progress: (Double) -> Void) throws -> String? {
    guard let first = events.first, seconds > 0 else { throw InstrumentError("There are no notes to play.") }
    guard let format = AVAudioFormat(standardFormatWithSampleRate: rate, channels: 2) else { throw InstrumentError("The sound couldn't be written.") }
    unit.auAudioUnit.isRenderingOffline = true
    let engine = AVAudioEngine()
    // Manual rendering has to be on before anything is connected, so the graph takes its format.
    try engine.enableManualRenderingMode(.offline, format: format, maximumFrameCount: 4096)
    guard let own = outputFormat(unit, rate: rate) else { throw InstrumentError("It doesn't give stereo or mono sound.") }
    // The song's tempo, for an arpeggiator or an echo that keeps to it.
    let clock = PluginClock()
    clock.set(beat: beat)
    clock.move(to: -lead)
    clock.follow(unit, rate: rate)
    engine.attach(unit)
    engine.connect(unit, to: engine.mainMixerNode, format: own)
    guard let send = unit.auAudioUnit.scheduleMIDIEventBlock else { throw InstrumentError("It doesn't play notes sent to it.") }
    try engine.start()
    defer {
      engine.stop()
      engine.disconnectNodeOutput(unit)
      engine.detach(unit)
    }
    guard let buffer = AVAudioPCMBuffer(pcmFormat: engine.manualRenderingFormat, frameCapacity: AVAudioFrameCount(piece)) else {
      throw InstrumentError("The sound couldn't be written.")
    }
    // What the instrument takes to answer is cut off the start with the lead, so a note is where it was put.
    let before = Int((lead * rate).rounded())
    let skip = before + Int((max(0, unit.auAudioUnit.latency) * rate).rounded())
    let total = skip + max(1, Int((seconds * rate).rounded()))
    let heardBy = min(total, skip + Int((first.at + 1) * rate))
    let waits = [0.5, 1.5, 3]

    for (attempt, wait) in waits.enumerated() {
      Thread.sleep(forTimeInterval: wait)
      let lastTry = attempt == waits.count - 1
      let made = try TakeFile.create(prefix: "notes", rate: rate, channels: 2)
      var peak: Float = 0
      var done = 0
      var next = 0
      var stalls = 0
      var again = false
      var kept = false
      defer { if !kept { try? FileManager.default.removeItem(atPath: made.path) } }
      while done < total {
        if cancelled() { return nil }
        let frames = min(piece, total - done)
        while next < events.count {
          let offset = before + Int((events[next].at * rate).rounded()) - done
          if offset >= frames { break }
          var bytes: [UInt8] = [events[next].status, events[next].d1, events[next].d2]
          send(AUEventSampleTimeImmediate + AUEventSampleTime(max(0, offset)), 0, 3, &bytes)
          next += 1
        }
        clock.move(to: Double(done - before) / rate)
        switch try engine.renderOffline(AVAudioFrameCount(frames), to: buffer) {
        case .success: break
        case .insufficientDataFromInputNode, .cannotDoInCurrentContext:
          stalls += 1
          if stalls > 100 { throw InstrumentError("It stopped answering.") }
          continue
        case .error: throw InstrumentError("It stopped answering.")
        @unknown default: throw InstrumentError("It stopped answering.")
        }
        let drop = max(0, min(Int(buffer.frameLength), skip - done))
        done += Int(buffer.frameLength)
        if let data = buffer.floatChannelData {
          let left = Int(buffer.frameLength) - drop
          for ch in 0..<Int(buffer.format.channelCount) {
            for i in 0..<left {
              let x = data[ch][i + drop]
              peak = max(peak, abs(x))
              data[ch][i] = rounded(x, knee: Float(knee), top: Float(top))
            }
          }
          buffer.frameLength = AVAudioFrameCount(left)
        }
        if buffer.frameLength > 0 { try made.file.write(from: buffer) }
        if !lastTry, done >= heardBy, peak < silence {
          again = true
          break
        }
        progress(Double(done) / Double(total))
      }
      if !again && peak >= silence {
        kept = true
        return made.path
      }
      // Every key up before the notes are played again.
      for controller: UInt8 in [64, 123, 120] {
        var bytes: [UInt8] = [0xB0, controller, 0]
        send(AUEventSampleTimeImmediate, 0, 3, &bytes)
      }
    }
    throw InstrumentError("It made no sound from these notes. Open its controls and check that it's ready to play.")
  }
}
