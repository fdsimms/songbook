/**
 * How tall and wide the mixer's parts are at a text size (src/ui/song/Mixer.tsx). Every strip is laid out
 * from the same heights, so their faders and 0 dB marks line up, which means a part can't just grow with
 * its own text: it's as tall as it is at the default size, or as its lines need when they're drawn larger.
 */

/** The fader's height on a phone, and the tallest a roomy window grows it. */
export const FADER_H = 170;
const FADER_MAX = 420;
/** What the rest of the mixer and the screen above it take at the default text size, so the faders can use the height left. */
const CHROME_H = 600;
/** The widest a strip grows when the row has room, so a two-track song isn't two slabs. */
const STRIP_MAX = 150;
const STRIP_MIN = 82;
const STRIP_MIN_ROOMY = 96;
/** The gap between two effect chips. */
export const CHIP_GAP = 4;

export interface MixerParts {
  name: number;
  chip: number;
  /** All of a strip's effect chips. */
  effects: number;
  /** The sends and pan, or a return's list of what's sent to it. */
  middle: number;
  buttons: number;
  fader: number;
}

const atLeast = (usual: number, needed: number) => Math.max(usual, Math.ceil(needed));

/** `scale`: how much larger than its own size text draws (`useTextScale`). `chips`: how many effects a strip shows. */
export function mixerParts(scale: number, roomy: boolean, windowHeight: number, chips: number): MixerParts {
  // The name's two lines of 15 and the line under it of 12.
  const name = atLeast(50, 42 * scale);
  const chip = atLeast(23, 13 * scale + 6);
  // Two sends (a line of 12 over a bar of 10), the pan's 14 and its readout, 6 apart; or a heading, four tracks and "and 2 more", 2 apart.
  const middle = atLeast(92, Math.max(3 * 12 * scale + 56, 6 * 12 * scale + 10));
  const buttons = atLeast(28, 14 * 1.3 * scale + 4);
  const effects = chips * chip + (chips - 1) * CHIP_GAP;
  const grown = name - 50 + (middle - 92) + (buttons - 28) + chips * (chip - 23);
  const fader = roomy ? Math.max(FADER_H, Math.min(FADER_MAX, Math.round(windowHeight - CHROME_H - grown))) : FADER_H;
  return { name, chip, effects, middle, buttons, fader };
}

/** A strip's width: enough for its text, and more in a roomy window with room to spare (`rowWidth`, 0 before it's measured). */
export function stripWidth(scale: number, roomy: boolean, rowWidth: number, strips: number): number {
  const least = Math.max(roomy ? STRIP_MIN_ROOMY : STRIP_MIN, Math.round(STRIP_MIN * scale));
  if (!roomy || rowWidth <= 0 || strips <= 0) return least;
  return Math.max(least, Math.min(STRIP_MAX, Math.floor(rowWidth / strips)));
}

/** Compare, Hear raw, Mix versions and Check the mix are set two by two in a mixer narrower than this at the default text size, so their names are whole. */
const ONE_ROW_FROM = 640;

/** `width`: the mixer's own, not the window's, since the lyrics and the inspector can be beside it. */
export function mixerButtonsInPairs(width: number, scale: number): boolean {
  return width < ONE_ROW_FROM * scale;
}
