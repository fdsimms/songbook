import Foundation

/// `Struck` (src/core/struck.ts) in Swift: one note of Electric piano or Piano, from the moment it's hit.
/// Change one, change the other. The live synth keeps one for each note it can play and starts it again
/// for each new note, so nothing is allocated on the render thread.
final class Struck {
  /// src/core/struck.ts `PIANO_PARTIALS`, `PIANO_STRETCH` and `STRUCK_QUIET`.
  static let pianoPartials: [Double] = [1, 0.62, 0.38, 0.27, 0.16, 0.12, 0.07, 0.055, 0.035, 0.025]
  static let pianoStretch = 0.0004
  static let quiet = 0.00001

  private var piano = false
  private var phase = 0.0
  private var step = 0.0
  private var body = 0.0
  private var bodyFall = 1.0
  private var bend = 0.0
  private var bendFall = 1.0
  private var chime = 0.0
  private var chimeFall = 1.0
  /// Eight numbers for each partial, in the order src/core/struck.ts keeps them.
  private let partials: UnsafeMutablePointer<Double>
  private var count = 0

  init() {
    partials = UnsafeMutablePointer<Double>.allocate(capacity: Struck.pianoPartials.count * 8)
    partials.initialize(repeating: 0, count: Struck.pianoPartials.count * 8)
  }

  deinit { partials.deallocate() }

  private static func ring(_ f: Double, _ base: Double) -> Double { base * (261.6 / f).squareRoot() }
  private static func fall(_ seconds: Double, _ rate: Double) -> Double { exp(-1 / (seconds * rate)) }
  private static func heard(_ hz: Double, _ rate: Double) -> Double {
    let scale = min(1, rate / 44100)
    return max(0, min(1, (18000 * scale - hz) / (4000 * scale)))
  }

  /// Hits the note afresh: `LiveSynth`'s `new Struck`.
  func start(piano: Bool, f: Double, velocity: Double, rate: Double) {
    let v = min(127, max(1, velocity)) / 127
    self.piano = piano
    phase = 0
    step = f / rate
    count = 0
    if !piano {
      let d = Self.ring(f, 1.9)
      body = 1.05
      bodyFall = Self.fall(d, rate)
      bend = (0.25 + 1.1 * v * v) * Self.heard(6 * f, rate)
      bendFall = Self.fall(d * 0.3, rate)
      chime = 0.22 * v * v * Self.heard(7 * f, rate)
      chimeFall = Self.fall(0.09, rate)
      return
    }
    let d = Self.ring(f, 1.5)
    for i in 0..<Self.pianoPartials.count {
      let n = Double(i + 1)
      let hz = n * f * (1 + Self.pianoStretch * n * n).squareRoot()
      let h = Self.heard(hz, rate)
      if h <= 0 { break }
      let dn = d / (1 + 0.32 * (n - 1))
      let level = 1.25 * Self.pianoPartials[i] * pow(0.35 + 0.65 * v, (n - 1) * 0.45) * h
      let turn = 2 * Double.pi * hz / rate
      let q = partials + i * 8
      q[0] = 0
      q[1] = 1
      q[2] = sin(turn)
      q[3] = cos(turn)
      q[4] = 0.7 * level
      q[5] = 0.3 * level
      q[6] = Self.fall(dn * 0.45, rate)
      q[7] = Self.fall(dn * 1.8, rate)
      count += 1
    }
  }

  /// `Struck.fill`: the note's next `frames` samples into `out` from its start.
  func fill(_ out: UnsafeMutablePointer<Double>, _ frames: Int) {
    if !piano {
      for i in 0..<frames {
        let p = 2 * Double.pi * phase
        var x = body * sin(p + bend * sin(p))
        if chime > Self.quiet { x += chime * sin(7 * p) }
        out[i] = x
        body *= bodyFall
        bend *= bendFall
        chime *= chimeFall
        phase += step
        if phase >= 1 { phase -= 1 }
      }
      return
    }
    for i in 0..<frames { out[i] = 0 }
    for k in 0..<count {
      let q = partials + k * 8
      var s = q[0]
      var c = q[1]
      let turnSin = q[2]
      let turnCos = q[3]
      var fast = q[4]
      var slow = q[5]
      let fastFall = q[6]
      let slowFall = q[7]
      var i = 0
      while i < frames && slow > Self.quiet {
        out[i] += (fast + slow) * s
        let next = s * turnCos + c * turnSin
        c = c * turnCos - s * turnSin
        s = next
        fast *= fastFall
        slow *= slowFall
        i += 1
      }
      q[0] = s
      q[1] = c
      q[4] = fast
      q[5] = slow
    }
  }
}
