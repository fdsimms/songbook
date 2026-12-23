import Foundation

/// `Sweep` (src/core/sweep.ts) in Swift: one note of Noise sweep up or Noise sweep down. Change one, change
/// the other. The live synth keeps one for each note it can play and starts it again for each new note, so
/// nothing is allocated on the render thread.
final class Sweep {
  /// The constants of src/core/sweep.ts, by the same names.
  static let live = 2.0
  static let top = 11000.0
  static let topLeast = 1500.0
  static let topMost = 16000.0
  static let octaves = 5.5
  static let dip = 9.0
  static let damping = 0.6
  static let level = 0.7
  static let step = 32

  private var up = true
  private var seed: UInt32 = 0
  private var top = 0.0
  private var length = 1.0
  private var rate = 48000.0
  private var k = 0
  private var level = 0.0
  private var s1 = 0.0
  private var s2 = 0.0
  private var a1 = 0.0
  private var a2 = 0.0
  private var a3 = 0.0

  /// Starts the note afresh: `LiveSynth`'s `new Sweep`. `length` is in samples.
  func start(up: Bool, pitch: Int, length: Int, rate: Double) {
    self.up = up
    seed = UInt32(1000 + pitch)
    top = min(Self.topMost, max(Self.topLeast, Self.top * pow(2, (Double(pitch) - 60) / 12)))
    self.length = Double(max(1, length))
    self.rate = rate
    k = 0
    s1 = 0
    s2 = 0
  }

  /// src/core/synth.ts `seeded`: the next number, 0 to 1.
  @inline(__always) private func random() -> Double {
    seed = seed &+ 0x6d2b79f5
    var t = seed
    t = (t ^ (t >> 15)) &* (t | 1)
    t ^= t &+ ((t ^ (t >> 7)) &* (t | 61))
    return Double(t ^ (t >> 14)) / 4294967296
  }

  /// `Sweep.fill`: the note's next `frames` samples into `out` from its start.
  func fill(_ out: UnsafeMutablePointer<Double>, _ frames: Int) {
    for i in 0..<frames {
      if k % Self.step == 0 {
        let along = min(1, Double(k) / length)
        let dark = up ? 1 - along : along
        let g = tan(Double.pi * min(top * pow(2, -Self.octaves * dark), rate * 0.4) / rate)
        a1 = 1 / (1 + g * (g + Self.damping))
        a2 = g * a1
        a3 = g * a2
        level = Self.level * pow(10, -Self.dip * dark / 20)
      }
      let v3 = random() * 2 - 1 - s2
      let v1 = a1 * s1 + a2 * v3
      let v2 = s2 + a2 * s1 + a3 * v3
      s1 = 2 * v1 - s1
      s2 = 2 * v2 - s2
      out[i] = v2 * level
      k += 1
    }
  }
}
