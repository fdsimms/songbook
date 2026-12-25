import AVFoundation

/// Records what the engine sends to the speaker while the microphone records (src/core/songRemoval.ts), from the main
/// mixer, clicks and all: the very samples the microphone then hears late and through the room. Written to the
/// temporary folder, since it's of no use once the song has been taken out. Best effort: when it can't be made or
/// written to, the recording goes on and is simply left as it is.
final class PlayedTap {
  private let lock = NSLock()
  private var file: AVAudioFile?
  private var path = ""
  private weak var node: AVAudioNode?
  private var first: UInt64?
  /// The sample time the next buffer should start at, so one the system dropped leaves a gap as long as itself.
  private var due: AVAudioFramePosition?
  private var rate = 0.0

  /// Deletes temporary files the app was closed before it was done with, as it opens, by how their names start.
  static func removeLeftovers(_ prefixes: [String]) {
    let folder = NSTemporaryDirectory()
    for name in (try? FileManager.default.contentsOfDirectory(atPath: folder)) ?? [] where prefixes.contains(where: name.hasPrefix) {
      try? FileManager.default.removeItem(atPath: (folder as NSString).appendingPathComponent(name))
    }
  }

  static let prefix = "played-"

  /// Starts recording what `node` plays, which nothing else may have a tap on.
  func start(on node: AVAudioNode) {
    _ = stop()
    let format = node.outputFormat(forBus: 0)
    guard format.sampleRate > 0, format.channelCount == 1 || format.channelCount == 2 else { return }
    let path = (NSTemporaryDirectory() as NSString).appendingPathComponent("\(Self.prefix)\(UUID().uuidString).caf")
    let settings: [String: Any] = [
      AVFormatIDKey: kAudioFormatLinearPCM,
      AVSampleRateKey: format.sampleRate,
      AVNumberOfChannelsKey: format.channelCount,
      AVLinearPCMBitDepthKey: 24,
      AVLinearPCMIsFloatKey: false,
      AVLinearPCMIsBigEndianKey: false,
    ]
    guard let file = try? AVAudioFile(forWriting: URL(fileURLWithPath: path), settings: settings, commonFormat: format.commonFormat, interleaved: format.isInterleaved) else { return }
    lock.lock()
    self.file = file
    self.path = path
    first = nil
    due = nil
    rate = format.sampleRate
    lock.unlock()
    self.node = node
    node.installTap(onBus: 0, bufferSize: 1024, format: nil) { [weak self] buffer, when in self?.received(buffer, at: when) }
  }

  private func received(_ buffer: AVAudioPCMBuffer, at when: AVAudioTime) {
    lock.lock()
    defer { lock.unlock() }
    guard let file = file, buffer.frameLength > 0, buffer.format.sampleRate == rate, buffer.format.channelCount == file.processingFormat.channelCount else { return }
    if first == nil { first = when.isHostTimeValid ? when.hostTime : mach_absolute_time() }
    do {
      if when.isSampleTimeValid {
        if let due = due, when.sampleTime > due, Double(when.sampleTime - due) < rate, let gap = Self.silence(AVAudioFrameCount(when.sampleTime - due), like: buffer.format) {
          try file.write(from: gap)
        }
        due = when.sampleTime + AVAudioFramePosition(buffer.frameLength)
      }
      try file.write(from: buffer)
    } catch {
      // No room left: what's here can't be used, and the recording itself needs what room there is.
      self.file = nil
      try? FileManager.default.removeItem(atPath: path)
    }
  }

  private static func silence(_ frames: AVAudioFrameCount, like format: AVAudioFormat) -> AVAudioPCMBuffer? {
    guard let buffer = AVAudioPCMBuffer(pcmFormat: format, frameCapacity: frames) else { return nil }
    buffer.frameLength = frames
    for part in UnsafeMutableAudioBufferListPointer(buffer.mutableAudioBufferList) {
      if let data = part.mData { memset(data, 0, Int(part.mDataByteSize)) }
    }
    return buffer
  }

  /// Stops, and returns the file and the host time its first sample was played at; nil when there's nothing in it.
  func stop() -> (path: String, first: UInt64)? {
    // Outside the lock: removing the tap waits for a tap call in progress, which may be waiting on it.
    node?.removeTap(onBus: 0)
    node = nil
    lock.lock()
    defer { lock.unlock() }
    let open = file != nil
    // Releasing the file closes it, writing its header.
    file = nil
    guard open else { return nil }
    guard let first = first else {
      try? FileManager.default.removeItem(atPath: path)
      return nil
    }
    return (path, first)
  }
}

/// `SongRemoval.run` over files: a recording, and what was played under it.
enum SongRemovalFile {
  struct Made {
    let path: String
    let recording: Double
    let taken: Double
  }

  /// The recording at `path` without what's in the file at `played`, in a new file, or nil when the song can't be heard in
  /// it or it was stopped. `from` is how many seconds into `played` was playing as the recording started (before it when negative).
  static func write(path: String, played: String, from: Double, progress: (Double) -> Void, stopped: () -> Bool) throws -> Made? {
    let recording = try AVAudioFile(forReading: URL(fileURLWithPath: path), commonFormat: .pcmFormatFloat32, interleaved: false)
    let rate = recording.processingFormat.sampleRate
    let channels = Int(recording.processingFormat.channelCount)
    guard channels == 1 || channels == 2 else { return nil }
    var song = try AVAudioFile(forReading: URL(fileURLWithPath: played), commonFormat: .pcmFormatFloat32, interleaved: false)
    // The mixer and the microphone can run at different rates; what was played is turned into the recording's.
    var matched: String?
    defer { if let matched = matched { try? FileManager.default.removeItem(atPath: matched) } }
    if song.processingFormat.sampleRate != rate {
      let made = try resampled(song, rate: rate)
      matched = made
      song = try AVAudioFile(forReading: URL(fileURLWithPath: made), commonFormat: .pcmFormatFloat32, interleaved: false)
    }
    let out = try TakeFile.create(prefix: "without-song", rate: rate, channels: channels)
    var file: AVAudioFile? = out.file
    var kept = false
    defer { if !kept { try? FileManager.default.removeItem(atPath: out.path) } }
    guard let buffer = AVAudioPCMBuffer(pcmFormat: out.file.processingFormat, frameCapacity: AVAudioFrameCount(SongRemoval.block)), let data = buffer.floatChannelData else { return nil }
    let outcome = try SongRemoval.run(
      frames: Int(recording.length), channels: channels, rate: rate, from: Int((from * rate).rounded()),
      heard: try reader(recording), played: try reader(song), progress: progress, stopped: stopped,
      write: { made, count in
        for (channel, samples) in made.enumerated() { memcpy(data[channel], samples, count * MemoryLayout<Float>.size) }
        buffer.frameLength = AVAudioFrameCount(count)
        try file?.write(from: buffer)
      }
    )
    // Releasing the file closes it.
    file = nil
    guard case .done(let loud, let taken) = outcome else { return nil }
    kept = true
    return Made(path: out.path, recording: loud, taken: taken)
  }

  /// Reads a file's samples from anywhere in it, silence past either end; a mono file is read as both sides.
  private static func reader(_ file: AVAudioFile) throws -> SongRemoval.Read {
    let most = SongRemoval.lagWindow
    guard let buffer = AVAudioPCMBuffer(pcmFormat: file.processingFormat, frameCapacity: AVAudioFrameCount(most)) else { throw StretchError("There's no memory left for it.") }
    let sides = Int(file.processingFormat.channelCount)
    return { from, count, into in
      for to in into { to.update(repeating: 0, count: count) }
      let start = max(0, from)
      let end = min(Int(file.length), from + count)
      var at = start
      if at < end, file.framePosition != AVAudioFramePosition(at) { file.framePosition = AVAudioFramePosition(at) }
      while at < end {
        try file.read(into: buffer, frameCount: AVAudioFrameCount(min(most, end - at)))
        guard buffer.frameLength > 0, let data = buffer.floatChannelData else { break }
        for (channel, to) in into.enumerated() {
          memcpy(to + (at - from), data[min(channel, sides - 1)], Int(buffer.frameLength) * MemoryLayout<Float>.size)
        }
        at += Int(buffer.frameLength)
      }
    }
  }

  /// `file` at `rate`, in a new temporary file.
  private static func resampled(_ file: AVAudioFile, rate: Double) throws -> String {
    let from = file.processingFormat
    let made = try TakeFile.create(prefix: "played", rate: rate, channels: Int(from.channelCount))
    guard let converter = AVAudioConverter(from: from, to: made.file.processingFormat),
          let input = AVAudioPCMBuffer(pcmFormat: from, frameCapacity: 16384),
          let output = AVAudioPCMBuffer(pcmFormat: made.file.processingFormat, frameCapacity: 32768) else { throw StretchError("What was playing couldn't be read.") }
    file.framePosition = 0
    var failure: Error?
    while true {
      var problem: NSError?
      output.frameLength = 0
      let status = converter.convert(to: output, error: &problem) { _, state in
        do {
          if file.framePosition < file.length { try file.read(into: input) } else { input.frameLength = 0 }
        } catch {
          failure = error
          input.frameLength = 0
        }
        state.pointee = input.frameLength == 0 ? .endOfStream : .haveData
        return input.frameLength == 0 ? nil : input
      }
      if let error = failure ?? problem { throw error }
      if output.frameLength > 0 { try made.file.write(from: output) }
      if status == .endOfStream || status == .error || output.frameLength == 0 { break }
    }
    return made.path
  }
}
