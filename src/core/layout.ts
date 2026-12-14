/**
 * How the song screen is laid out for the window it's in. A window at least this wide (the Mac, an
 * iPad, a Pro Max turned sideways) shows lyrics beside the recordings.
 */
export const WIDE_FROM = 860;

/**
 * A window shorter than this and wider than tall is a phone turned sideways: the stacked band takes
 * a quarter of the height, so it shrinks to one row. An iPad's landscape height is 744 or more.
 */
export const LANDSCAPE_BELOW = 500;

export type SongLayout = {
  /** Lyrics on the left, Takes or Layers on the right, instead of three tabs. */
  split: boolean;
  /** The title and tabs share one row of the band. */
  slimBand: boolean;
};

export function songLayout(width: number, height: number): SongLayout {
  const slimBand = width > height && height < LANDSCAPE_BELOW;
  return { split: slimBand || width >= WIDE_FROM, slimBand };
}
