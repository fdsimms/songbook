/**
 * How tall and wide the mixer's parts are at a text size (src/ui/song/Mixer.tsx). Every strip is laid out
 * from the same heights, so their faders and 0 dB marks line up, which means a part can't just grow with
 * its own text: it's as tall as it is at the default size, or as its lines need when they're drawn larger.
 */

/** The fader's height on a phone, and the tallest a roomy window grows it. */
export const FADER_H = 200;
const FADER_MAX = 340;
/** What the rest of the mixer and the screen above it take at the default text size, so the faders can use the height left. */
const CHROME_H = 600;
/** The widest a strip grows when the row has room, so a two-track song isn't two slabs. */
const STRIP_MAX = 150;
/** What of a strip doesn't grow with the text: the gap around it, its padding, its fader and the gap beside that. */
const STRIP_FIXED = 66;
/** The knobs' column at the default text size: room for "100% left" under one. */
const KNOBS_W = 56;
/** The gap between two effect chips. */
export const CHIP_GAP = 4;

export interface MixerParts {
  name: number;
  chip: number;
  /** All of a strip's effect chips. */
  effects: number;
  buttons: number;
  /** The fader, and the knobs or a return's list of what's sent to it beside it. */
  fader: number;
}

const atLeast = (usual: number, needed: number) => Math.max(usual, Math.ceil(needed));

/** `scale`: how much larger than its own size text draws (`useTextScale`). `chips`: how many effects a strip shows. */
export function mixerParts(scale: number, roomy: boolean, windowHeight: number, chips: number): MixerParts {
  // The name's two lines of 15 and the line under it of 12.
  const name = atLeast(50, 42 * scale);
  const chip = atLeast(23, 13 * scale + 6);
  const buttons = atLeast(28, 14 * 1.3 * scale + 4);
  const effects = chips * chip + (chips - 1) * CHIP_GAP;
  const grown = name - 50 + (buttons - 28) + chips * (chip - 23);
  // Three knobs of 34 with a name and an amount under each, 8 apart; or two lines of heading, four tracks of two lines each and "and 2 more".
  const beside = Math.max(3 * (36 + 24 * scale) + 16, 11 * 12 * scale + 10);
  const least = atLeast(FADER_H, beside);
  const fader = roomy ? Math.max(least, Math.min(FADER_MAX, Math.round(windowHeight - CHROME_H - grown))) : least;
  return { name, chip, effects, buttons, fader };
}

/** A strip's width: enough for its text, and more in a roomy window with room to spare (`rowWidth`, 0 before it's measured). */
export function stripWidth(scale: number, roomy: boolean, rowWidth: number, strips: number): number {
  const least = STRIP_FIXED + Math.round(KNOBS_W * Math.max(1, scale));
  if (!roomy || rowWidth <= 0 || strips <= 0) return least;
  return Math.max(least, Math.min(STRIP_MAX, Math.floor(rowWidth / strips)));
}

/** Compare, Hear raw, Mix versions and Check the mix are set two by two in a mixer narrower than this at the default text size, so their names are whole. */
const ONE_ROW_FROM = 640;

/** `width`: the mixer's own, not the window's, since the lyrics and the inspector can be beside it. */
export function mixerButtonsInPairs(width: number, scale: number): boolean {
  return width < ONE_ROW_FROM * scale;
}
