const path = require('path');

/**
 * Tinpan's default font, which the widget and the share sheet's card are set in: an extension can't use the fonts built
 * into its app, so each carries its own copy. The Swift names the faces, and tests/widgetSwift.test.ts and
 * tests/shareSwift.test.ts check those names against these files.
 */
const FONT_DIR = path.join(__dirname, '..', '..', 'assets', 'fonts');
const FONT_FILES = ['FamiljenGrotesk_400Regular.ttf', 'FamiljenGrotesk_700Bold.ttf'];

/** The files, as `addAppExtensionTarget`'s `resourceFolders` takes them. */
const extensionFonts = FONT_FILES.map((name) => ({ dir: FONT_DIR, name }));

/** The Info.plist entry that registers them when the extension starts. */
const fontsPlistEntry = `	<key>UIAppFonts</key>
	<array>
${FONT_FILES.map((name) => `		<string>${name}</string>`).join('\n')}
	</array>`;

module.exports = { extensionFonts, fontsPlistEntry };
