import AVFoundation

/// A stretch of an audio file placed in a new one: `length` seconds of `path` from `from`, at `at` seconds
/// into the new file, ramped in a straight line up from silence over its first `fadeIn` seconds and down
/// to silence over its last `fadeOut`. src/core/albumMaster.ts `Piece` decides all of it.
struct JoinPiece {
  var path: String
  var from: Double
  var length: Double
  var at: Double
  var fadeIn: Double
  var fadeOut: Double
}

/// Why a file couldn't be put together, in words for the person.
enum JoinError: LocalizedError {
  case unreadable
  case wrongRate

  var errorDescription: String? {
    switch self {
    case .unreadable: return "A song's mix couldn't be read."
    case .wrongRate: return "A song's mix wasn't at the rate it was rendered at."
    }
  }
}

/// The files Share mix and Share album write: their settings, and where they go.
enum ExportFile {
  /// "wav" is 32-bit float (stems, and the renders an album is put together from, which can't clip),
  /// "wav24" 24-bit integer (a shared mix), "lossless" ALAC and anything else AAC, both in an .m4a.
  static func settings(format: String, rate: Double) -> [String: Any] {
    switch format {
    case "wav":
      // Float, so a stem louder than full scale is kept whole rather than clipped.
      return [
        AVFormatIDKey: kAudioFormatLinearPCM,
        AVSampleRateKey: rate,
        AVNumberOfChannelsKey: 2,
        AVLinearPCMBitDepthKey: 32,
        AVLinearPCMIsFloatKey: true,
        AVLinearPCMIsBigEndianKey: false,
        AVLinearPCMIsNonInterleaved: false,
      ]
    case "wav24":
      // A shared mix: 24-bit integer, which distributors and mastering services take (32-bit float often isn't).
      return [
        AVFormatIDKey: kAudioFormatLinearPCM,
        AVSampleRateKey: rate,
        AVNumberOfChannelsKey: 2,
        AVLinearPCMBitDepthKey: 24,
        AVLinearPCMIsFloatKey: false,
        AVLinearPCMIsBigEndianKey: false,
        AVLinearPCMIsNonInterleaved: false,
      ]
    case "lossless":
      return [
        AVFormatIDKey: kAudioFormatAppleLossless,
        AVSampleRateKey: rate,
        AVNumberOfChannelsKey: 2,
        AVEncoderBitDepthHintKey: 24,
      ]
    default:
      return [
        AVFormatIDKey: kAudioFormatMPEG4AAC,
        AVSampleRateKey: rate,
        AVNumberOfChannelsKey: 2,
        AVEncoderBitRateKey: 256_000,
      ]
    }
  }

  /// `<temp>/Exports/<name>.wav` or `.m4a`, with any file already there removed.
  static func path(name: String, format: String) throws -> String {
    let folder = (NSTemporaryDirectory() as NSString).appendingPathComponent("Exports")
    try FileManager.default.createDirectory(atPath: folder, withIntermediateDirectories: true)
    let path = (folder as NSString).appendingPathComponent(format == "wav" || format == "wav24" ? "\(name).wav" : "\(name).m4a")
    try? FileManager.default.removeItem(atPath: path)
    return path
  }

  /// A file to write two channels of float samples at `rate` to.
  static func create(name: String, format: String, rate: Double) throws -> (file: AVAudioFile, path: String) {
    let location = try Self.path(name: name, format: format)
    let file = try AVAudioFile(forWriting: URL(fileURLWithPath: location), settings: Self.settings(format: format, rate: rate), commonFormat: .pcmFormatFloat32, interleaved: false)
    return (file, location)
  }
}

/// Puts a new file together from pieces of others (an album's songs, each rendered once): every piece
/// copied to where it goes with its ramps, overlapping pieces added together, silence wherever none
/// plays, `length` seconds in all. Written a block at a time, so a whole album never sits in memory.
/// The pieces must be at `rate`, one or two channels (one is played in both).
enum Join {
  static let block: AVAudioFrameCount = 65536

  static func write(pieces: [JoinPiece], length: Double, name: String, format: String, rate: Double) throws -> String {
    let made = try ExportFile.create(name: name, format: format, rate: rate)
    try render(pieces: pieces, length: length, rate: rate) { try made.file.write(from: $0) }
    return made.path
  }

  /// Hands each block of the joined file to `each`, in order: two channels, float, at `rate`.
  static func render(pieces: [JoinPiece], length: Double, rate: Double, each: (AVAudioPCMBuffer) throws -> Void) throws {
    guard let outFormat = AVAudioFormat(standardFormatWithSampleRate: rate, channels: 2) else { throw JoinError.unreadable }
    let total = AVAudioFramePosition((length * rate).rounded())
    // Each piece in frames of the new file, opened once.
    let placed: [(piece: JoinPiece, file: AVAudioFile, start: AVAudioFramePosition, frames: AVAudioFramePosition, source: AVAudioFramePosition)] = try pieces.map { piece in
      let file: AVAudioFile
      do { file = try AVAudioFile(forReading: URL(fileURLWithPath: piece.path)) } catch { throw JoinError.unreadable }
      if file.processingFormat.sampleRate != rate { throw JoinError.wrongRate }
      let source = AVAudioFramePosition((piece.from * rate).rounded())
      let frames = max(0, min(AVAudioFramePosition((piece.length * rate).rounded()), file.length - source))
      return (piece, file, AVAudioFramePosition((piece.at * rate).rounded()), frames, source)
    }
    var position: AVAudioFramePosition = 0
    while position < total {
      let count = AVAudioFrameCount(min(AVAudioFramePosition(block), total - position))
      guard let out = AVAudioPCMBuffer(pcmFormat: outFormat, frameCapacity: count), let outData = out.floatChannelData else { throw JoinError.unreadable }
      out.frameLength = count
      for ch in 0..<2 { outData[ch].update(repeating: 0, count: Int(count)) }
      for p in placed {
        // The part of the piece in this block, as frames into the piece.
        let first = max(position, p.start) - p.start
        let last = min(position + AVAudioFramePosition(count), p.start + p.frames) - p.start
        if last <= first { continue }
        let n = AVAudioFrameCount(last - first)
        guard let input = AVAudioPCMBuffer(pcmFormat: p.file.processingFormat, frameCapacity: n), let inData = input.floatChannelData else { throw JoinError.unreadable }
        do {
          p.file.framePosition = p.source + first
          try p.file.read(into: input, frameCount: n)
        } catch { throw JoinError.unreadable }
        let channels = Int(p.file.processingFormat.channelCount)
        let fadeIn = p.piece.fadeIn * rate
        let fadeOut = p.piece.fadeOut * rate
        let into = Int(p.start + first - position)
        for i in 0..<Int(input.frameLength) {
          let k = Double(first) + Double(i)
          var gain = 1.0
          if fadeIn > 0 && k < fadeIn { gain *= k / fadeIn }
          if fadeOut > 0 && k > Double(p.frames) - fadeOut { gain *= max(0, Double(p.frames) - k) / fadeOut }
          for ch in 0..<2 {
            outData[ch][into + i] += Float(gain) * inData[min(ch, channels - 1)][i]
          }
        }
      }
      try each(out)
      position += AVAudioFramePosition(count)
    }
  }
}
