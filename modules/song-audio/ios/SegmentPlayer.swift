import AVFoundation

/// A `SegmentRecord` without ExpoModulesCore, so modules/song-audio/check can play one the way the app does.
struct PlayedSegment {
  var at: Double
  var offset: Double
  var length: Double
  var gainFrom: Double = 1
  var gainTo: Double = 1
}

/// Which frames of its recording a segment plays, and when: `segmentFrames` in src/core/segmentFrames.ts, step for step.
struct SegmentFrames: Equatable {
  /// The first frame of the recording played.
  var first: Int64
  var count: Int64
  /// Frames after the player starts.
  var when: Int64
  /// Frames of the segment already gone by when playback starts partway into it.
  var skipped: Int64
  /// Frames in the whole segment, which its ramp is spread over.
  var whole: Int64
}

/// Both ends of a segment are rounded from its times, and where the recording's start falls once from `at - offset`, so
/// pieces of a clip that meet between two frames don't leave a silent one, or skip one of the recording. Nil when none
/// of it is played from `startAt` on.
func segmentFrames(_ segment: PlayedSegment, startAt: Double, rate: Double, available: Int64) -> SegmentFrames? {
  func frame(_ seconds: Double) -> Int64 { Int64((seconds * rate + 0.500001).rounded(.down)) }
  let start = frame(segment.at - startAt)
  let end = frame(segment.at + segment.length - startAt)
  let skipped = max(0, -start)
  let first = start + skipped - frame(segment.at - segment.offset - startAt)
  let count = min(end - start - skipped, available - first)
  if first < 0 || count <= 0 { return nil }
  return SegmentFrames(first: first, count: count, when: start + skipped, skipped: skipped, whole: end - start)
}

/// Queues one segment on its player, to start `segment.at - startAt` seconds after the player does
/// (the part before `startAt` is skipped). A segment at full level plays straight from the file; one
/// that ramps (a piece of a fade, src/core/loop.ts `withFades`) is read into memory and scaled. Fade
/// pieces are short, so that's never much. They're read through a file of their own, since the
/// player may be reading `file` for the segments queued before.
///
/// A loop hands over every pass up front (up to 200), and each pass repeats the same fade pieces, so
/// a scaled piece is kept in `faded` and queued again for the next pass rather than read and scaled
/// once per pass: that was a file opened and a buffer held for every piece of every pass. Queuing
/// one buffer many times on a player is what the metronome's clicks already do.
func scheduleSegment(_ segment: PlayedSegment, on player: AVAudioPlayerNode, from file: AVAudioFile, startAt: Double, faded: FadedPieces) throws {
  let rate = file.processingFormat.sampleRate
  guard let frames = segmentFrames(segment, startAt: startAt, rate: rate, available: file.length) else { return }
  let first = frames.first
  let count = frames.count
  let when = AVAudioTime(sampleTime: frames.when, atRate: rate)
  if segment.gainFrom == 1 && segment.gainTo == 1 {
    player.scheduleSegment(file, startingFrame: first, frameCount: AVAudioFrameCount(count), at: when)
    return
  }
  let step = (segment.gainTo - segment.gainFrom) / Double(max(1, frames.whole))
  // The level where playback joins the segment, which is partway in when `startAt` falls inside it.
  let start = segment.gainFrom + step * Double(frames.skipped)
  let key = "\(file.url.path)|\(first)|\(count)|\(start)|\(step)"
  if let kept = faded.buffers[key] {
    player.scheduleBuffer(kept, at: when)
    return
  }
  let reader = try AVAudioFile(forReading: file.url)
  guard let buffer = AVAudioPCMBuffer(pcmFormat: reader.processingFormat, frameCapacity: AVAudioFrameCount(count)) else { return }
  reader.framePosition = first
  try reader.read(into: buffer, frameCount: AVAudioFrameCount(count))
  if let data = buffer.floatChannelData {
    let frames = Int(buffer.frameLength)
    for ch in 0..<Int(reader.processingFormat.channelCount) {
      let samples = data[ch]
      for i in 0..<frames { samples[i] *= Float(start + step * Double(i)) }
    }
  }
  faded.buffers[key] = buffer
  player.scheduleBuffer(buffer, at: when)
}

/// The fade pieces already read and scaled for one play or mixdown (`scheduleSegment`), by file, range and level.
final class FadedPieces {
  var buffers: [String: AVAudioPCMBuffer] = [:]
}
