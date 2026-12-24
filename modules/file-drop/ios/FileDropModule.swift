import ExpoModulesCore
import UIKit
import UniformTypeIdentifiers

/// Audio files dragged onto a view: from Finder on the Mac (the app runs there as an iPad app), or from
/// Files beside the app on iPad. As with hover (modules/hover), JS asks for a view by its React tag
/// (`watch`), then hears when files are over it (`onFileOver`) and gets copies of what's dropped
/// (`onFileDrop`). What the files are for is decided in JS.
///
/// Open risk, not run where this was written: a drag from Finder reaching a `UIDropInteraction` on a
/// React Native view in an iPad app on the Mac, and the dropped file keeping its name in the copy
/// `loadFileRepresentation` hands over.
public class FileDropModule: Module {
  private var targets: [Int: DropTarget] = [:]

  public func definition() -> ModuleDefinition {
    Name("FileDrop")

    Events("onFileOver", "onFileDrop")

    OnDestroy {
      DispatchQueue.main.async { self.removeAll() }
    }

    // UIKit calls only on the main queue: a sync Function runs on the JS thread.
    Function("watch") { (tag: Int) in
      DispatchQueue.main.async {
        guard self.targets[tag] == nil,
              let view = self.appContext?.findView(withTag: tag, ofType: UIView.self) else { return }
        self.targets[tag] = DropTarget(
          view: view,
          over: { [weak self] over in self?.sendEvent("onFileOver", ["tag": tag, "over": over]) },
          dropped: { [weak self] files, failed in self?.sendEvent("onFileDrop", ["tag": tag, "files": files, "failed": failed]) })
      }
    }

    Function("unwatch") { (tag: Int) in
      DispatchQueue.main.async {
        self.targets.removeValue(forKey: tag)?.remove()
      }
    }
  }

  private func removeAll() {
    targets.values.forEach { $0.remove() }
    targets.removeAll()
  }
}

/// One view that takes dropped audio. The interaction holds its delegate weakly, so the module keeps this.
private final class DropTarget: NSObject, UIDropInteractionDelegate {
  private weak var view: UIView?
  private var interaction: UIDropInteraction?
  private let over: (Bool) -> Void
  private let dropped: ([[String: String]], [String]) -> Void

  init(view: UIView, over: @escaping (Bool) -> Void, dropped: @escaping ([[String: String]], [String]) -> Void) {
    self.view = view
    self.over = over
    self.dropped = dropped
    super.init()
    let interaction = UIDropInteraction(delegate: self)
    view.addInteraction(interaction)
    self.interaction = interaction
  }

  func remove() {
    if let interaction { view?.removeInteraction(interaction) }
    interaction = nil
  }

  func dropInteraction(_ interaction: UIDropInteraction, canHandle session: UIDropSession) -> Bool {
    session.hasItemsConforming(toTypeIdentifiers: [UTType.audio.identifier])
  }

  func dropInteraction(_ interaction: UIDropInteraction, sessionDidUpdate session: UIDropSession) -> UIDropProposal {
    UIDropProposal(operation: .copy)
  }

  func dropInteraction(_ interaction: UIDropInteraction, sessionDidEnter session: UIDropSession) {
    over(true)
  }

  func dropInteraction(_ interaction: UIDropInteraction, sessionDidExit session: UIDropSession) {
    over(false)
  }

  func dropInteraction(_ interaction: UIDropInteraction, sessionDidEnd session: UIDropSession) {
    over(false)
  }

  func dropInteraction(_ interaction: UIDropInteraction, performDrop session: UIDropSession) {
    over(false)
    let providers = session.items.map(\.itemProvider)
    // By position, so the files come out in the order they were dragged however long each takes to copy.
    var files = [[String: String]?](repeating: nil, count: providers.count)
    var failed: [String] = []
    let group = DispatchGroup()
    for (index, provider) in providers.enumerated() {
      let name = provider.suggestedName ?? "A file"
      guard let type = provider.registeredTypeIdentifiers.first(where: { UTType($0)?.conforms(to: .audio) == true }) else {
        failed.append(name)
        continue
      }
      group.enter()
      provider.loadFileRepresentation(forTypeIdentifier: type) { url, _ in
        // `url` is gone once this returns, so the copy is made here.
        let copy = url.flatMap(DropTarget.copy)
        DispatchQueue.main.async {
          if let copy {
            files[index] = ["path": copy.path, "name": copy.lastPathComponent]
          } else {
            failed.append(name)
          }
          group.leave()
        }
      }
    }
    group.notify(queue: .main) { [dropped] in
      dropped(files.compactMap { $0 }, failed)
    }
  }

  private static func copy(_ url: URL) -> URL? {
    let folder = FileManager.default.temporaryDirectory.appendingPathComponent("drops/\(UUID().uuidString)", isDirectory: true)
    let to = folder.appendingPathComponent(url.lastPathComponent)
    do {
      try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
      try FileManager.default.copyItem(at: url, to: to)
      return to
    } catch {
      return nil
    }
  }
}
