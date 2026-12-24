import AVFoundation

/// A `SegmentRecord` without ExpoModulesCore, so modules/song-audio/check can play one the way the app does.
struct PlayedSegment {
  var at: Double
  var offset: Double
  var length: Double
  var gainFrom: Double = 1
  var gainTo: Double = 1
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
  if segment.at + segment.length <= startAt || segment.length <= 0 { return }
  let into = max(0, startAt - segment.at)
  let first = AVAudioFramePosition((segment.offset + into) * rate)
  let available = file.length - first
  let count = min(AVAudioFramePosition((segment.length - into) * rate), available)
  if first < 0 || count <= 0 { return }
  let when = AVAudioTime(sampleTime: AVAudioFramePosition(max(0, segment.at - startAt) * rate), atRate: rate)
  if segment.gainFrom == 1 && segment.gainTo == 1 {
    player.scheduleSegment(file, startingFrame: first, frameCount: AVAudioFrameCount(count), at: when)
    return
  }
  let step = (segment.gainTo - segment.gainFrom) / max(1, segment.length * rate)
  // The level where playback joins the segment, which is partway in when `startAt` falls inside it.
  let start = segment.gainFrom + step * into * rate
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
