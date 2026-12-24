import Foundation

/// src/core/songRemoval.ts `SongRemover` and `findLag`, step for step: the song taken out of a recording made
/// over the speaker. It's explained and tested there; change one, change the other (tests/core/songRemoval.test.ts
/// checks that the numbers here are the ones there, and check/SongRemovalCheck.swift takes a song out with this).
/// Nothing but Foundation, so it runs anywhere Swift does. Which files it's given is SongRemovalFile.swift.
enum SongRemoval {
  static let block = 1024
  static let parts = 16
  static let lead = 128
  static let steady: Float = 0.9999
  static let quick: Float = 0.999
  static let learnSeconds = 15.0
  static let learnPasses = 2

  static let lagWindow = 1 << 16
  static let lagWindows = 40
  static let lagEarliest = -0.06
  static let lagLatest = 0.3
  static let lagLow = 300.0
  static let lagHigh = 10000.0
  static let lagSure = 6.0

  static let sides = 2
  static let size = 2 * block
  static let bins = block + 1
  static let floor: Float = 1e-6

  /// `blocksOf`: how many blocks a recording `frames` long is, and how many are learned from first.
  static func blocks(frames: Int, rate: Double) -> (all: Int, learn: Int) {
    let all = (frames + block - 1) / block
    return (all, min(all, Int((learnSeconds * rate / Double(block)).rounded(.up))))
  }

  /// `lagStarts`: where the stretches `SongLag` compares start.
  static func lagStarts(frames: Int) -> [Int] {
    let last = max(0, frames - lagWindow)
    let count = min(lagWindows, last / lagWindow + 1)
    return (0..<count).map { count == 1 ? 0 : Int((Double(last * $0) / Double(count - 1)).rounded()) }
  }
}

extension SongRemoval {
  /// Where samples come from: `count` of them from sample `from` on, into each of the channels' own place, with silence past either end.
  typealias Read = (_ from: Int, _ count: Int, _ into: [Samples]) throws -> Void

  enum Outcome {
    /// The song can't be heard in the recording, so nothing was written.
    case notFound
    case stopped
    /// How loud the recording was and how loud what was taken out of it was (`worthRemoving`).
    case done(recording: Double, taken: Double)
  }

  /// `removeSong`: the recording (`frames` long, `channels` of them) without what was played (left and right), handed to
  /// `write` a block at a time. `from` is the sample of what was played that was being played as the recording's first was heard.
  static func run(
    frames: Int, channels: Int, rate: Double, from: Int, heard: Read, played: Read,
    progress: (Double) -> Void, stopped: () -> Bool, write: (_ made: [Samples], _ count: Int) throws -> Void
  ) throws -> Outcome {
    guard frames > 0, channels > 0, rate > 0 else { return .notFound }
    let finder = SongLag()
    let wide = (0..<max(channels, sides)).map { _ in SampleRoom(lagWindow) }
    let mono = SampleRoom(lagWindow)
    for at in lagStarts(frames: frames) {
      if stopped() { return .stopped }
      try played(at + from, lagWindow, wide.prefix(sides).map(\.at))
      for i in 0..<lagWindow { mono.at[i] = (wide[0].at[i] + wide[1].at[i]) / 2 }
      try heard(at, lagWindow, wide.prefix(channels).map(\.at))
      finder.compare(heard: wide[0].at, played: mono.at)
    }
    guard let found = finder.found(rate: rate), found.sure >= lagSure else { return .notFound }
    // The song's sample that belongs under the recording's first, `lead` early.
    let under = from - found.lag + lead
    let removers = (0..<channels).map { _ in SongRemover() }
    let song = [SampleRoom(block), SampleRoom(block)]
    let mic = (0..<channels).map { _ in SampleRoom(block) }
    let out = (0..<channels).map { _ in SampleRoom(block) }
    let count = blocks(frames: frames, rate: rate)
    let work = Double(learnPasses * count.learn + count.all)
    var worked = 0
    var recording = 0.0
    var taken = 0.0
    for pass in 0...learnPasses {
      let real = pass == learnPasses
      for r in removers { r.rewind() }
      // From before the start, for what was already ringing in the room as the recording starts.
      for k in -parts..<(real ? count.all : count.learn) {
        if stopped() { return .stopped }
        try played(under + k * block, block, song.map(\.at))
        for side in song { for i in 0..<block { side.at[i] *= found.level } }
        if k >= 0 { try heard(k * block, block, mic.map(\.at)) }
        for (channel, remover) in removers.enumerated() {
          remover.play(song[0].at, song[1].at)
          if k >= 0 { remover.take(mic[channel].at, into: out[channel].at) }
        }
        guard k >= 0 else { continue }
        worked += 1
        if worked % 32 == 0 { progress(Double(worked) / work) }
        guard real else { continue }
        let wanted = min(block, frames - k * block)
        for channel in 0..<channels {
          for i in 0..<wanted {
            let was = mic[channel].at[i]
            let gone = was - out[channel].at[i]
            recording += Double(was * was)
            taken += Double(gone * gone)
          }
        }
        try write(out.map(\.at), wanted)
      }
    }
    let of = Double(frames * channels)
    return .done(recording: (recording / of).squareRoot(), taken: (taken / of).squareRoot())
  }
}

typealias Samples = UnsafeMutablePointer<Float>

/// Room for `count` samples, freed with it.
final class SampleRoom {
  let at: Samples
  let count: Int
  init(_ count: Int) {
    self.count = count
    at = .allocate(capacity: count)
    at.initialize(repeating: 0, count: count)
  }
  deinit { at.deallocate() }
  func clear() { at.update(repeating: 0, count: count) }
}

/// An in-place radix-2 FFT of a fixed power-of-two length (src/core/synth.ts `fft`). The inverse divides by the length.
final class SongFFT {
  let count: Int
  private let cosines: SampleRoom
  private let sines: SampleRoom
  private let swaps: [(Int, Int)]

  init(_ count: Int) {
    self.count = count
    // Each length's own turns one after another, so a pass reads them in order.
    cosines = SampleRoom(count)
    sines = SampleRoom(count)
    var length = 2
    while length <= count {
      let half = length / 2
      for k in 0..<half {
        let turn = -2 * Double.pi * Double(k) / Double(length)
        cosines.at[half + k] = Float(cos(turn))
        sines.at[half + k] = Float(sin(turn))
      }
      length *= 2
    }
    var swaps: [(Int, Int)] = []
    var j = 0
    for i in 1..<count {
      var bit = count >> 1
      while j & bit != 0 {
        j ^= bit
        bit >>= 1
      }
      j ^= bit
      if i < j { swaps.append((i, j)) }
    }
    self.swaps = swaps
  }

  func run(_ re: Samples, _ im: Samples) {
    for (i, j) in swaps {
      let r = re[i]
      re[i] = re[j]
      re[j] = r
      let m = im[i]
      im[i] = im[j]
      im[j] = m
    }
    var half = 1
    while half < count {
      let c = cosines.at + half
      let s = sines.at + half
      var i = 0
      while i < count {
        let ar = re + i
        let ai = im + i
        let br = re + i + half
        let bi = im + i + half
        for k in 0..<half {
          let tr = br[k] * c[k] - bi[k] * s[k]
          let ti = br[k] * s[k] + bi[k] * c[k]
          br[k] = ar[k] - tr
          bi[k] = ai[k] - ti
          ar[k] += tr
          ai[k] += ti
        }
        i += 2 * half
      }
      half *= 2
    }
  }

  /// The other way: the same transform with the two halves of each number swapped.
  func back(_ re: Samples, _ im: Samples) {
    run(im, re)
    let by = 1 / Float(count)
    for i in 0..<count {
      re[i] *= by
      im[i] *= by
    }
  }
}

/// Takes the song out of one channel, a block at a time.
final class SongRemover {
  private typealias S = SongRemoval

  private final class Filter {
    let keep: Float
    let re = SampleRoom(S.parts * S.sides * S.bins)
    let im = SampleRoom(S.parts * S.sides * S.bins)
    let unsure = SampleRoom(S.parts * S.sides * S.bins)
    let rest = SampleRoom(S.bins)
    let left = SampleRoom(S.block)
    var started = false

    init(keep: Float) {
      self.keep = keep
      for p in 0..<S.parts {
        let start = Float(exp(-6.9 * Double(p) / Double(S.parts)))
        for i in (p * S.sides * S.bins)..<((p + 1) * S.sides * S.bins) { unsure.at[i] = start }
      }
    }
  }

  private let filters = [Filter(keep: S.steady), Filter(keep: S.quick)]
  private let playedRe = SampleRoom(S.parts * S.sides * S.bins)
  private let playedIm = SampleRoom(S.parts * S.sides * S.bins)
  private let before = [SampleRoom(S.block), SampleRoom(S.block)]
  private var head = 0
  private var turn = 0
  private var share: Float = 1
  private var top: Double = 0
  private var bottom: Double = 0
  private let transform = SongFFT(S.size)
  private let re = SampleRoom(S.size)
  private let im = SampleRoom(S.size)
  private let power = SampleRoom(S.bins)
  private let guess = (0..<4).map { _ in SampleRoom(S.bins) }
  private let leftRe = SampleRoom(2 * S.bins)
  private let leftIm = SampleRoom(2 * S.bins)

  /// Back to the start of the recording, keeping what was learned.
  func rewind() {
    playedRe.clear()
    playedIm.clear()
    for b in before { b.clear() }
  }

  /// The next block of what was played, its left and right.
  func play(_ left: UnsafePointer<Float>, _ right: UnsafePointer<Float>) {
    let n = S.block
    for i in 0..<n {
      re.at[i] = before[0].at[i]
      im.at[i] = before[1].at[i]
    }
    for i in 0..<n {
      before[0].at[i] = left[i]
      before[1].at[i] = right[i]
      re.at[n + i] = left[i]
      im.at[n + i] = right[i]
    }
    transform.run(re.at, im.at)
    head = (head + 1) % S.parts
    let at = head * S.sides * S.bins
    Self.apart(re.at, im.at, playedRe.at + at, playedIm.at + at)
  }

  /// The recording's block over the last one played, without the song, into `out`.
  func take(_ heard: UnsafePointer<Float>, into out: Samples) {
    let n = S.block
    let bins = S.bins
    let a = filters[0]
    let b = filters[1]
    for g in guess { g.clear() }
    for p in 0..<S.parts {
      let x = ((head - p + S.parts) % S.parts) * S.sides * bins
      let w = p * S.sides * bins
      for side in 0..<S.sides {
        let xr = playedRe.at + x + side * bins
        let xi = playedIm.at + x + side * bins
        Self.add(xr, xi, a.re.at + w + side * bins, a.im.at + w + side * bins, guess[0].at, guess[1].at)
        Self.add(xr, xi, b.re.at + w + side * bins, b.im.at + w + side * bins, guess[2].at, guess[3].at)
      }
    }
    Self.together(guess[0].at, guess[1].at, guess[2].at, guess[3].at, re.at, im.at)
    transform.back(re.at, im.at)
    var over = 0.0
    var under = 0.0
    for i in 0..<n {
      let l = heard[i] - re.at[n + i]
      let q = heard[i] - im.at[n + i]
      a.left.at[i] = l
      b.left.at[i] = q
      over += Double(q * (q - l))
      under += Double((l - q) * (l - q))
    }
    // The blend that leaves the least: the singing is in both alike, so whatever is over is song.
    top = 0.7 * top + 0.3 * over
    bottom = 0.7 * bottom + 0.3 * under
    let next = Float(min(1, max(0, top / (bottom + 1e-12))))
    for i in 0..<n {
      let w = share + (next - share) * Float(i + 1) / Float(n)
      out[i] = w * a.left.at[i] + (1 - w) * b.left.at[i]
    }
    share = next

    // Both learn from what they left.
    for i in 0..<n {
      re.at[i] = 0
      im.at[i] = 0
      re.at[n + i] = a.left.at[i]
      im.at[n + i] = b.left.at[i]
    }
    transform.run(re.at, im.at)
    Self.apart(re.at, im.at, leftRe.at, leftIm.at)
    let tidied = turn
    turn = (turn + 1) % S.parts
    for (which, f) in filters.enumerated() {
      let er = leftRe.at + which * bins
      let ei = leftIm.at + which * bins
      let by = power.at
      let rest = f.rest.at
      power.clear()
      for p in 0..<S.parts {
        let x = ((head - p + S.parts) % S.parts) * S.sides * bins
        let w = p * S.sides * bins
        for side in 0..<S.sides {
          let xr = playedRe.at + x + side * bins
          let xi = playedIm.at + x + side * bins
          let u = f.unsure.at + w + side * bins
          for k in 0..<bins { by[k] += (xr[k] * xr[k] + xi[k] * xi[k]) * u[k] }
        }
      }
      for k in 0..<bins {
        let now = er[k] * er[k] + ei[k] * ei[k]
        rest[k] = f.started ? 0.5 * rest[k] + 0.5 * now : now
        by[k] = 1 / (0.5 * by[k] + rest[k] + S.floor)
      }
      f.started = true
      for p in 0..<S.parts {
        let x = ((head - p + S.parts) % S.parts) * S.sides * bins
        let w = p * S.sides * bins
        for side in 0..<S.sides {
          Self.learn(playedRe.at + x + side * bins, playedIm.at + x + side * bins, er, ei, by, f.re.at + w + side * bins, f.im.at + w + side * bins, f.unsure.at + w + side * bins, keep: f.keep)
        }
      }
      // Each part is a block long, which learning in frequencies doesn't hold it to: one part is cut back to that each time round.
      let w = tidied * S.sides * bins
      Self.together(f.re.at + w, f.im.at + w, f.re.at + w + bins, f.im.at + w + bins, re.at, im.at)
      transform.back(re.at, im.at)
      for i in n..<S.size {
        re.at[i] = 0
        im.at[i] = 0
      }
      transform.run(re.at, im.at)
      Self.apart(re.at, im.at, f.re.at + w, f.im.at + w)
    }
  }

  @inline(__always)
  private static func add(_ xr: Samples, _ xi: Samples, _ wr: Samples, _ wi: Samples, _ toRe: Samples, _ toIm: Samples) {
    for k in 0..<S.bins {
      toRe[k] += xr[k] * wr[k] - xi[k] * wi[k]
      toIm[k] += xr[k] * wi[k] + xi[k] * wr[k]
    }
  }

  @inline(__always)
  private static func learn(_ xr: Samples, _ xi: Samples, _ er: Samples, _ ei: Samples, _ by: Samples, _ wr: Samples, _ wi: Samples, _ unsure: Samples, keep: Float) {
    let gain = keep * keep
    let moved = 1 - gain
    for k in 0..<S.bins {
      let u = unsure[k]
      let g = u * by[k]
      let r = keep * (wr[k] + g * (xr[k] * er[k] + xi[k] * ei[k]))
      let i = keep * (wi[k] + g * (xr[k] * ei[k] - xi[k] * er[k]))
      wr[k] = r
      wi[k] = i
      unsure[k] = gain * u * (1 - 0.5 * g * (xr[k] * xr[k] + xi[k] * xi[k])) + moved * (r * r + i * i)
    }
  }

  /// The spectra of two real signals from that of the two transformed as one, the second right after the first.
  private static func apart(_ re: Samples, _ im: Samples, _ toRe: Samples, _ toIm: Samples) {
    for k in 0..<S.bins {
      let m = (S.size - k) % S.size
      toRe[k] = 0.5 * (re[k] + re[m])
      toIm[k] = 0.5 * (im[k] - im[m])
      toRe[S.bins + k] = 0.5 * (im[k] + im[m])
      toIm[S.bins + k] = 0.5 * (re[m] - re[k])
    }
  }

  /// `apart` undone: the two spectra as one, to transform back in one go.
  private static func together(_ ar: Samples, _ ai: Samples, _ br: Samples, _ bi: Samples, _ re: Samples, _ im: Samples) {
    for k in 0..<S.bins {
      re[k] = ar[k] - bi[k]
      im[k] = ai[k] + br[k]
      if k > 0 && k < S.block {
        re[S.size - k] = ar[k] + bi[k]
        im[S.size - k] = br[k] - ai[k]
      }
    }
  }
}

/// `findLag`: how long after it was played the song is heard in the recording, a stretch at a time.
final class SongLag {
  private typealias S = SongRemoval
  private let half = S.lagWindow / 2
  private var crossRe = [Double](repeating: 0, count: S.lagWindow / 2 + 1)
  private var crossIm = [Double](repeating: 0, count: S.lagWindow / 2 + 1)
  private var power = [Double](repeating: 0, count: S.lagWindow / 2 + 1)
  private var heardPower = 0.0
  private var playedPower = 0.0
  private let transform = SongFFT(S.lagWindow)
  private let re = SampleRoom(S.lagWindow)
  private let im = SampleRoom(S.lagWindow)

  /// The next stretch, `lagWindow` samples of the recording and of what was played (mixed to mono) at the same moment.
  func compare(heard: UnsafePointer<Float>, played: UnsafePointer<Float>) {
    let n = S.lagWindow
    for i in 0..<n {
      re.at[i] = heard[i]
      im.at[i] = played[i]
      heardPower += Double(heard[i] * heard[i])
      playedPower += Double(played[i] * played[i])
    }
    transform.run(re.at, im.at)
    for k in 0...half {
      let m = (n - k) % n
      let hr = Double(0.5 * (re.at[k] + re.at[m]))
      let hi = Double(0.5 * (im.at[k] - im.at[m]))
      let pr = Double(0.5 * (im.at[k] + im.at[m]))
      let pi = Double(0.5 * (re.at[m] - re.at[k]))
      crossRe[k] += hr * pr + hi * pi
      crossIm[k] += hi * pr - hr * pi
      power[k] += pr * pr + pi * pi
    }
  }

  /// How many samples after it was played the song is heard, how far that stands out (`lagSure`), and how loud the
  /// recording is against what was played. Nil when nothing was played.
  func found(rate: Double) -> (lag: Int, sure: Double, level: Float)? {
    let n = S.lagWindow
    let low = Int((S.lagLow * Double(n) / rate).rounded(.up))
    let high = min(half - 1, Int(S.lagHigh * Double(n) / rate))
    guard low <= high else { return nil }
    var mean = 0.0
    for k in low...high { mean += power[k] / Double(high - low + 1) }
    guard mean > 1e-9 else { return nil }
    re.clear()
    im.clear()
    for k in low...high {
      let by = 1 / (power[k] + 0.05 * mean)
      re.at[k] = Float(crossRe[k] * by)
      im.at[k] = Float(crossIm[k] * by)
      re.at[n - k] = re.at[k]
      im.at[n - k] = -im.at[k]
    }
    transform.back(re.at, im.at)
    var lag = 0
    var peak: Float = 0
    for at in Int((S.lagEarliest * rate).rounded())...Int((S.lagLatest * rate).rounded()) {
      let v = abs(re.at[(at + n) % n])
      if v > peak {
        peak = v
        lag = at
      }
    }
    var sum = 0.0
    for i in 0..<n { sum += Double(re.at[i] * re.at[i]) }
    return (lag, Double(peak) / (sum / Double(n) + 1e-30).squareRoot(), Float(min(100, max(0.01, (heardPower / playedPower).squareRoot()))))
  }
}
