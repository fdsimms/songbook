import Foundation

/// A song on two channels, the same song as the microphone hears it from the speaker (late, bent, and echoing in a room), and a voice.
struct RemovalSounds {
  let rate: Double
  let frames: Int
  let left: [Float]
  let right: [Float]
  let heard: [Float]
  let voice: [Float]
}

func removalSounds() -> RemovalSounds {
  let rate = 44100.0
  let frames = 44100 * 8
  var seed: UInt64 = 7
  func noise() -> Float {
    seed = seed &* 6364136223846793005 &+ 1442695040888963407
    return Float(seed >> 40) / Float(1 << 23) - 1
  }
  // A song: a chord that changes every second, with a noisy hit each half second, wider on one side.
  var left = [Float](repeating: 0, count: frames)
  var right = left
  let roots = [220.0, 174.6, 261.6, 196.0]
  for n in 0..<frames {
    let t = Double(n) / rate
    let root = roots[Int(t) % 4]
    var chord = 0.0
    for (i, step) in [1.0, 1.26, 1.5, 2.0, 3.0, 4.0].enumerated() { chord += sin(2 * Double.pi * root * step * t) / Double(i + 2) }
    let hit = Float(exp(-(t * 2).truncatingRemainder(dividingBy: 1) * 12)) * noise() * 0.4
    left[n] = Float(chord) * 0.12 + hit
    right[n] = Float(chord) * 0.2 + hit * 0.6
  }
  // The room: the sound straight from the speaker 50 ms late, then echoes dying away over a fifth of a second.
  var echoes: [(at: Int, by: Float)] = []
  for i in 0..<60 {
    let loud: Float = i == 0 ? 0.8 : 0.25 * noise()
    let faded = Float(exp(-Double(i) / 14))
    echoes.append((at: 2205 + 2 * i * i + 7 * i, by: loud * faded))
  }
  var song = [Float](repeating: 0, count: frames)
  for (at, by) in echoes {
    for n in at..<frames {
      let x = left[n - at] + 0.7 * right[n - at]
      song[n] += by * (x - 0.05 * x * x * x)
    }
  }
  // The voice: a note that slides, sung for two seconds out of three.
  var voice = [Float](repeating: 0, count: frames)
  var phase = 0.0
  for n in 0..<frames {
    let t = Double(n) / rate
    phase += 2 * Double.pi * (300 + 40 * sin(t * 1.3)) / rate
    guard t.truncatingRemainder(dividingBy: 3) < 2 else { continue }
    voice[n] = Float(sin(phase) + 0.5 * sin(2 * phase) + 0.3 * sin(5 * phase)) * 0.15
  }
  return RemovalSounds(rate: rate, frames: frames, left: left, right: right, heard: song, voice: voice)
}

/// How loud `samples` are, in dB.
func removalDb(_ samples: [Float]) -> Double {
  var sum = 0.0
  for x in samples { sum += Double(x * x) }
  return 10 * log10(sum / Double(max(1, samples.count)) + 1e-20)
}

/// Takes a song out of a recording of itself and a voice (../ios/SongRemoval.swift), as the microphone hears them over
/// the speaker: the song late, filtered, bent by the speaker and echoing in a room. Fails when less than 12 dB of it goes, when
/// the voice is changed, or when a song is found in a recording that hasn't got it. Only Foundation, like what it checks.
func checkSongRemoval() -> Bool {
  let sounds = removalSounds()
  let (rate, frames, left, right, song, voice) = (sounds.rate, sounds.frames, sounds.left, sounds.right, sounds.heard, sounds.voice)
  func reader(_ channels: [[Float]]) -> SongRemoval.Read {
    { from, count, into in
      for (samples, to) in zip(channels, into) {
        for i in 0..<count { to[i] = from + i >= 0 && from + i < samples.count ? samples[from + i] : 0 }
      }
    }
  }
  func takeOut(_ heard: [Float]) throws -> (SongRemoval.Outcome, [Float]) {
    var made: [Float] = []
    // What was played starts 1000 samples before the recording.
    let outcome = try SongRemoval.run(
      frames: frames, channels: 1, rate: rate, from: 1000, heard: reader([heard]),
      played: reader([[Float](repeating: 0, count: 1000) + left, [Float](repeating: 0, count: 1000) + right]),
      progress: { _ in }, stopped: { false },
      write: { out, count in made.append(contentsOf: UnsafeBufferPointer(start: out[0], count: count)) }
    )
    return (outcome, made)
  }
  do {
    let (outcome, made) = try takeOut((0..<frames).map { song[$0] + voice[$0] })
    guard case .done(let recording, let taken) = outcome, made.count == frames else {
      print("FAIL song removal: \(outcome), \(made.count) of \(frames) samples")
      return false
    }
    let gone = removalDb(song) - removalDb(zip(made, voice).map { $0 - $1 })
    let (without, none) = try takeOut(voice)
    var clean = none.isEmpty
    if case .notFound = without {} else { clean = false }
    let ok = gone > 12 && taken < recording && clean
    print("\(ok ? "ok  " : "FAIL") song removal: \(String(format: "%.1f", gone)) dB of the song gone, \(clean ? "none" : "a song") found in a voice alone")
    return ok
  } catch {
    print("FAIL song removal: \(error)")
    return false
  }
}
