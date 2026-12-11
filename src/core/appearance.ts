/**
 * How the app looks on this device (Settings, Appearance): light or dark, the font, the lyrics' font
 * and the text size. Kept with the other per-device settings (`Settings`), so the Mac and the iPhone
 * can each have their own. Pure, so it's tested; src/ui/AppFont.tsx and src/ui/theme.ts read it.
 *
 * Every font but the system one is bundled with the app (assets/fonts, listed in app.json), so nothing
 * is downloaded: everything stays on the device.
 */

export type ThemeChoice = 'automatic' | 'light' | 'dark';

export const THEME_CHOICES: { value: ThemeChoice; label: string }[] = [
  { value: 'automatic', label: 'Automatic' },
  { value: 'light', label: 'Light' },
  { value: 'dark', label: 'Dark' },
];

/** `system` is the phone's own font; every other id is a family bundled with the app. */
export type FontId = 'familjen' | 'system' | 'inter' | 'nunito' | 'manrope' | 'space' | 'serif' | 'lora' | 'caveat' | 'courier';

/** The weights the app draws. Medium is drawn as regular. */
export type FontWeightKey = 400 | 600 | 700;

export interface FontOption {
  id: FontId;
  label: string;
  /** What the face is like, in a line. */
  hint: string;
  /** The family's name in its file names and PostScript names (`Inter` for `Inter-SemiBold`); unset for the system font. */
  family?: string;
  /** The weights bundled. A family without one draws its nearest. */
  weights: FontWeightKey[];
  /** Offered for lyrics only: too loose for buttons and lists. */
  lyricsOnly?: true;
}

const THREE: FontWeightKey[] = [400, 600, 700];

export const FONTS: FontOption[] = [
  { id: 'familjen', label: 'Familjen Grotesk', hint: 'The default. Narrow, so long song titles fit.', family: 'FamiljenGrotesk', weights: THREE },
  { id: 'system', label: 'System', hint: "The phone's own font.", weights: THREE },
  { id: 'inter', label: 'Inter', hint: 'Neutral and sharp. Easy to read at small sizes.', family: 'Inter', weights: THREE },
  { id: 'nunito', label: 'Nunito', hint: 'Rounded, with wide letters.', family: 'Nunito', weights: THREE },
  { id: 'manrope', label: 'Manrope', hint: 'Geometric and even, with round shapes.', family: 'Manrope', weights: THREE },
  { id: 'space', label: 'Space Grotesk', hint: 'Precise and technical. Distinctive numerals for times and counts.', family: 'SpaceGrotesk', weights: THREE },
  { id: 'serif', label: 'Source Serif 4', hint: 'A book serif with clear accents.', family: 'SourceSerif4', weights: THREE },
  { id: 'lora', label: 'Lora', hint: 'A serif with calligraphic curves.', family: 'Lora', weights: THREE },
  { id: 'caveat', label: 'Caveat', hint: 'A quick, casual pen.', family: 'Caveat', weights: THREE, lyricsOnly: true },
  { id: 'courier', label: 'Courier Prime', hint: 'Like a typewriter. Every letter is the same width.', family: 'CourierPrime', weights: [400, 700], lyricsOnly: true },
];

/** The fonts the whole app can be set in; the lyrics can also be in the lyrics-only ones. */
export const APP_FONTS: FontOption[] = FONTS.filter((f) => !f.lyricsOnly);

export const DEFAULT_FONT: FontId = 'familjen';

export function isFontId(v: unknown): v is FontId {
  return FONTS.some((f) => f.id === v);
}

export function isAppFontId(v: unknown): v is FontId {
  return APP_FONTS.some((f) => f.id === v);
}

export function fontOption(id: FontId): FontOption {
  return FONTS.find((f) => f.id === id) ?? FONTS[0];
}

/** Text size steps, on top of the text size in iOS Settings. */
export type TextSize = 'default' | 'large' | 'larger' | 'largest';

export const TEXT_SIZES: { value: TextSize; label: string; scale: number }[] = [
  { value: 'default', label: 'Default', scale: 1 },
  { value: 'large', label: 'Large', scale: 1.15 },
  { value: 'larger', label: 'Larger', scale: 1.3 },
  { value: 'largest', label: 'Largest', scale: 1.5 },
];

export function textScale(size: TextSize): number {
  return TEXT_SIZES.find((s) => s.value === size)?.scale ?? 1;
}

export interface AppearanceSettings {
  theme: ThemeChoice;
  /** The app's font, when `randomFont` is off. */
  font: FontId;
  /** Open in one of `fontPool` each time, instead of `font`. */
  randomFont: boolean;
  /** The fonts a random pick comes from. Never empty, and only app fonts. */
  fontPool: FontId[];
  /** The lyrics' own font, or `app` to use the app's. Covers the lyrics, the chord sheet and the performance view. */
  lyricsFont: FontId | 'app';
  textSize: TextSize;
}

export const DEFAULT_APPEARANCE: AppearanceSettings = {
  theme: 'automatic',
  font: DEFAULT_FONT,
  randomFont: false,
  fontPool: [DEFAULT_FONT],
  lyricsFont: 'app',
  textSize: 'default',
};

/** Reads the appearance fields of a settings file, falling to the default for anything missing or no longer offered. */
export function parseAppearance(raw: Record<string, unknown>): AppearanceSettings {
  const font = isAppFontId(raw.font) ? raw.font : DEFAULT_FONT;
  const pool = Array.isArray(raw.fontPool) ? APP_FONTS.map((f) => f.id).filter((id) => (raw.fontPool as unknown[]).includes(id)) : [];
  return {
    theme: raw.theme === 'light' || raw.theme === 'dark' ? raw.theme : 'automatic',
    font,
    randomFont: raw.randomFont === true,
    fontPool: pool.length > 0 ? pool : [font],
    lyricsFont: isFontId(raw.lyricsFont) ? raw.lyricsFont : 'app',
    textSize: TEXT_SIZES.some((s) => s.value === raw.textSize) ? (raw.textSize as TextSize) : 'default',
  };
}

/** The font the app opens in: `font`, or a pick from the pool when random is on. */
export function launchFont(s: Pick<AppearanceSettings, 'font' | 'randomFont' | 'fontPool'>, random: () => number = Math.random): FontId {
  if (!s.randomFont || s.fontPool.length === 0) return s.font;
  return s.fontPool[Math.min(s.fontPool.length - 1, Math.floor(random() * s.fontPool.length))];
}

/** Adds or removes a font from the pool, kept in the list's order; the last one can't be removed, so a random pick always has one. */
export function togglePoolFont(pool: FontId[], id: FontId): FontId[] {
  if (!pool.includes(id)) return APP_FONTS.map((f) => f.id).filter((f) => f === id || pool.includes(f));
  return pool.length > 1 ? pool.filter((f) => f !== id) : pool;
}

/** The lyrics' font, given the font the app is in now. */
export function lyricsFontOf(s: Pick<AppearanceSettings, 'lyricsFont'>, appFont: FontId): FontId {
  return s.lyricsFont === 'app' ? appFont : s.lyricsFont;
}

/**
 * Snaps a `fontWeight` onto one of the three weights the app draws: a face that isn't bundled would draw
 * in the phone's font in the middle of a screen. Medium rounds down to regular, like anything lighter.
 */
export function normalizeFontWeight(weight: string | number | undefined | null): FontWeightKey {
  if (weight == null || weight === 'normal') return 400;
  if (weight === 'bold') return 700;
  const n = typeof weight === 'number' ? weight : parseInt(weight, 10);
  if (Number.isNaN(n) || n < 600) return 400;
  if (n < 700) return 600;
  return 700;
}

const FACE_SUFFIX: Record<FontWeightKey, string> = { 400: 'Regular', 600: 'SemiBold', 700: 'Bold' };

/**
 * The name iOS knows a face by, its PostScript name (`Inter-SemiBold`), or undefined for the system font.
 * A family registered from static files has no heavier member to find, so the weight is picked here and the
 * style's `fontWeight` is dropped. A family without that weight uses its nearest, the heavier of two as near.
 */
export function resolveFontFace(id: FontId, weight: string | number | undefined | null): string | undefined {
  const option = fontOption(id);
  if (!option.family) return undefined;
  const want = normalizeFontWeight(weight);
  const have = option.weights.reduce((best, w) => {
    const dw = Math.abs(w - want);
    const db = Math.abs(best - want);
    return dw < db || (dw === db && w > best) ? w : best;
  });
  return `${option.family}-${FACE_SUFFIX[have]}`;
}

/** Each bundled face: its PostScript name and its file in assets/fonts (`Inter_600SemiBold.ttf`). */
export function fontFaces(): { name: string; file: string }[] {
  const file: Record<FontWeightKey, string> = { 400: '400Regular', 600: '600SemiBold', 700: '700Bold' };
  return FONTS.flatMap((f) => (f.family ? f.weights.map((w) => ({ name: `${f.family}-${FACE_SUFFIX[w]}`, file: `${f.family}_${file[w]}.ttf` })) : []));
}
