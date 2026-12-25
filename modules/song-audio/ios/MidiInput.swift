import CoreMIDI
import Foundation

/// MIDI keyboards (USB, Bluetooth once paired in Settings, or whatever the Mac's own MIDI setup has) playing
/// a Keys track's keyboard while it's open (`armKeys` starts this, `disarmKeys` stops it). Every source is
/// listened to, and the ones plugged in later are picked up as they come.
///
/// A note on, a note off and the sustain pedal go straight to the synth from CoreMIDI's thread (`forward`),
/// so a key sounds without waiting for JavaScript; what they mean is src/core/keysInput.ts `midiMessage`,
/// which `forwards` mirrors. Each one is also handed on with the host time it arrived at (`onMessage`), so
/// JavaScript can light the key and record it where it was played.
final class MidiInput {
  /// Status, the two data bytes, and the host time the message came in at (now, when the source gave none).
  var onMessage: ((UInt8, UInt8, UInt8, UInt64) -> Void)?
  /// The keyboards plugged in changed.
  var onSources: (() -> Void)?
  /// Sends a message to the synth.
  var forward: ((UInt8, UInt8, UInt8) -> Void)?

  private var client = MIDIClientRef()
  private var port = MIDIPortRef()
  private var connected: [MIDIEndpointRef] = []
  private var networkWatch: NSObjectProtocol?
  private(set) var open = false

  /// Starts listening to every source. Returns false when CoreMIDI wouldn't make a client (no MIDI server).
  @discardableResult
  func start() -> Bool {
    if open { return true }
    var made = MIDIClientRef()
    let status = MIDIClientCreateWithBlock("Tinpan" as CFString, &made) { [weak self] note in
      switch note.pointee.messageID {
      case .msgSetupChanged, .msgObjectAdded, .msgObjectRemoved, .msgPropertyChanged:
        DispatchQueue.main.async {
          guard let self = self, self.open else { return }
          self.connectAll()
          self.onSources?()
        }
      default: break
      }
    }
    guard status == noErr else { return false }
    var input = MIDIPortRef()
    // MIDI 1.0 messages, as Universal MIDI Packets: a channel voice message is one word of type 2.
    let opened = MIDIInputPortCreateWithProtocol(made, "Tinpan keys" as CFString, ._1_0, &input) { [weak self] list, _ in
      self?.receive(list)
    }
    guard opened == noErr else {
      MIDIClientDispose(made)
      return false
    }
    client = made
    port = input
    open = true
    connectAll()
    // A computer connecting over the network, or leaving, adds and removes no source, so it's told of here.
    networkWatch = NotificationCenter.default.addObserver(forName: Notification.Name(MIDINetworkNotificationSessionDidChange), object: nil, queue: .main) { [weak self] _ in
      guard let self = self, self.open else { return }
      self.onSources?()
    }
    return true
  }

  func stop() {
    guard open else { return }
    open = false
    if let watch = networkWatch { NotificationCenter.default.removeObserver(watch) }
    networkWatch = nil
    for source in connected { MIDIPortDisconnectSource(port, source) }
    connected = []
    MIDIPortDispose(port)
    MIDIClientDispose(client)
    port = MIDIPortRef()
    client = MIDIClientRef()
  }

  /// The names of the keyboards plugged in now, leaving out any that are offline and the network session while
  /// nothing is connected to it.
  static func sourceNames() -> [String] {
    sourceNames(leavingOut: idleNetworkSource())
  }

  static func sourceNames(leavingOut idle: MIDIEndpointRef?) -> [String] {
    sources().filter { $0 != idle }.map { name(of: $0) }.filter { !$0.isEmpty }
  }

  /// iOS's own source for MIDI over the network ("Network Session 1"), while nothing is connected to it. iOS
  /// lists it, and not as offline, on a phone with no keyboard at all, so its name would say one is playing.
  /// It's still listened to (`connectAll`), so notes are heard as soon as something does connect.
  static func idleNetworkSource() -> MIDIEndpointRef? {
    let session = MIDINetworkSession.default()
    return session.connections().isEmpty ? session.sourceEndpoint() : nil
  }

  private static func sources() -> [MIDIEndpointRef] {
    (0..<MIDIGetNumberOfSources()).map { MIDIGetSource($0) }.filter { source in
      var offline: Int32 = 0
      MIDIObjectGetIntegerProperty(source, kMIDIPropertyOffline, &offline)
      return source != 0 && offline == 0
    }
  }

  private static func name(of endpoint: MIDIEndpointRef) -> String {
    var name: Unmanaged<CFString>?
    guard MIDIObjectGetStringProperty(endpoint, kMIDIPropertyDisplayName, &name) == noErr, let value = name else { return "" }
    return value.takeRetainedValue() as String
  }

  private func connectAll() {
    for source in connected { MIDIPortDisconnectSource(port, source) }
    connected = []
    for source in Self.sources() where MIDIPortConnectSource(port, source, nil) == noErr {
      connected.append(source)
    }
  }

  private func receive(_ list: UnsafePointer<MIDIEventList>) {
    for packet in list.unsafeSequence() {
      let stamp = packet.pointee.timeStamp
      let at = stamp == 0 ? mach_absolute_time() : stamp
      var words = packet.pointee.words
      let count = Int(packet.pointee.wordCount)
      let messages = withUnsafeBytes(of: &words) { raw in
        Self.messages(Array(raw.bindMemory(to: UInt32.self).prefix(count)))
      }
      for (status, d1, d2) in messages where Self.forwards(status, d1, d2) {
        forward?(status, d1, d2)
        onMessage?(status, d1, d2, at)
      }
    }
  }

  /// The MIDI 1.0 channel voice messages in a packet's words: status, data 1, data 2. Other kinds of message
  /// (system, MIDI 2.0, data) are stepped over by their length.
  static func messages(_ words: [UInt32]) -> [(UInt8, UInt8, UInt8)] {
    var out: [(UInt8, UInt8, UInt8)] = []
    var i = 0
    while i < words.count {
      let word = words[i]
      let type = word >> 28
      if type == 0x2 {
        out.append((UInt8((word >> 16) & 0xFF), UInt8((word >> 8) & 0x7F), UInt8(word & 0x7F)))
      }
      i += length(type)
    }
    return out
  }

  /// How many words a Universal MIDI Packet of `type` takes.
  private static func length(_ type: UInt32) -> Int {
    switch type {
    case 0x0, 0x1, 0x2, 0x6, 0x7: return 1
    case 0x3, 0x4, 0x8, 0x9, 0xA: return 2
    case 0xB, 0xC: return 3
    default: return 4
    }
  }

  /// src/core/keysInput.ts `midiMessage`: a note on or off, the sustain pedal (and reset all controllers, which
  /// lifts it), or all notes off. The rest (a
  /// program change, pitch bend, the mod wheel) are left alone, so a keyboard can't change the track's sound.
  static func forwards(_ status: UInt8, _ d1: UInt8, _ d2: UInt8) -> Bool {
    switch status & 0xF0 {
    case 0x80, 0x90: return true
    case 0xB0: return d1 == 64 || d1 == 120 || d1 == 121 || d1 == 123
    default: return false
    }
  }
}
