import ExpoModulesCore
import UIKit

/// Pointer hover on iPad with a trackpad or mouse, and on the Mac (the app runs there as an iPad app).
/// React Native's iOS views send no hover events (its `onHoverIn` only works on the web), so JS asks
/// for a view by its React tag (`watch`) and hears when the pointer enters or leaves it (`onHover`).
/// What a hover looks like is decided in JS (src/ui/useHover.ts, the theme's `hover` colors).
///
/// Open risk, not compiled or run where this was written: `findView(withTag:ofType:)` returning the
/// plain `UIView` for a Pressable's host view, and a `UIHoverGestureRecognizer` coexisting with
/// React Native's touch handling and its `cursor: 'pointer'` hover effect.
public class HoverModule: Module {
  private var watchers: [Int: HoverWatcher] = [:]
  private var cursors: [Int: ResizeCursor] = [:]

  public func definition() -> ModuleDefinition {
    Name("Hover")

    Events("onHover")

    OnDestroy {
      DispatchQueue.main.async { self.removeAll() }
    }

    // UIKit calls only on the main queue: a sync Function runs on the JS thread.
    Function("watch") { (tag: Int) in
      DispatchQueue.main.async {
        guard self.watchers[tag] == nil,
              let view = self.appContext?.findView(withTag: tag, ofType: UIView.self) else { return }
        let watcher = HoverWatcher(tag: tag) { [weak self] tag, hovered in
          self?.sendEvent("onHover", ["tag": tag, "hovered": hovered])
        }
        let recognizer = UIHoverGestureRecognizer(target: watcher, action: #selector(HoverWatcher.changed(_:)))
        view.addGestureRecognizer(recognizer)
        watcher.view = view
        watcher.recognizer = recognizer
        self.watchers[tag] = watcher
      }
    }

    Function("unwatch") { (tag: Int) in
      DispatchQueue.main.async {
        self.watchers.removeValue(forKey: tag)?.remove()
      }
    }

    // The left and right arrows around a beam: the pointer iPadOS and the Mac show over a draggable edge.
    Function("resizeCursor") { (tag: Int) in
      DispatchQueue.main.async {
        guard self.cursors[tag] == nil,
              let view = self.appContext?.findView(withTag: tag, ofType: UIView.self) else { return }
        self.cursors[tag] = ResizeCursor(view: view)
      }
    }

    Function("removeResizeCursor") { (tag: Int) in
      DispatchQueue.main.async {
        self.cursors.removeValue(forKey: tag)?.remove()
      }
    }
  }

  private func removeAll() {
    watchers.values.forEach { $0.remove() }
    watchers.removeAll()
    cursors.values.forEach { $0.remove() }
    cursors.removeAll()
  }
}

/// One watched view: turns the recognizer's states into "entered" and "left", once each.
private final class HoverWatcher: NSObject {
  let tag: Int
  weak var view: UIView?
  var recognizer: UIHoverGestureRecognizer?
  private let report: (Int, Bool) -> Void
  private var hovered = false

  init(tag: Int, report: @escaping (Int, Bool) -> Void) {
    self.tag = tag
    self.report = report
  }

  @objc func changed(_ recognizer: UIHoverGestureRecognizer) {
    let now: Bool
    switch recognizer.state {
    case .began, .changed: now = true
    default: now = false
    }
    guard now != hovered else { return }
    hovered = now
    report(tag, now)
  }

  func remove() {
    if let recognizer { view?.removeGestureRecognizer(recognizer) }
    recognizer = nil
  }
}

/// A resize pointer over one view: a vertical beam with an arrow either side (UIPointerStyle's accessories).
/// Open risk, not compiled or run where this was written: the beam's `length` and `constrainedAxes` give the
/// look Apple's split views have, which is read from the docs, not seen.
private final class ResizeCursor: NSObject, UIPointerInteractionDelegate {
  weak var view: UIView?
  private var interaction: UIPointerInteraction?

  init(view: UIView) {
    super.init()
    self.view = view
    let interaction = UIPointerInteraction(delegate: self)
    view.addInteraction(interaction)
    self.interaction = interaction
  }

  func pointerInteraction(_ interaction: UIPointerInteraction, styleFor region: UIPointerRegion) -> UIPointerStyle? {
    let style = UIPointerStyle(shape: .verticalBeam(length: 20), constrainedAxes: .vertical)
    style.accessories = [.arrow(.left), .arrow(.right)]
    return style
  }

  func remove() {
    if let interaction { view?.removeInteraction(interaction) }
    interaction = nil
  }
}
