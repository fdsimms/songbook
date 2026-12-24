/**
 * How tall and wide the mixer's parts are at a text size (src/ui/song/Mixer.tsx). Every strip is laid out
 * from the same heights, so their faders and 0 dB marks line up, which means a part can't just grow with
 * its own text: it's as tall as it is at the default size, or as its lines need when they're drawn larger.
 */

/** The fader's height on a phone, and the tallest the drawer of a roomy window grows it. */
export const FADER_H = 200;
const FADER_MAX = 340;
/** A strip's own padding, the gaps between its parts, and the line under its fader. */
const STRIP_SPACE_H = 20 + 4 * 8;
/** The most effect chips a strip shows, and as many as it does on a phone. */
const CHIPS_MOST = 4;
const CHIPS_PHONE = 3;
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
  /** How many effects a strip lists before the last says how many more. */
  chips: number;
  /** All of a strip's effect chips. */
  effects: number;
  /** How many lines about the song reverb or song echo fit where a track's effects go. */
  lines: number;
  buttons: number;
  /** The fader, and the knobs or a return's list of what's sent to it beside it. */
  fader: number;
}

const atLeast = (usual: number, needed: number) => Math.max(usual, Math.ceil(needed));

/**
 * `scale`: how much larger than its own size text draws (`useTextScale`). `room`: how tall the strips may be in the
 * drawer, or null on a phone, where the page scrolls: the effects a strip lists fill it first, then its fader. Never
 * less than the fader and knobs need, so a drawer dragged short scrolls.
 */
export function mixerParts(scale: number, room: number | null): MixerParts {
  // The name's two lines of 15 and the line under it of 12.
  const name = atLeast(50, 42 * scale);
  const chip = atLeast(23, 13 * scale + 6);
  const buttons = atLeast(28, 14 * 1.3 * scale + 4);
  // Three knobs of 34 with a name and an amount under each, 8 apart; or two lines of heading, four tracks of two lines each and "and 2 more".
  const beside = Math.max(3 * (36 + 24 * scale) + 16, 11 * 12 * scale + 10);
  const least = atLeast(FADER_H, beside);
  const listed = (n: number) => n * chip + (n - 1) * CHIP_GAP;
  const left = room === null ? 0 : room - STRIP_SPACE_H - Math.ceil(13 * scale) - name - buttons;
  let chips = room === null ? CHIPS_PHONE : CHIPS_MOST;
  while (room !== null && chips > 1 && listed(chips) + least > left) chips -= 1;
  const effects = listed(chips);
  const fader = room === null ? least : Math.max(least, Math.min(FADER_MAX, Math.floor(left - effects)));
  const lines = Math.max(1, Math.floor((effects + CHIP_GAP) / (13 * scale + CHIP_GAP)));
  return { name, chip, chips, effects, lines, buttons, fader };
}

/** A strip's width: enough for its text, and more in a roomy window with room to spare (`rowWidth`, 0 before it's measured). */
export function stripWidth(scale: number, roomy: boolean, rowWidth: number, strips: number): number {
  const least = STRIP_FIXED + Math.round(KNOBS_W * Math.max(1, scale));
  if (!roomy || rowWidth <= 0 || strips <= 0) return least;
  return Math.max(least, Math.min(STRIP_MAX, Math.floor(rowWidth / strips)));
}

/** Compare, Hear raw, Mix versions and Check the mix are set two by two on a phone narrower than this at the default text size, so their names are whole. */
const ONE_ROW_FROM = 640;

export function mixerButtonsInPairs(width: number, scale: number): boolean {
  return width < ONE_ROW_FROM * scale;
}
