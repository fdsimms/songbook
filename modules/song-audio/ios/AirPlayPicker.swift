import AVKit
import ExpoModulesCore
import UIKit

/// Apple's own speaker list (AVRoutePickerView), drawn invisibly so a button of the app's can sit under it:
/// a tap anywhere on it opens the list of AirPlay speakers and Bluetooth outputs. The icon, the label and
/// the look of the button are the app's (src/ui/song/AirPlayButton.tsx); this only supplies the tap.
/// Unconfirmed without a device: that a clear tint leaves the picker's own icon invisible on every iOS
/// version, and that a tap on its inner button opens the list from inside a React Native view.
class AirPlayPickerView: ExpoView {
  private let picker = AVRoutePickerView()

  required init(appContext: AppContext? = nil) {
    super.init(appContext: appContext)
    clipsToBounds = true
    backgroundColor = .clear
    picker.tintColor = .clear
    picker.activeTintColor = .clear
    picker.backgroundColor = .clear
    picker.prioritizesVideoDevicesOnly = false
    addSubview(picker)
  }

  override func layoutSubviews() {
    super.layoutSubviews()
    picker.frame = bounds
  }
}
