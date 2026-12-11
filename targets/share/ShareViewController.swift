import UIKit
import UniformTypeIdentifiers

// "Tinpan" in another app's share sheet, for a recording from Voice Memos or Files. The extension
// only copies the audio into the App Group's Inbox folder, with a small JSON file beside it holding the
// name it was shared with; the app does the rest (src/core/inbox.ts, the song list's "From other apps").
// Copying rather than converting keeps it quick and keeps the recording exactly as it was.
@MainActor
class ShareViewController: UIViewController {
  /// Must match modules/song-files/ios/SongFilesModule.swift and plugins/withAppGroup.js.
  private static let appGroup = "group.com.fdsimms.tinpan"

  /// The kinds of recording the app lists and plays: src/core/library.ts `AUDIO_FILE`, which
  /// tests/core/inbox.test.ts checks this against. Anything else would wait in the inbox unseen.
  nonisolated static let audioExtensions: Set<String> = ["m4a", "caf", "wav", "aif", "aiff", "mp3", "aac", "flac"]

  /// A shared file of a kind the app can't use (`audioExtensions`).
  private struct UnsupportedKind: Error {}

  // The app's colors (src/ui/theme.ts). Outside a song the accent is ink, and text on it is the background.
  private static let paper = UIColor { $0.userInterfaceStyle == .dark ? UIColor(hex: 0x1E1B20) : UIColor(hex: 0xFFFFFF) }
  private static let ink = UIColor { $0.userInterfaceStyle == .dark ? UIColor(hex: 0xF3EFEA) : UIColor(hex: 0x16130F) }
  private static let inkSoft = UIColor { $0.userInterfaceStyle == .dark ? UIColor(hex: 0xB4ACA5) : UIColor(hex: 0x6B645C) }
  private static let accent = UIColor { $0.userInterfaceStyle == .dark ? UIColor(hex: 0xF3EFEA) : UIColor(hex: 0x16130F) }
  private static let onAccent = UIColor { $0.userInterfaceStyle == .dark ? UIColor(hex: 0x141216) : UIColor(hex: 0xFFFFFF) }

  private let titleLabel = UILabel()
  private let detailLabel = UILabel()
  private let spinner = UIActivityIndicatorView(style: .medium)
  private let doneButton = UIButton(type: .system)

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

    var config = UIButton.Configuration.filled()
    config.baseBackgroundColor = Self.accent
    config.baseForegroundColor = Self.onAccent
    config.cornerStyle = .capsule
    config.title = "Done"
    doneButton.configuration = config
    doneButton.addTarget(self, action: #selector(done), for: .touchUpInside)

    let stack = UIStackView(arrangedSubviews: [spinner, titleLabel, detailLabel, doneButton])
    stack.axis = .vertical
    stack.spacing = 12
    stack.alignment = .fill
    stack.translatesAutoresizingMaskIntoConstraints = false
    card.addSubview(stack)

    NSLayoutConstraint.activate([
      card.centerYAnchor.constraint(equalTo: view.centerYAnchor),
      card.leadingAnchor.constraint(equalTo: view.leadingAnchor, constant: 24),
      card.trailingAnchor.constraint(equalTo: view.trailingAnchor, constant: -24),
      stack.topAnchor.constraint(equalTo: card.topAnchor, constant: 24),
      stack.bottomAnchor.constraint(equalTo: card.bottomAnchor, constant: -20),
      stack.leadingAnchor.constraint(equalTo: card.leadingAnchor, constant: 20),
      stack.trailingAnchor.constraint(equalTo: card.trailingAnchor, constant: -20),
      doneButton.heightAnchor.constraint(greaterThanOrEqualToConstant: 44),
    ])
  }

  private func show(title: String, detail: String?, busy: Bool) {
    titleLabel.text = title
    detailLabel.text = detail
    detailLabel.isHidden = detail == nil
    if busy { spinner.startAnimating() } else { spinner.stopAnimating() }
    spinner.isHidden = !busy
    doneButton.isHidden = busy
  }

  @objc private func done() {
    extensionContext?.completeRequest(returningItems: nil)
  }

  // MARK: - Saving

  private func save() async {
    guard let inbox = FileManager.default.containerURL(forSecurityApplicationGroupIdentifier: Self.appGroup)?
      .appendingPathComponent("Inbox", isDirectory: true)
    else {
      show(title: "Couldn't save the recording", detail: "Tinpan's shared folder isn't available. Open Tinpan once, then share it again.", busy: false)
      return
    }
    let providers = (extensionContext?.inputItems as? [NSExtensionItem] ?? [])
      .flatMap { $0.attachments ?? [] }
      .filter { $0.registeredTypeIdentifiers.contains { UTType($0)?.conforms(to: .audio) == true } }
    guard !providers.isEmpty else {
      show(title: "There's no recording here", detail: "Share a recording from Voice Memos or Files.", busy: false)
      return
    }
    var saved = 0
    var refused = 0
    for provider in providers {
      do {
        try await Self.copy(provider, into: inbox)
        saved += 1
      } catch is UnsupportedKind {
        refused += 1
      } catch {
        // Counted as neither: "Try sharing it again" below.
      }
    }
    let kinds = "Tinpan takes M4A, CAF, WAV, AIFF, MP3, AAC and FLAC recordings."
    if saved == 0 && refused > 0 {
      show(title: refused == 1 ? "Couldn't save this recording" : "Couldn't save these recordings", detail: "\(kinds) Save \(refused == 1 ? "it" : "them") as one of those in the app \(refused == 1 ? "it" : "they") came from, then share \(refused == 1 ? "it" : "them") again.", busy: false)
    } else if saved == 0 {
      show(title: "Couldn't save the recording", detail: "Try sharing it again.", busy: false)
    } else {
      let it = saved == 1 ? "it" : "them"
      var detail = "Open Tinpan to start a song with \(it) or add \(it) to one."
      if refused > 0 { detail += " \(refused == 1 ? "1 other recording wasn't saved" : "\(refused) other recordings weren't saved"). \(kinds)" }
      show(title: saved == 1 ? "Saved to Tinpan" : "Saved \(saved) recordings to Tinpan", detail: detail, busy: false)
    }
  }

  /// Copies one shared recording into the inbox as `<id>.<ext>`, with `<id>.json` beside it, or throws
  /// `UnsupportedKind` for a kind the app can't use. Not on the main actor: the provider calls back on
  /// a queue of its own.
  private nonisolated static func copy(_ provider: NSItemProvider, into inbox: URL) async throws {
    guard let type = provider.registeredTypeIdentifiers.first(where: { UTType($0)?.conforms(to: .audio) == true }) else { return }
    let suggested = provider.suggestedName
    try FileManager.default.createDirectory(at: inbox, withIntermediateDirectories: true)
    let id = UUID().uuidString
    try await withCheckedThrowingContinuation { (done: CheckedContinuation<Void, Error>) in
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
        let detailsURL = inbox.appendingPathComponent("\(id).json")
        do {
          // The details first: the app lists a recording as soon as its audio is there, and would
          // name it "Shared recording" if it came before them.
          let details: [String: String] = [
            "name": suggested ?? url.deletingPathExtension().lastPathComponent,
            "sharedAt": ISO8601DateFormatter().string(from: Date()),
          ]
          let json = try JSONSerialization.data(withJSONObject: details)
          try json.write(to: detailsURL, options: .atomic)
          try FileManager.default.copyItem(at: url, to: inbox.appendingPathComponent("\(id).\(ext)"))
          done.resume()
        } catch {
          try? FileManager.default.removeItem(at: detailsURL)
          done.resume(throwing: error)
        }
      }
    }
  }
}

private extension UIColor {
  convenience init(hex: UInt32) {
    self.init(
      red: CGFloat((hex >> 16) & 0xFF) / 255,
      green: CGFloat((hex >> 8) & 0xFF) / 255,
      blue: CGFloat(hex & 0xFF) / 255,
      alpha: 1
    )
  }
}
