import ExpoModulesCore
import GameController
import UIKit

/// Keyboard shortcuts on a hardware keyboard: the Mac (the app runs there as an iPad app), or an iPad
/// or iPhone with a keyboard attached. JS says which keys it wants (`setCommands`) and hears which was
/// pressed (`onKeyCommand`); what a key does is decided in JS (src/state/keyCommands.ts).
///
/// Adapted from the owner's dundundun app (modules/todo-key-commands), where the approach shipped:
///
/// - **Key commands are found on the responder chain, starting at the first responder.** While a text
///   field has focus that chain runs up through the root view controller, so the commands are added
///   there. With nothing focused there is no chain at all, so a one-point view in the window
///   (`KeySink`) is made first responder whenever nothing else is, and carries the same commands. It
///   draws nothing, takes no touches and adopts no text input protocol, so it raises no keyboard.
/// - **Since iOS 15, text input sees a key before key commands do** (`wantsPriorityOverSystemBehavior`
///   false), so a plain key like Space types into the lyrics rather than starting playback. JS
///   also drops Space and Escape while a field is focused, for the keys a field doesn't take. A spec
///   with `priority` (the text shortcuts, registered only while a field is focused) sets it true, so
///   ⌘Z and the arrows reach JS before the field acts on them.
/// - **UIKit calls only on the main queue**: a sync Function runs on the JS thread.
/// - **Letters that play notes** (`setNoteKeys`, while a Keys track's keyboard is open) are heard going down
///   and coming up by the sink's `pressesBegan` and `pressesEnded`, which a key command can't do, and are
///   named by where the key is (its HID usage), not by the character it types. JS leaves those letters out of
///   the shortcuts meanwhile (src/core/keys.ts `liveShortcuts`), so a key command never takes one first.
public class KeyCommandsModule: Module {
  static weak var current: KeyCommandsModule?

  private var ids: [String: String] = [:]
  private var specs: [KeyCommandSpec] = []
  private var noteKeys: Set<String> = []
  private var commands: [UIKeyCommand] = []
  private var sink: KeySink?
  private weak var commandHost: UIViewController?
  private var observers: [NSObjectProtocol] = []
  private var timer: Timer?

  public func definition() -> ModuleDefinition {
    Name("KeyCommands")

    Events("onKeyCommand", "onNoteKey", "onKeyboard")

    OnCreate {
      KeyCommandsModule.current = self
      let center = NotificationCenter.default
      for name in [Notification.Name.GCKeyboardDidConnect, .GCKeyboardDidDisconnect] {
        self.keyboardObservers.append(center.addObserver(forName: name, object: nil, queue: .main) { [weak self] _ in
          self?.sendEvent("onKeyboard", ["connected": Self.hasKeyboard()])
        })
      }
    }

    OnDestroy {
      for token in self.keyboardObservers { NotificationCenter.default.removeObserver(token) }
      self.keyboardObservers.removeAll()
      DispatchQueue.main.async { self.uninstall() }
    }

    Function("setCommands") { (specs: [KeyCommandSpec]) in
      DispatchQueue.main.async {
        self.specs = specs
        self.reinstall()
      }
    }

    /// The keys that play notes ("a", ";", "'": named as on a US keyboard, by where they are), reported as
    /// `onNoteKey` going down and coming up; none to stop.
    Function("setNoteKeys") { (keys: [String]) in
      DispatchQueue.main.async {
        self.noteKeys = Set(keys)
        if let sink = self.sink {
          sink.noteKeys = self.noteKeys
        } else {
          self.reinstall()
        }
      }
    }

    /// Whether a hardware keyboard is there to type on: always on a Mac.
    Function("hasKeyboard") { () -> Bool in
      Self.hasKeyboard()
    }
  }

  private var keyboardObservers: [NSObjectProtocol] = []

  // GCKeyboard is read on the main queue in the notifications above, and from JS's thread here; it's a
  // property read of a framework object, which GameController doesn't document as main-only.
  // Open risk, unconfirmed without a device: whether `coalesced` is set on a Mac running the app as an
  // iPad app, so a Mac answers true whatever it says.
  private static func hasKeyboard() -> Bool {
    ProcessInfo.processInfo.isiOSAppOnMac || GCKeyboard.coalesced != nil
  }

  /// Installs the commands, or swaps them on the sink already there: making a new sink would let go of
  /// a note key held while the screen's shortcuts change.
  private func reinstall() {
    if specs.isEmpty && noteKeys.isEmpty {
      uninstall()
    } else if let sink = sink, sink.window != nil {
      removeCommands()
      addCommands(specs)
      sink.commands = commands
    } else {
      uninstall()
      install(specs)
    }
  }

  private func addCommands(_ specs: [KeyCommandSpec]) {
    for spec in specs {
      let input = Self.keyInput(spec.input)
      let flags = Self.modifierFlags(spec.modifiers)
      let command = UIKeyCommand(input: input, modifierFlags: flags, action: #selector(UIResponder.tinpanKeyCommandFired(_:)))
      if !spec.title.isEmpty { command.discoverabilityTitle = spec.title }
      // The text shortcuts (⌘Z, ⌃⌘↑, the arrows with several cursors) would otherwise go to a focused text view first.
      if #available(iOS 15.0, *) { command.wantsPriorityOverSystemBehavior = spec.priority }
      commands.append(command)
      ids[Self.lookupKey(input: input, flags: flags)] = spec.id
    }
    if let root = commandHost ?? Self.hostWindow()?.rootViewController {
      for command in commands { root.addKeyCommand(command) }
      commandHost = root
    }
  }

  private func removeCommands() {
    if let host = commandHost {
      for command in commands { host.removeKeyCommand(command) }
    }
    commands.removeAll()
    ids.removeAll()
  }

  // MARK: - Installing

  private func install(_ specs: [KeyCommandSpec]) {
    guard let window = Self.hostWindow() else { return }
    commandHost = window.rootViewController
    addCommands(specs)

    let view = KeySink(frame: CGRect(x: 0, y: 0, width: 1, height: 1))
    view.commands = commands
    view.noteKeys = noteKeys
    view.isUserInteractionEnabled = false
    view.isAccessibilityElement = false
    view.backgroundColor = .clear
    window.addSubview(view)
    sink = view

    // Focus leaves the sink whenever a field takes it, and nothing hands it back when the field lets
    // go. These are the moments that happens; the timer is the backstop for the ones nobody announces.
    let center = NotificationCenter.default
    let names: [Notification.Name] = [
      UITextField.textDidEndEditingNotification,
      UITextView.textDidEndEditingNotification,
      UIResponder.keyboardDidHideNotification,
      UIApplication.didBecomeActiveNotification,
    ]
    for name in names {
      observers.append(center.addObserver(forName: name, object: nil, queue: .main) { [weak self] _ in
        // A turn later, so a field handing focus straight to another field has finished first.
        DispatchQueue.main.async { self?.reassertFocus() }
      })
    }
    timer = Timer.scheduledTimer(withTimeInterval: 0.5, repeats: true) { [weak self] _ in
      self?.reassertFocus()
    }
    reassertFocus()
  }

  private func uninstall() {
    timer?.invalidate()
    timer = nil
    for token in observers { NotificationCenter.default.removeObserver(token) }
    observers.removeAll()
    removeCommands()
    commandHost = nil
    // Lets go of any note key down, whether or not the sink has focus to resign.
    sink?.letGo()
    sink?.resignFirstResponder()
    sink?.removeFromSuperview()
    sink = nil
  }

  /// Makes the sink first responder when nothing else is. Never takes focus from anything that has
  /// it: a focused field is someone typing.
  private func reassertFocus() {
    guard let sink = sink, sink.window != nil, !sink.isFirstResponder else { return }
    if UIResponder.tinpanCurrentFirstResponder() == nil {
      sink.becomeFirstResponder()
    }
  }

  // MARK: - Firing

  fileprivate func fire(_ command: UIKeyCommand) {
    let key = Self.lookupKey(input: command.input ?? "", flags: command.modifierFlags)
    guard let id = ids[key] else { return }
    // With an alert up, the commands still reach the root view controller behind it.
    if Self.alertIsOnTop() { return }
    sendEvent("onKeyCommand", ["id": id])
  }

  fileprivate func noteKey(_ key: String, down: Bool) {
    sendEvent("onNoteKey", ["key": key, "down": down])
  }

  private static func alertIsOnTop() -> Bool {
    var top = hostWindow()?.rootViewController
    while let presented = top?.presentedViewController { top = presented }
    return top is UIAlertController
  }

  // MARK: - Helpers

  private static func lookupKey(input: String, flags: UIKeyModifierFlags) -> String {
    return "\(input)|\(flags.rawValue)"
  }

  private static func keyInput(_ name: String) -> String {
    switch name {
    case "escape": return UIKeyCommand.inputEscape
    case "up": return UIKeyCommand.inputUpArrow
    case "down": return UIKeyCommand.inputDownArrow
    case "left": return UIKeyCommand.inputLeftArrow
    case "right": return UIKeyCommand.inputRightArrow
    // Page-turner pedals send these (or the arrows).
    case "pageUp": return UIKeyCommand.inputPageUp
    case "pageDown": return UIKeyCommand.inputPageDown
    case "return": return "\r"
    case "delete": return UIKeyCommand.inputDelete
    default: return name
    }
  }

  static func modifierFlags(_ names: [String]) -> UIKeyModifierFlags {
    var flags: UIKeyModifierFlags = []
    for name in names {
      switch name {
      case "command": flags.insert(.command)
      case "shift": flags.insert(.shift)
      case "option": flags.insert(.alternate)
      case "control": flags.insert(.control)
      default: break
      }
    }
    return flags
  }

  private static func hostWindow() -> UIWindow? {
    let scenes = UIApplication.shared.connectedScenes.compactMap { $0 as? UIWindowScene }
    return scenes.first { $0.activationState == .foregroundActive }?.keyWindow
      ?? scenes.compactMap { $0.keyWindow }.first
  }
}

/// One shortcut as JS describes it (modules/key-commands/index.ts `KeyCommandSpec`).
struct KeyCommandSpec: Record {
  @Field var id: String = ""
  @Field var input: String = ""
  @Field var modifiers: [String] = []
  @Field var title: String = ""
  @Field var priority: Bool = false
}

/// The first responder of last resort. See the module's header comment.
final class KeySink: UIView {
  var commands: [UIKeyCommand] = []
  /// The keys that play notes; a key let out of the list while down is still reported coming up.
  var noteKeys: Set<String> = [] {
    didSet { for key in down.subtracting(noteKeys) { release(key) } }
  }
  /// The note keys down now, so each is reported coming up once, whatever modifiers are held by then.
  private var down: Set<String> = []

  override var canBecomeFirstResponder: Bool { true }

  override var keyCommands: [UIKeyCommand]? { commands }

  override func pressesBegan(_ presses: Set<UIPress>, with event: UIPressesEvent?) {
    var rest = Set<UIPress>()
    for press in presses {
      // A letter held with ⌘, ⌥ or ⌃ is a shortcut, never a note.
      guard let key = press.key, let name = Self.noteName(key), noteKeys.contains(name),
        key.modifierFlags.intersection([.command, .alternate, .control]).isEmpty
      else {
        rest.insert(press)
        continue
      }
      if down.insert(name).inserted { KeyCommandsModule.current?.noteKey(name, down: true) }
    }
    if !rest.isEmpty { super.pressesBegan(rest, with: event) }
  }

  override func pressesEnded(_ presses: Set<UIPress>, with event: UIPressesEvent?) {
    let rest = ended(presses)
    if !rest.isEmpty { super.pressesEnded(rest, with: event) }
  }

  override func pressesCancelled(_ presses: Set<UIPress>, with event: UIPressesEvent?) {
    let rest = ended(presses)
    if !rest.isEmpty { super.pressesCancelled(rest, with: event) }
  }

  /// Focus going to a text field takes the keys' coming up with it, so whatever is down is let go now.
  override func resignFirstResponder() -> Bool {
    letGo()
    return super.resignFirstResponder()
  }

  func letGo() {
    for key in down { release(key) }
  }

  /// Reports the note keys among `presses` coming up, and returns the rest.
  private func ended(_ presses: Set<UIPress>) -> Set<UIPress> {
    var rest = Set<UIPress>()
    for press in presses {
      if let key = press.key, let name = Self.noteName(key), down.contains(name) {
        release(name)
      } else {
        rest.insert(press)
      }
    }
    return rest
  }

  private func release(_ name: String) {
    guard down.remove(name) != nil else { return }
    KeyCommandsModule.current?.noteKey(name, down: false)
  }

  /// A letter key, `;` or `'`, named as a US keyboard prints it, by where it is rather than what it types.
  static func noteName(_ key: UIKey) -> String? {
    let usage = key.keyCode.rawValue
    let a = UIKeyboardHIDUsage.keyboardA.rawValue
    let z = UIKeyboardHIDUsage.keyboardZ.rawValue
    if usage >= a && usage <= z, let scalar = UnicodeScalar(UInt32(97 + usage - a)) { return String(Character(scalar)) }
    if key.keyCode == .keyboardSemicolon { return ";" }
    if key.keyCode == .keyboardQuote { return "'" }
    return nil
  }
}

extension UIResponder {
  /// Every key command's action. Defined on every responder so the first responder, whatever it is,
  /// handles it and the walk ends there.
  @objc func tinpanKeyCommandFired(_ sender: UIKeyCommand) {
    KeyCommandsModule.current?.fire(sender)
  }

  fileprivate static weak var tinpanFoundFirstResponder: UIResponder?

  /// The current first responder, or nil when there is none. An action sent to nil goes to the first
  /// responder; with none UIKit may deliver it further up instead, so the answer is only believed if
  /// that responder says it is first.
  fileprivate static func tinpanCurrentFirstResponder() -> UIResponder? {
    tinpanFoundFirstResponder = nil
    UIApplication.shared.sendAction(#selector(UIResponder.tinpanCaptureFirstResponder(_:)), to: nil, from: nil, for: nil)
    guard let found = tinpanFoundFirstResponder, found.isFirstResponder else { return nil }
    return found
  }

  @objc fileprivate func tinpanCaptureFirstResponder(_ sender: Any?) {
    UIResponder.tinpanFoundFirstResponder = self
  }
}
