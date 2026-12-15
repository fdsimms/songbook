import AVFoundation

/// A new file for a take the app makes, written the way a recording is: lossless ALAC in an .m4a, or
/// 16-bit PCM in a .caf where that encoder isn't available. It's in the temporary folder, to be moved
/// into the song like a recording (`Library.importRecording`). Written from float, non-interleaved
/// buffers of `channels` (1 or 2) channels at `rate`.
enum TakeFile {
  static func create(prefix: String, rate: Double, channels: Int) throws -> (file: AVAudioFile, path: String) {
    let count = channels >= 2 ? 2 : 1
    let base = (NSTemporaryDirectory() as NSString).appendingPathComponent("\(prefix)-\(UUID().uuidString)")
    let lossless: [String: Any] = [
      AVFormatIDKey: kAudioFormatAppleLossless,
      AVSampleRateKey: rate,
      AVNumberOfChannelsKey: count,
      AVEncoderBitDepthHintKey: 16,
    ]
    let pcm: [String: Any] = [
      AVFormatIDKey: kAudioFormatLinearPCM,
      AVSampleRateKey: rate,
      AVNumberOfChannelsKey: count,
      AVLinearPCMBitDepthKey: 16,
      AVLinearPCMIsFloatKey: false,
      AVLinearPCMIsBigEndianKey: false,
    ]
    do {
      let path = base + ".m4a"
      return (try AVAudioFile(forWriting: URL(fileURLWithPath: path), settings: lossless, commonFormat: .pcmFormatFloat32, interleaved: false), path)
    } catch {
      let path = base + ".caf"
      return (try AVAudioFile(forWriting: URL(fileURLWithPath: path), settings: pcm, commonFormat: .pcmFormatFloat32, interleaved: false), path)
    }
  }
}

/// Why a fitted version couldn't be rendered, in words for the person.
struct StretchError: LocalizedError {
  let errorDescription: String?
  init(_ text: String) { errorDescription = text }
}

/// A fitted version of a clip (src/core/fit.ts): part of a recording played through Apple's time-pitch,
/// faster or slower at the same pitch and higher or lower at the same speed, rendered offline on an engine
/// of its own so playback isn't disturbed. The rate, the cents and how long the result is are decided in
/// TypeScript (`fitPlan`); this only renders them.
///
/// Checked on a Mac by modules/song-audio/check (its length, where a sound starts in it, and its pitch),
/// since nothing else runs the Swift.
enum Stretch {
  /// The highest overlap the time-pitch takes (3 to 32, 8 by default): the smoothest it sounds, and
  /// rendering offline has the time for it.
  static let overlap: Float = 32

  /// `length` seconds of the file at `path` from `from`, through the time-pitch at `rate` (2 is twice as
  /// fast) and `cents`, handed to `each` a buffer at a time, `outLength` seconds in all at the file's own
  /// rate, in one or two channels (a file with more is mixed to two). The time-pitch's own delay is cut
  /// off the start, so a sound at the clip's start is at the result's start.
  static func render(path: String, from: Double, length: Double, rate: Double, cents: Double, outLength: Double, each: (AVAudioPCMBuffer) throws -> Void) throws {
    guard rate > 0, length > 0, outLength > 0 else { throw StretchError("There's nothing to fit.") }
    let file = try AVAudioFile(forReading: URL(fileURLWithPath: path))
    let sampleRate = file.processingFormat.sampleRate
    let count: AVAudioChannelCount = file.processingFormat.channelCount >= 2 ? 2 : 1
    guard let format = AVAudioFormat(standardFormatWithSampleRate: sampleRate, channels: count) else { throw StretchError("The recording couldn't be read.") }
    let first = max(0, min(file.length, AVAudioFramePosition(from * sampleRate)))
    let last = max(first, min(file.length, AVAudioFramePosition((from + length) * sampleRate)))
    guard last > first else { throw StretchError("Nothing of the recording plays in this clip.") }

    let engine = AVAudioEngine()
    // Manual rendering has to be on before anything is connected, so the graph takes its format.
    try engine.enableManualRenderingMode(.offline, format: format, maximumFrameCount: 4096)
    let player = AVAudioPlayerNode()
    // The mixer takes the file from its own format to the render's (a file with more than two channels to two).
    let input = AVAudioMixerNode()
    let timePitch = AVAudioUnitTimePitch()
    engine.attach(player)
    engine.attach(input)
    engine.attach(timePitch)
    engine.connect(player, to: input, format: file.processingFormat)
    engine.connect(input, to: timePitch, format: format)
    engine.connect(timePitch, to: engine.mainMixerNode, format: format)
    timePitch.rate = Float(rate)
    timePitch.pitch = Float(cents)
    timePitch.overlap = overlap
    player.scheduleSegment(file, startingFrame: first, frameCount: AVAudioFrameCount(last - first), at: nil)

    try engine.start()
    defer {
      player.stop()
      engine.stop()
    }
    player.play()
    guard let buffer = AVAudioPCMBuffer(pcmFormat: engine.manualRenderingFormat, frameCapacity: engine.manualRenderingMaximumFrameCount) else {
      throw StretchError("The recording couldn't be read.")
    }
    // Unconfirmed without a device that `latency` is the whole of the time-pitch's delay at every rate;
    // the Mac check measures where a sound lands, so a difference shows there.
    let skip = max(0, AVAudioFramePosition((timePitch.latency * sampleRate).rounded()))
    let total = skip + max(1, AVAudioFramePosition((outLength * sampleRate).rounded()))
    // Offline rendering has no live input, so a render that produces nothing shouldn't repeat; stop
    // rather than spin if it does.
    var stalls = 0
    while engine.manualRenderingSampleTime < total {
      let at = engine.manualRenderingSampleTime
      let frames = AVAudioFrameCount(min(AVAudioFramePosition(buffer.frameCapacity), total - at))
      switch try engine.renderOffline(frames, to: buffer) {
      case .success:
        let drop = Int(max(0, min(AVAudioFramePosition(buffer.frameLength), skip - at)))
        if drop >= Int(buffer.frameLength) { continue }
        if drop > 0, let data = buffer.floatChannelData {
          let kept = Int(buffer.frameLength) - drop
          for ch in 0..<Int(buffer.format.channelCount) {
            memmove(data[ch], data[ch] + drop, kept * MemoryLayout<Float>.size)
          }
          buffer.frameLength = AVAudioFrameCount(kept)
        }
        try each(buffer)
      case .insufficientDataFromInputNode, .cannotDoInCurrentContext:
        stalls += 1
        if stalls > 100 { throw StretchError("The fitted version couldn't be rendered.") }
      case .error:
        throw StretchError("The fitted version couldn't be rendered.")
      @unknown default:
        throw StretchError("The fitted version couldn't be rendered.")
      }
    }
  }

  /// `render` written to a new file (`TakeFile`); returns its path.
  static func write(path: String, from: Double, length: Double, rate: Double, cents: Double, outLength: Double) throws -> String {
    let source = try AVAudioFile(forReading: URL(fileURLWithPath: path))
    let channels = source.processingFormat.channelCount >= 2 ? 2 : 1
    let made = try TakeFile.create(prefix: "fitted", rate: source.processingFormat.sampleRate, channels: channels)
    try render(path: path, from: from, length: length, rate: rate, cents: cents, outLength: outLength) { buffer in
      try made.file.write(from: buffer)
    }
    // Releasing the file closes it, writing its header, before JS moves it.
    return made.path
  }
}
