/**
 * How the song screen is laid out for the window it's in. A roomy window at least this wide (the Mac,
 * an iPad) shows lyrics beside the recordings.
 */
export const WIDE_FROM = 860;

/**
 * A window shorter than this and wider than tall is a phone turned sideways: the stacked band takes
 * a quarter of the height, so it shrinks to one row and the three tabs stay, each with the whole width. An iPad's landscape height is 744 or more.
 */
export const LANDSCAPE_BELOW = 500;

export type SongLayout = {
  /** Lyrics on the left, Takes or Layers on the right, instead of three tabs. Never on a phone, which gives the recordings the whole width. */
  split: boolean;
  /** The title and tabs share one row of the band. */
  slimBand: boolean;
};

export function songLayout(width: number, height: number): SongLayout {
  const slimBand = width > height && height < LANDSCAPE_BELOW;
  return { split: !slimBand && width >= WIDE_FROM, slimBand };
}

/** How much larger text and the controls around it draw in a roomy window (an iPad, a Mac window). */
export const WIDE_SCALE = 1.2;

/**
 * Whether the window has room for the roomy layout: wide enough for lyrics beside the recordings, and
 * tall enough that it isn't a phone turned sideways, where the same width is only 390 or so tall.
 */
export function isRoomy(width: number, height: number): boolean {
  return width >= WIDE_FROM && height >= LANDSCAPE_BELOW;
}

/** The multiplier on text and on buttons and tiles for this window: 1 on a phone, `WIDE_SCALE` in a roomy window. */
export function wideScale(width: number, height: number): number {
  return isRoomy(width, height) ? WIDE_SCALE : 1;
}

/**
 * The widest a screen's content grows, for a screen that reads at `base` on a phone. The text is larger
 * in a roomy window, so the column grows with it and a line holds as many words as it did.
 */
export function contentMax(base: number, width: number, height: number): number {
  return Math.round(base * wideScale(width, height));
}

/** The widest a screen's content grows on a phone, by what the screen holds (`contentMax` widens each in a roomy window). */
export const COLUMN = {
  /** Lists of songs, albums and setlists. */
  list: 760,
  /** Settings, scraps and other screens of rows and forms. */
  form: 720,
  /** Ear training's drill. */
  drill: 560,
} as const;
