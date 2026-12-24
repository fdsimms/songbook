const path = require('path');
const { withXcodeProject } = require('@expo/config-plugins');
const { APP_GROUP_ID } = require('./withAppGroup');
const { addAppExtensionTarget } = require('./lib/nativeTarget');

// Adds the widget extension that holds the Recent songs widget and the "Record an idea" control
// (Control Center, the Lock Screen, the Action button) to the generated Xcode project at prebuild.
// See targets/widget/.
const TARGET_NAME = 'TinpanWidget';
// Controls are iOS 18 and later. A widget extension may need a newer iOS than its app: on an older
// phone the app runs and the control just isn't offered.
const DEPLOYMENT_TARGET = '18.0';
const TARGET_DIR = path.join(__dirname, '..', 'targets', 'widget');
const MODULE_DIR = path.join(__dirname, '..', 'modules', 'song-files', 'ios');
const FONT_DIR = path.join(__dirname, '..', 'assets', 'fonts');
// Tinpan's default font, which the widget is set in: an extension can't use the fonts built into its app.
// RecentSongs.swift names the faces.
const FONT_FILES = ['FamiljenGrotesk_400Regular.ttf', 'FamiljenGrotesk_700Bold.ttf'];
const SWIFT_FILES = [
  { dir: TARGET_DIR, name: 'TinpanControls.swift' },
  { dir: TARGET_DIR, name: 'RecentSongs.swift' },
  // Also compiled into the app by modules/song-files' podspec: an intent that opens the app has to be
  // in the app target, and the control here names the type, so it has to compile here as well.
  { dir: MODULE_DIR, name: 'RecordIdeaIntent.swift' },
];

// Every $(BUILD_SETTING) needs its key present (see withShareExtension.js). Leaving CFBundleIdentifier
// out made dundundun's widget build with a "(null)" bundle id that failed packaging.
function widgetInfoPlist() {
  return `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
	<key>CFBundleDevelopmentRegion</key>
	<string>$(DEVELOPMENT_LANGUAGE)</string>
	<key>CFBundleDisplayName</key>
	<string>Tinpan</string>
	<key>CFBundleExecutable</key>
	<string>$(EXECUTABLE_NAME)</string>
	<key>CFBundleIdentifier</key>
	<string>$(PRODUCT_BUNDLE_IDENTIFIER)</string>
	<key>CFBundleInfoDictionaryVersion</key>
	<string>6.0</string>
	<key>CFBundleName</key>
	<string>$(PRODUCT_NAME)</string>
	<key>CFBundlePackageType</key>
	<string>$(PRODUCT_BUNDLE_PACKAGE_TYPE)</string>
	<key>CFBundleShortVersionString</key>
	<string>$(MARKETING_VERSION)</string>
	<key>CFBundleVersion</key>
	<string>$(CURRENT_PROJECT_VERSION)</string>
	<key>NSExtension</key>
	<dict>
		<key>NSExtensionPointIdentifier</key>
		<string>com.apple.widgetkit-extension</string>
	</dict>
	<key>UIAppFonts</key>
	<array>
${FONT_FILES.map((name) => `		<string>${name}</string>`).join('\n')}
	</array>
</dict>
</plist>
`;
}

// The App Group is where the intent leaves its request for the app, and where the app leaves the
// recent songs for the widget.
function widgetEntitlements() {
  return `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
	<key>com.apple.security.application-groups</key>
	<array>
		<string>${APP_GROUP_ID}</string>
	</array>
</dict>
</plist>
`;
}

const withWidgetExtension = (config) =>
  withXcodeProject(config, (mod) => {
    addAppExtensionTarget({
      project: mod.modResults,
      platformProjectRoot: mod.modRequest.platformProjectRoot,
      targetName: TARGET_NAME,
      bundleIdentifier: `${config.ios?.bundleIdentifier}.${TARGET_NAME}`,
      deploymentTarget: DEPLOYMENT_TARGET,
      sourceFiles: SWIFT_FILES,
      resourceFolders: FONT_FILES.map((name) => ({ dir: FONT_DIR, name })),
      infoPlist: widgetInfoPlist(),
      entitlements: widgetEntitlements(),
      frameworks: ['WidgetKit.framework', 'SwiftUI.framework', 'AppIntents.framework'],
      extraBuildSettings: { PRODUCT_MODULE_NAME: TARGET_NAME },
    });
    return mod;
  });

module.exports = withWidgetExtension;
