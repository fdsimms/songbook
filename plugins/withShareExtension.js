const path = require('path');
const { withXcodeProject } = require('@expo/config-plugins');
const { APP_GROUP_ID } = require('./withAppGroup');
const { extensionFonts, fontsPlistEntry } = require('./lib/extensionFont');
const { addAppExtensionTarget } = require('./lib/nativeTarget');

// Adds "Tinpan" to other apps' share sheets, into the generated Xcode project at prebuild. Sharing
// a recording from Voice Memos or Files copies it into the App Group's Inbox folder; the app offers it
// on the song list, to start a song with or add to one. See targets/share/.
const TARGET_NAME = 'TinpanShare';
// The app's own floor (Expo SDK 58's): an extension missing from the share sheet on a phone the app
// runs on would fail with no sign at all.
const DEPLOYMENT_TARGET = '16.4';
const SOURCE_DIR = path.join(__dirname, '..', 'targets', 'share');
const SWIFT_FILES = ['ShareViewController.swift'].map((name) => ({ dir: SOURCE_DIR, name }));

// Every $(BUILD_SETTING) here needs its key present: Xcode substitutes during Info.plist processing
// but never adds a key the file leaves out. NSExtensionPrincipalClass is module-qualified, so
// PRODUCT_MODULE_NAME is pinned below: a class that doesn't resolve isn't a build error, the row just
// does nothing when tapped.
//
// The activation rule shows the row when what's shared includes an audio file (Voice Memos shares an
// .m4a; Files shares whatever it holds), and not for anything else.
function shareInfoPlist() {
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
		<string>com.apple.share-services</string>
		<key>NSExtensionPrincipalClass</key>
		<string>$(PRODUCT_MODULE_NAME).ShareViewController</string>
		<key>NSExtensionAttributes</key>
		<dict>
			<key>NSExtensionActivationRule</key>
			<string>SUBQUERY (extensionItems, $extensionItem, SUBQUERY ($extensionItem.attachments, $attachment, ANY $attachment.registeredTypeIdentifiers UTI-CONFORMS-TO "public.audio").@count &gt;= 1).@count &gt;= 1</string>
		</dict>
	</dict>
${fontsPlistEntry}
</dict>
</plist>
`;
}

// The App Group is the one thing this process shares with the app: its Inbox folder.
function shareEntitlements() {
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

const withShareExtension = (config) =>
  withXcodeProject(config, (mod) => {
    addAppExtensionTarget({
      project: mod.modResults,
      platformProjectRoot: mod.modRequest.platformProjectRoot,
      targetName: TARGET_NAME,
      bundleIdentifier: `${config.ios?.bundleIdentifier}.${TARGET_NAME}`,
      deploymentTarget: DEPLOYMENT_TARGET,
      sourceFiles: SWIFT_FILES,
      resourceFolders: extensionFonts,
      infoPlist: shareInfoPlist(),
      entitlements: shareEntitlements(),
      frameworks: ['UIKit.framework', 'Foundation.framework', 'UniformTypeIdentifiers.framework'],
      extraBuildSettings: { PRODUCT_MODULE_NAME: TARGET_NAME },
    });
    return mod;
  });

module.exports = withShareExtension;
