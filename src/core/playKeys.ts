import { isBlackKey } from './noteEntry';
import { HIGHEST_PITCH, LOWEST_PITCH } from './noteTrack';

/**
 * The keyboard a Keys track is played on (src/ui/song/PlayKeys.tsx): which keys fit the width it's
 * given, where each one is, which key a finger is on, and which notes start and stop as fingers go down,
 * slide and lift. The screen only measures itself and passes touches here, so a wide window (a phone
 * turned sideways, an iPad, the Mac) gets as many keys as fit and every rule is tested.
 */

/** The narrowest a white key is drawn, in points: about a fingertip. A wider window gets more keys, never narrower ones. */
export const MIN_WHITE_KEY = 34;
/** The fewest white keys shown, an octave and a key, however narrow the window. */
export const FEWEST_WHITE_KEYS = 8;
/** How far down a black key reaches, as a share of the keyboard's height. */
export const BLACK_DEPTH = 0.6;
/** A black key's width as a share of a white key's. */
export const BLACK_WIDTH = 0.6;
/** The note a keyboard starts on before it's been moved: C3, so middle C is near the middle of two octaves. */
export const DEFAULT_LOW = 48;
/** The loudness of a note played from the computer's letters at their middle step. */
export const SCREEN_VELOCITY = 96;
/** How long a note tapped in an editor (the note editor, the tab editor) is held on the live synth, in milliseconds. */
export const TAPPED_NOTE_MS = 450;
/** The softest and loudest a touch plays a key: at the top of the key, and at its bottom edge. */
export const SOFTEST_TOUCH = 40;
export const LOUDEST_TOUCH = 127;

/**
 * How loud a touch plays a key, from where it lands along it: softer near the top, louder near the bottom
 * edge, as GarageBand's keys do (the screen can't tell how hard a key is struck). `y` is from the keyboard's
 * top, `height` the keyboard's; a black key reaches only `BLACK_DEPTH` of the way down.
 */
export function touchVelocity(y: number, height: number, black: boolean): number {
  const reach = Math.max(1, height * (black ? BLACK_DEPTH : 1));
  const along = Math.min(1, Math.max(0, y / reach));
  return Math.round(SOFTEST_TOUCH + along * (LOUDEST_TOUCH - SOFTEST_TOUCH));
}

export interface PlayKey {
  pitch: number;
  black: boolean;
  /** Left edge and width, in points from the keyboard's left. */
  x: number;
  w: number;
  /** Its name with its octave ("C3") on a white key; null on a black one, which has no room for it. */
  label: string | null;
}

export interface KeyboardLayout {
  /** The lowest and highest keys shown, both white. */
  low: number;
  high: number;
  whiteW: number;
  /** White keys first, then black, so black keys are drawn over the white. */
  keys: PlayKey[];
}

/** A white key's name and octave, by the convention where middle C (60) is C4. The keys keep their plain letters whatever the song's key. */
export function whiteKeyName(pitch: number): string {
  return `${'CCDDEFFGGAAB'[pitch % 12]}${Math.floor(pitch / 12) - 1}`;
}

/** Every white key from MIDI note 0 (a C) to 127 (a G). */
const ALL_WHITE_KEYS = 75;

/** How many white keys fit `width` points: at least `FEWEST_WHITE_KEYS`, and never more than MIDI has. */
export function whiteKeysFor(width: number): number {
  return Math.min(ALL_WHITE_KEYS, Math.max(FEWEST_WHITE_KEYS, Math.floor(width / MIN_WHITE_KEY)));
}

/** The white key `n` white keys above C `low` (a C), counting `low` as 0. */
function whiteAbove(low: number, n: number): number {
  const steps = [0, 2, 4, 5, 7, 9, 11];
  return low + 12 * Math.floor(n / 7) + steps[n % 7];
}

/** The lowest C a keyboard of `whites` white keys can start on and still end at or below the top MIDI note. */
function highestLow(whites: number): number {
  let low = Math.floor(HIGHEST_PITCH / 12) * 12;
  while (low > LOWEST_PITCH && whiteAbove(low, whites - 1) > HIGHEST_PITCH) low -= 12;
  return low;
}

/** `low` moved to a C, and down if the keys would run past the top MIDI note, and never below the lowest. */
export function clampLow(low: number, whites: number): number {
  const c = Math.round(low / 12) * 12;
  return Math.max(LOWEST_PITCH, Math.min(highestLow(whites), c));
}

/** The keys for a keyboard `width` points wide that starts on C `low`. */
export function keyboardLayout(width: number, low: number): KeyboardLayout {
  const whites = whiteKeysFor(width);
  const start = clampLow(low, whites);
  const whiteW = width / whites;
  const keys: PlayKey[] = [];
  for (let n = 0; n < whites; n++) {
    const pitch = whiteAbove(start, n);
    keys.push({ pitch, black: false, x: n * whiteW, w: whiteW, label: whiteKeyName(pitch) });
  }
  const blackW = whiteW * BLACK_WIDTH;
  for (let n = 0; n < whites - 1; n++) {
    const pitch = whiteAbove(start, n) + 1;
    if (!isBlackKey(pitch) || pitch > HIGHEST_PITCH) continue;
    keys.push({ pitch, black: true, x: (n + 1) * whiteW - blackW / 2, w: blackW, label: null });
  }
  return { low: start, high: whiteAbove(start, whites - 1), whiteW, keys };
}

/** The C to start on after moving a keyboard of `whites` white keys an octave down (-1) or up (1). */
export function shiftOctave(low: number, by: -1 | 1, whites: number): number {
  return clampLow(low + 12 * by, whites);
}

/** Whether a keyboard can move an octave that way. */
export function canShift(low: number, by: -1 | 1, whites: number): boolean {
  return shiftOctave(low, by, whites) !== clampLow(low, whites);
}

/** The key under a point `x`, `y` on a keyboard `height` points tall, or null off its ends. Black keys are on top. */
export function keyAt(layout: KeyboardLayout, x: number, y: number, height: number): number | null {
  if (y < height * BLACK_DEPTH) {
    for (const k of layout.keys) if (k.black && x >= k.x && x < k.x + k.w) return k.pitch;
  }
  if (x < 0) return null;
  const n = Math.floor(x / layout.whiteW);
  const white = layout.keys.filter((k) => !k.black);
  return n < white.length ? white[n].pitch : null;
}

/** Fingers on the keyboard: each touch's id and the key it's on. */
export type Fingers = ReadonlyMap<string, number>;

/** What a change of fingers starts and stops. */
export interface FingerChange {
  fingers: Map<string, number>;
  on: number[];
  off: number[];
}

/**
 * Fingers after `touches` (each touch now down, by id, and the key it's on, or null off the keys):
 * a finger that lands starts its key, one that lifts stops it, and one that slides onto another key stops
 * the old one and starts the new, so a run up the keys plays every note. A key two fingers are on starts
 * once and stops only when the last of them lifts.
 */
export function moveFingers(before: Fingers, touches: readonly { id: string; pitch: number | null }[]): FingerChange {
  const fingers = new Map<string, number>();
  for (const t of touches) if (t.pitch !== null) fingers.set(t.id, t.pitch);
  const held = (m: Fingers) => new Set(m.values());
  const was = held(before);
  const now = held(fingers);
  return {
    fingers,
    on: [...now].filter((p) => !was.has(p)).sort((a, b) => a - b),
    off: [...was].filter((p) => !now.has(p)).sort((a, b) => a - b),
  };
}

/** The line over the keys, beside Keep: what it says, and whether it's about a recording, something that happened, or only a hint. */
export interface KeysLine {
  text: string;
  tone: 'recording' | 'said' | 'hint';
}

/**
 * The one line over the keys. There's always one, so the keys never move under the fingers: the first of these
 * there is to say. `told` is what the last recording or Keep did, `keepable` how many notes Keep would add now (more than none hides `told`),
 * `midi` names the MIDI keyboards playing (`midiLine`), and `letters` is whether a computer's letters play the keys.
 */
export function keysLine({ recording, told, keepable, midi, letters }: { recording: boolean; told: string | null; keepable: number; midi: string | null; letters: boolean }): KeysLine {
  if (recording) return { text: 'Recording. Stop adds what you played to the track.', tone: 'recording' };
  // The owner's choice (December 2026): no line saying what Keep would add ("Keep adds the 64 notes you
  // just played."). The Keep button being on says it. New playing still puts away what was last said.
  if (told && keepable === 0) return { text: told, tone: 'said' };
  if (midi) return { text: midi, tone: 'hint' };
  if (letters) return { text: "Your keyboard's letters play the keys. Z and X change the octave.", tone: 'hint' };
  return { text: 'Touch nearer the bottom of a key to play it louder.', tone: 'hint' };
}
