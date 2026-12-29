import AVFoundation

/// A call AVAudioEngine refuses by raising comes back as an error. A second tap on a bus is one it always
/// refuses; without Raised.m it ends this process. The refusal an interface causes needs one plugged in.
func checkInputTap() -> Bool {
  let engine = AVAudioEngine()
  let node = engine.mainMixerNode
  defer { node.removeTap(onBus: 0) }
  do {
    try node.tap(bufferSize: 1024, format: nil) { _, _ in }
    try node.tap(bufferSize: 1024, format: nil) { _, _ in }
    print("FAIL refused tap: a second tap on a bus went through")
    return false
  } catch let refused as InputRefused {
    print("ok   refused tap comes back as an error: \(refused.reason)")
    return true
  } catch {
    print("FAIL refused tap: \(error)")
    return false
  }
}
