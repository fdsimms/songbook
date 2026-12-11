import ExpoModulesCore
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
///   left false), so a plain key like Space types into the lyrics rather than starting playback. JS
///   also drops Space and Escape while a field is focused, for the keys a field doesn't take.
/// - **UIKit calls only on the main queue**: a sync Function runs on the JS thread.
public class KeyCommandsModule: Module {
  static weak var current: KeyCommandsModule?

  private var ids: [String: String] = [:]
  private var commands: [UIKeyCommand] = []
  private var sink: KeySink?
  private weak var commandHost: UIViewController?
  private var observers: [NSObjectProtocol] = []
  private var timer: Timer?

  public func definition() -> ModuleDefinition {
    Name("KeyCommands")

    Events("onKeyCommand")

    OnCreate {
      KeyCommandsModule.current = self
    }

    OnDestroy {
      DispatchQueue.main.async { self.uninstall() }
    }

    Function("setCommands") { (specs: [KeyCommandSpec]) in
      DispatchQueue.main.async {
        self.uninstall()
        if !specs.isEmpty { self.install(specs) }
      }
    }
  }

  // MARK: - Installing

  private func install(_ specs: [KeyCommandSpec]) {
    guard let window = Self.hostWindow() else { return }

    for spec in specs {
      let input = Self.keyInput(spec.input)
      let flags = Self.modifierFlags(spec.modifiers)
      let command = UIKeyCommand(input: input, modifierFlags: flags, action: #selector(UIResponder.tinpanKeyCommandFired(_:)))
      if !spec.title.isEmpty { command.discoverabilityTitle = spec.title }
      commands.append(command)
      ids[Self.lookupKey(input: input, flags: flags)] = spec.id
    }

    if let root = window.rootViewController {
      for command in commands { root.addKeyCommand(command) }
      commandHost = root
    }

    let view = KeySink(frame: CGRect(x: 0, y: 0, width: 1, height: 1))
    view.commands = commands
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
    if let host = commandHost {
      for command in commands { host.removeKeyCommand(command) }
    }
    commandHost = nil
    sink?.resignFirstResponder()
    sink?.removeFromSuperview()
    sink = nil
    commands.removeAll()
    ids.removeAll()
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
}

/// The first responder of last resort. See the module's header comment.
final class KeySink: UIView {
  var commands: [UIKeyCommand] = []

  override var canBecomeFirstResponder: Bool { true }

  override var keyCommands: [UIKeyCommand]? { commands }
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
