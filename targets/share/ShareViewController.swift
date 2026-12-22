import UIKit
import UniformTypeIdentifiers

// "Tinpan" in another app's share sheet, for a recording from Voice Memos or Files. The extension
// only copies the audio into the App Group's Inbox folder, with a small JSON file beside it holding the
// name it was shared with; the app does the rest (src/core/inbox.ts, the song list's "From other apps").
// Copying rather than converting keeps it quick and keeps the recording exactly as it was.
//
// Once a single recording is saved, the card offers the next step: rename it, start a song with it, add
// it to one of the recent songs, or open Tinpan. A choice is only written into the details file
// (`then`, src/core/inbox.ts `InboxPlan`) for the app to carry out when it next opens, so this process
// never touches the iCloud songs folder.
@MainActor
class ShareViewController: UIViewController {
  /// Must match modules/song-files/ios/SongFilesModule.swift and plugins/withAppGroup.js.
  private static let appGroup = "group.com.fdsimms.tinpan"

  /// The kinds of recording the app lists and plays: src/core/library.ts `AUDIO_FILE`, which
  /// tests/core/inbox.test.ts checks this against. Anything else would wait in the inbox unseen.
  nonisolated static let audioExtensions: Set<String> = ["m4a", "caf", "wav", "aif", "aiff", "mp3", "aac", "flac"]

  /// A shared file of a kind the app can't use (`audioExtensions`).
  private struct UnsupportedKind: Error {}

  /// One recording copied into the inbox, with what its details file holds.
  private struct Saved {
    let id: String
    var name: String
    let sharedAt: String
  }

  /// A song offered under "Add to a song", from the list the app keeps (src/core/widget.ts `shareSongsJson`).
  private struct OfferedSong: Decodable {
    let id: String
    let title: String
    let light: String
    let dark: String
  }

  private struct OfferedSongs: Decodable { let songs: [OfferedSong] }

  // The app's colors (src/ui/theme.ts). Outside a song the accent is ink, and text on it is the background.
  private static let paper = UIColor { $0.userInterfaceStyle == .dark ? UIColor(hex: 0x1E1B20) : UIColor(hex: 0xFFFFFF) }
  private static let fill = UIColor { $0.userInterfaceStyle == .dark ? UIColor(hex: 0x2A262D) : UIColor(hex: 0xEFEBE5) }
  private static let ink = UIColor { $0.userInterfaceStyle == .dark ? UIColor(hex: 0xF3EFEA) : UIColor(hex: 0x16130F) }
  private static let inkSoft = UIColor { $0.userInterfaceStyle == .dark ? UIColor(hex: 0xB4ACA5) : UIColor(hex: 0x59524A) }
  private static let inkFaint = UIColor { $0.userInterfaceStyle == .dark ? UIColor(hex: 0x958D96) : UIColor(hex: 0x6E675F) }
  private static let accent = UIColor { $0.userInterfaceStyle == .dark ? UIColor(hex: 0xF3EFEA) : UIColor(hex: 0x16130F) }
  private static let onAccent = UIColor { $0.userInterfaceStyle == .dark ? UIColor(hex: 0x141216) : UIColor(hex: 0xFFFFFF) }

  private let titleLabel = UILabel()
  private let detailLabel = UILabel()
  private let spinner = UIActivityIndicatorView(style: .medium)
  private let nameCaption = UILabel()
  private let nameField = UITextField()
  private let actions = UIStackView()

  private var inbox: URL?
  private var saved: [Saved] = []
  /// The name the field started with, so a change is written only when there is one.
  private var shownName = ""

  /// How a button looks: the one thing to do, another thing to do, or leaving it.
  private enum Look { case primary, secondary, quiet }

  override func viewDidLoad() {
    super.viewDidLoad()
    view.backgroundColor = UIColor.black.withAlphaComponent(0.4)
    setUpCard()
    show(title: "Saving to Tinpan", detail: nil, busy: true)
    Task { await save() }
  }

  private func setUpCard() {
    let card = UIView()
    card.backgroundColor = Self.paper
    card.layer.cornerRadius = 18
    card.translatesAutoresizingMaskIntoConstraints = false
    view.addSubview(card)

    titleLabel.font = .systemFont(ofSize: 19, weight: .semibold)
    titleLabel.textColor = Self.ink
    titleLabel.numberOfLines = 0
    titleLabel.textAlignment = .center
    detailLabel.font = .systemFont(ofSize: 16)
    detailLabel.textColor = Self.inkSoft
    detailLabel.numberOfLines = 0
    detailLabel.textAlignment = .center

    nameCaption.text = "Name"
    nameCaption.font = .systemFont(ofSize: 13)
    nameCaption.textColor = Self.inkFaint
    nameField.font = .systemFont(ofSize: 16)
    nameField.textColor = Self.ink
    nameField.backgroundColor = Self.fill
    nameField.layer.cornerRadius = 12
    nameField.clearButtonMode = .whileEditing
    nameField.returnKeyType = .done
    nameField.autocapitalizationType = .sentences
    nameField.leftView = UIView(frame: CGRect(x: 0, y: 0, width: 12, height: 44))
    nameField.leftViewMode = .always
    nameField.addTarget(self, action: #selector(nameDone), for: .editingDidEndOnExit)
    nameField.heightAnchor.constraint(greaterThanOrEqualToConstant: 44).isActive = true

    actions.axis = .vertical
    actions.spacing = 8
    actions.alignment = .fill

    let nameStack = UIStackView(arrangedSubviews: [nameCaption, nameField])
    nameStack.axis = .vertical
    nameStack.spacing = 6
    nameStack.alignment = .fill
    nameStack.isHidden = true

    let stack = UIStackView(arrangedSubviews: [spinner, titleLabel, detailLabel, nameStack, actions])
    stack.axis = .vertical
    stack.spacing = 12
    stack.alignment = .fill
    stack.translatesAutoresizingMaskIntoConstraints = false
    card.addSubview(stack)

    // Centered, and pushed up by the keyboard while the name is being edited.
    let centered = card.centerYAnchor.constraint(equalTo: view.centerYAnchor)
    centered.priority = .defaultHigh
    NSLayoutConstraint.activate([
      centered,
      card.bottomAnchor.constraint(lessThanOrEqualTo: view.keyboardLayoutGuide.topAnchor, constant: -12),
      card.topAnchor.constraint(greaterThanOrEqualTo: view.safeAreaLayoutGuide.topAnchor, constant: 12),
      card.leadingAnchor.constraint(equalTo: view.leadingAnchor, constant: 24),
      card.trailingAnchor.constraint(equalTo: view.trailingAnchor, constant: -24),
      stack.topAnchor.constraint(equalTo: card.topAnchor, constant: 24),
      stack.bottomAnchor.constraint(equalTo: card.bottomAnchor, constant: -20),
      stack.leadingAnchor.constraint(equalTo: card.leadingAnchor, constant: 20),
      stack.trailingAnchor.constraint(equalTo: card.trailingAnchor, constant: -20),
    ])
  }

  private var nameStack: UIView? { nameField.superview }

  /// Draws the card: a title, optional detail text, optionally the name field, and the buttons.
  private func show(title: String, detail: String?, busy: Bool, editableName: Bool = false, buttons: [(String, Look, () -> Void)] = []) {
    titleLabel.text = title
    detailLabel.text = detail
    detailLabel.isHidden = detail == nil
    if busy { spinner.startAnimating() } else { spinner.stopAnimating() }
    spinner.isHidden = !busy
    nameStack?.isHidden = !editableName
    for old in actions.arrangedSubviews {
      actions.removeArrangedSubview(old)
      old.removeFromSuperview()
    }
    for (label, look, handler) in buttons { actions.addArrangedSubview(makeButton(label, look, handler)) }
  }

  private func makeButton(_ title: String, _ look: Look, _ handler: @escaping () -> Void, dot: UIColor? = nil) -> UIButton {
    var config = UIButton.Configuration.filled()
    switch look {
    case .primary:
      config.baseBackgroundColor = Self.accent
      config.baseForegroundColor = Self.onAccent
    case .secondary:
      config.baseBackgroundColor = Self.fill
      config.baseForegroundColor = Self.ink
    case .quiet:
      config.baseBackgroundColor = .clear
      config.baseForegroundColor = Self.inkSoft
    }
    config.cornerStyle = .capsule
    config.title = title
    if let dot {
      config.image = UIImage(systemName: "circle.fill")?.withTintColor(dot, renderingMode: .alwaysOriginal)
      config.imagePadding = 8
      config.preferredSymbolConfigurationForImage = UIImage.SymbolConfiguration(pointSize: 10)
    }
    let button = UIButton(configuration: config, primaryAction: UIAction { _ in handler() })
    button.heightAnchor.constraint(greaterThanOrEqualToConstant: 44).isActive = true
    return button
  }

  @objc private func nameDone() {
    nameField.resignFirstResponder()
  }

  @objc private func done() {
    flushName()
    extensionContext?.completeRequest(returningItems: nil)
  }

  // MARK: - Saving

  private func save() async {
    guard let inbox = FileManager.default.containerURL(forSecurityApplicationGroupIdentifier: Self.appGroup)?
      .appendingPathComponent("Inbox", isDirectory: true)
    else {
      show(title: "Couldn't save the recording", detail: "Tinpan's shared folder isn't available. Open Tinpan once, then share it again.", busy: false, buttons: [("Done", .primary, { [weak self] in self?.done() })])
      return
    }
    self.inbox = inbox
    let providers = (extensionContext?.inputItems as? [NSExtensionItem] ?? [])
      .flatMap { $0.attachments ?? [] }
      .filter { $0.registeredTypeIdentifiers.contains { UTType($0)?.conforms(to: .audio) == true } }
    guard !providers.isEmpty else {
      show(title: "There's no recording here", detail: "Share a recording from Voice Memos or Files.", busy: false, buttons: [("Done", .primary, { [weak self] in self?.done() })])
      return
    }
    var refused = 0
    for provider in providers {
      do {
        saved.append(try await Self.copy(provider, into: inbox))
      } catch is UnsupportedKind {
        refused += 1
      } catch {
        // Counted as neither: "Try sharing it again" below.
      }
    }
    let doneOnly: [(String, Look, () -> Void)] = [("Done", .primary, { [weak self] in self?.done() })]
    let kinds = "Tinpan takes M4A, CAF, WAV, AIFF, MP3, AAC and FLAC recordings."
    if saved.isEmpty && refused > 0 {
      show(title: refused == 1 ? "Couldn't save this recording" : "Couldn't save these recordings", detail: "\(kinds) Save \(refused == 1 ? "it" : "them") as one of those in the app \(refused == 1 ? "it" : "they") came from, then share \(refused == 1 ? "it" : "them") again.", busy: false, buttons: doneOnly)
    } else if saved.isEmpty {
      show(title: "Couldn't save the recording", detail: "Try sharing it again.", busy: false, buttons: doneOnly)
    } else {
      showSaved(refused: refused)
    }
  }

  /// The card after the copy. One recording can be named and sent on; several (or one beside a refused
  /// file) keep the plain confirmation, since a name and a song for each wouldn't fit on a card.
  private func showSaved(refused: Int) {
    let kinds = "Tinpan takes M4A, CAF, WAV, AIFF, MP3, AAC and FLAC recordings."
    let quiet: (String, Look, () -> Void) = ("Done", .quiet, { [weak self] in self?.done() })
    let open: (String, Look, () -> Void) = ("Open Tinpan", .primary, { [weak self] in self?.openTinpan() })
    if saved.count == 1 && refused == 0 {
      shownName = displayName(saved[0].name)
      nameField.text = shownName
      var buttons: [(String, Look, () -> Void)] = [("Start a song", .primary, { [weak self] in self?.choose(["kind": "new"], newSong: true) })]
      if !offeredSongs().isEmpty { buttons.append(("Add to a song", .secondary, { [weak self] in self?.showSongs() })) }
      buttons.append(("Open Tinpan", .secondary, { [weak self] in self?.openTinpan() }))
      buttons.append(quiet)
      show(title: "Saved to Tinpan", detail: nil, busy: false, editableName: true, buttons: buttons)
      return
    }
    let it = saved.count == 1 ? "it" : "them"
    var detail = "Open Tinpan to start a song with \(it) or add \(it) to one."
    if refused > 0 { detail += " \(refused == 1 ? "1 other recording wasn't saved" : "\(refused) other recordings weren't saved"). \(kinds)" }
    show(title: saved.count == 1 ? "Saved to Tinpan" : "Saved \(saved.count) recordings to Tinpan", detail: detail, busy: false, buttons: [open, quiet])
  }

  // MARK: - After the copy

  /// "Kitchen idea.m4a" is shown as "Kitchen idea", the way the app names the take.
  private func displayName(_ name: String) -> String {
    let ext = (name as NSString).pathExtension.lowercased()
    return Self.audioExtensions.contains(ext) ? (name as NSString).deletingPathExtension : name
  }

  private func offeredSongs() -> [OfferedSong] {
    guard let url = FileManager.default.containerURL(forSecurityApplicationGroupIdentifier: Self.appGroup)?
      .appendingPathComponent("Widget", isDirectory: true)
      .appendingPathComponent("share-songs.json"),
      let data = try? Data(contentsOf: url),
      let file = try? JSONDecoder().decode(OfferedSongs.self, from: data)
    else { return [] }
    return file.songs
  }

  private func showSongs() {
    nameField.resignFirstResponder()
    show(title: "Add to which song?", detail: nil, busy: false)
    for song in offeredSongs() {
      let hex = traitCollection.userInterfaceStyle == .dark ? song.dark : song.light
      let color = UIColor(hexString: hex) ?? Self.ink
      actions.addArrangedSubview(makeButton(song.title, .secondary, { [weak self] in
        self?.choose(["kind": "add", "songId": song.id], songTitle: song.title)
      }, dot: color))
    }
    actions.addArrangedSubview(makeButton("Back", .quiet, { [weak self] in self?.showSaved(refused: 0) }))
  }

  /// Writes what was chosen beside the recording, for the app to carry out, and says so.
  private func choose(_ plan: [String: String], newSong: Bool = false, songTitle: String? = nil) {
    guard let inbox, !saved.isEmpty else { return }
    nameField.resignFirstResponder()
    let name = currentName()
    saved[0].name = name
    do {
      try Self.writeDetails(inbox: inbox, saved: saved[0], then: plan)
    } catch {
      show(title: "Couldn't save your choice", detail: "The recording is saved in Tinpan. Open Tinpan to put it in a song.", busy: false, buttons: [("Open Tinpan", .primary, { [weak self] in self?.openTinpan() }), ("Done", .quiet, { [weak self] in self?.done() })])
      return
    }
    let detail = newSong
      ? "\"\(name)\" becomes a new song the next time you open Tinpan."
      : "\"\(name)\" becomes a new take the next time you open Tinpan."
    show(title: newSong ? "Saved to Tinpan" : "Added to \(songTitle ?? "the song")", detail: detail, busy: false, buttons: [("Open Tinpan", .primary, { [weak self] in self?.openTinpan() }), ("Done", .quiet, { [weak self] in self?.done() })])
  }

  /// What's in the name field, or the shared name when it's blank.
  private func currentName() -> String {
    let typed = (nameField.text ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
    return typed.isEmpty ? shownName : typed
  }

  /// Writes a changed name into the details before leaving, so Done and Open Tinpan keep it too.
  private func flushName() {
    guard let inbox, saved.count == 1, nameField.superview?.isHidden == false else { return }
    let name = currentName()
    guard name != shownName else { return }
    shownName = name
    saved[0].name = name
    try? Self.writeDetails(inbox: inbox, saved: saved[0], then: nil)
  }

  /// iOS gives an extension no supported way to open its app. This walks up to the `UIApplication`
  /// and calls its open method by name, which works on current iOS but isn't promised to; when it can't
  /// be reached the card says so rather than leaving a button that does nothing. Not run on a device.
  private func openTinpan() {
    flushName()
    guard let url = URL(string: "tinpan://") else { return }
    var responder: UIResponder? = self
    while let current = responder {
      if let app = current as? UIApplication {
        typealias Open = @convention(c) (AnyObject, Selector, URL, [UIApplication.OpenExternalURLOptionsKey: Any], ((Bool) -> Void)?) -> Void
        let selector = NSSelectorFromString("openURL:options:completionHandler:")
        if app.responds(to: selector) {
          let call = unsafeBitCast(app.method(for: selector), to: Open.self)
          call(app, selector, url, [:], nil)
          extensionContext?.completeRequest(returningItems: nil)
          return
        }
      }
      responder = current.next
    }
    detailLabel.text = "Couldn't open Tinpan from here. Open it from your Home Screen."
    detailLabel.isHidden = false
  }

  /// Writes `<id>.json`: the name it was shared with, when, and what was chosen for it.
  private nonisolated static func writeDetails(inbox: URL, saved: Saved, then: [String: String]?) throws {
    var details: [String: Any] = ["name": saved.name, "sharedAt": saved.sharedAt]
    if let then { details["then"] = then }
    let json = try JSONSerialization.data(withJSONObject: details)
    try json.write(to: inbox.appendingPathComponent("\(saved.id).json"), options: .atomic)
  }

  /// Copies one shared recording into the inbox as `<id>.<ext>`, with `<id>.json` beside it, or throws
  /// `UnsupportedKind` for a kind the app can't use. Not on the main actor: the provider calls back on
  /// a queue of its own.
  private nonisolated static func copy(_ provider: NSItemProvider, into inbox: URL) async throws -> Saved {
    guard let type = provider.registeredTypeIdentifiers.first(where: { UTType($0)?.conforms(to: .audio) == true }) else { throw CocoaError(.fileReadUnknown) }
    let suggested = provider.suggestedName
    try FileManager.default.createDirectory(at: inbox, withIntermediateDirectories: true)
    let id = UUID().uuidString
    return try await withCheckedThrowingContinuation { (done: CheckedContinuation<Saved, Error>) in
      // The file at `url` is only there until this returns, so it's copied inside.
      _ = provider.loadFileRepresentation(forTypeIdentifier: type) { url, error in
        guard let url else {
          done.resume(throwing: error ?? CocoaError(.fileReadUnknown))
          return
        }
        let ext = url.pathExtension.isEmpty ? (UTType(type)?.preferredFilenameExtension ?? "m4a") : url.pathExtension
        guard ShareViewController.audioExtensions.contains(ext.lowercased()) else {
          done.resume(throwing: UnsupportedKind())
          return
        }
        let saved = Saved(id: id, name: suggested ?? url.deletingPathExtension().lastPathComponent, sharedAt: ISO8601DateFormatter().string(from: Date()))
        do {
          // The details first: the app lists a recording as soon as its audio is there, and would
          // name it "Shared recording" if it came before them.
          try writeDetails(inbox: inbox, saved: saved, then: nil)
          try FileManager.default.copyItem(at: url, to: inbox.appendingPathComponent("\(id).\(ext)"))
          done.resume(returning: saved)
        } catch {
          try? FileManager.default.removeItem(at: inbox.appendingPathComponent("\(id).json"))
          done.resume(throwing: error)
        }
      }
    }
  }
}

private extension UIColor {
  /// "#C9501D", as the app's song colors are written.
  convenience init?(hexString: String) {
    guard let value = UInt32(hexString.trimmingCharacters(in: CharacterSet(charactersIn: "#")), radix: 16) else { return nil }
    self.init(hex: value)
  }

  convenience init(hex: UInt32) {
    self.init(
      red: CGFloat((hex >> 16) & 0xFF) / 255,
      green: CGFloat((hex >> 8) & 0xFF) / 255,
      blue: CGFloat(hex & 0xFF) / 255,
      alpha: 1
    )
  }
}
