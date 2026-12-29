import AVFoundation

/// Why iOS wouldn't give the microphone, in its words.
struct InputRefused: Error {
  let reason: String
}

/// Runs an engine call that can raise, throwing `InputRefused` where it did (Raised.h).
func refusable(_ body: () -> Void) throws {
  if let reason = TinpanRaised(body) { throw InputRefused(reason: reason) }
}

extension AVAudioNode {
  /// `installTap` on bus 0 that throws where iOS would close the app.
  func tap(bufferSize: AVAudioFrameCount, format: AVAudioFormat?, _ block: @escaping AVAudioNodeTapBlock) throws {
    try refusable { installTap(onBus: 0, bufferSize: bufferSize, format: format, block: block) }
  }
}

extension AVAudioInputNode {
  /// The tap every microphone use goes through (tests/core/inputTap.test.ts). An engine can go on reporting the
  /// rate from before a USB interface was plugged in, and a tap asked for in that format is refused, so the
  /// hardware's rate is checked first: a new engine reads the right one.
  func tapMicrophone(bufferSize: AVAudioFrameCount, format: AVAudioFormat, _ block: @escaping AVAudioNodeTapBlock) throws {
    let hardware = inputFormat(forBus: 0).sampleRate
    guard hardware == format.sampleRate else {
      throw InputRefused(reason: "microphone \(Int(hardware)) Hz, engine \(Int(format.sampleRate)) Hz")
    }
    try tap(bufferSize: bufferSize, format: format, block)
  }
}
