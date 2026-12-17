import { clampLow, keyboardLayout, MIN_WHITE_KEY, SCREEN_VELOCITY } from './playKeys';
import { HIGHEST_PITCH, LOWEST_PITCH } from './noteTrack';

/**
 * Playing a Keys track's keyboard (src/ui/song/PlayKeys.tsx) from something other than the screen: a
 * computer's letter keys, laid out like a piano (A to ' the white keys, W E T Y U O P the black ones, Z and
 * X an octave down and up, C and V softer and louder), and a MIDI keyboard, whose messages are read here.
 * The engine plays a MIDI keyboard's notes itself, so they sound without waiting for JavaScript
 * (modules/song-audio/ios/MidiInput.swift forwards the same messages `midiMessage` reads), and JavaScript
 * only lights the keys and records them.
 */

/** The letters that play notes, a semitone apart from the C they start on, keyed by the physical key. */
export const NOTE_LETTERS = ['a', 'w', 's', 'e', 'd', 'f', 't', 'g', 'y', 'h', 'u', 'j', 'k', 'o', 'l', 'p', ';', "'"] as const;
/** The keys that change what the letters play. */
export const OCTAVE_DOWN = 'z';
export const OCTAVE_UP = 'x';
export const SOFTER = 'c';
export const LOUDER = 'v';
/** Every key a computer keyboard plays the keys with, taken from shortcuts while a keyboard is open. */
export const PLAYING_KEYS: readonly string[] = [...NOTE_LETTERS, OCTAVE_DOWN, OCTAVE_UP, SOFTER, LOUDER];

/** The C the letters start on before Z or X moves them: middle C. */
export const DEFAULT_BASE = 60;
/** How hard a letter plays, from C's softest to V's loudest; it starts as hard as a touch on the screen. */
export const TYPED_VELOCITIES = [24, 40, 56, 72, SCREEN_VELOCITY, 112, 127] as const;
const DEFAULT_VELOCITY = TYPED_VELOCITIES.indexOf(SCREEN_VELOCITY);

/** The highest C the letters can start on with every letter still a MIDI note. */
const HIGHEST_BASE = Math.floor((HIGHEST_PITCH - (NOTE_LETTERS.length - 1)) / 12) * 12;
const LOWEST_BASE = Math.ceil(LOWEST_PITCH / 12) * 12;

/** What a key going down or up did. */
export interface Typed {
  /** A note to start, and how hard. */
  on?: { pitch: number; velocity: number };
  /** A note to stop. */
  off?: number;
  /** The octave or the loudness changed. */
  moved?: boolean;
}

/**
 * The letters as they're typed. A held letter lets go of the note it started, even after Z or X moved the
 * letters on, and a letter already down (the key repeating) plays nothing more.
 */
export class TypedKeys {
  /** The C under A. */
  base = DEFAULT_BASE;
  private loudness = DEFAULT_VELOCITY;
  private held = new Map<string, number>();

  get velocity(): number {
    return TYPED_VELOCITIES[this.loudness];
  }

  /** Whether C or V can go any further. */
  get softest(): boolean {
    return this.loudness === 0;
  }
  get loudest(): boolean {
    return this.loudness === TYPED_VELOCITIES.length - 1;
  }

  down(key: string): Typed {
    const k = key.toLowerCase();
    if (this.held.has(k)) return {};
    const step = (NOTE_LETTERS as readonly string[]).indexOf(k);
    if (step >= 0) {
      const pitch = this.base + step;
      this.held.set(k, pitch);
      return { on: { pitch, velocity: this.velocity } };
    }
    const was = { base: this.base, loudness: this.loudness };
    if (k === OCTAVE_DOWN) this.base = Math.max(LOWEST_BASE, this.base - 12);
    else if (k === OCTAVE_UP) this.base = Math.min(HIGHEST_BASE, this.base + 12);
    else if (k === SOFTER) this.loudness = Math.max(0, this.loudness - 1);
    else if (k === LOUDER) this.loudness = Math.min(TYPED_VELOCITIES.length - 1, this.loudness + 1);
    else return {};
    return was.base !== this.base || was.loudness !== this.loudness ? { moved: true } : {};
  }

  up(key: string): Typed {
    const k = key.toLowerCase();
    const pitch = this.held.get(k);
    if (pitch === undefined) return {};
    this.held.delete(k);
    return { off: pitch };
  }

  /** Lets every held letter go (the keyboard closing, or the app losing the keys), returning their notes. */
  release(): number[] {
    const notes = [...new Set(this.held.values())];
    this.held.clear();
    return notes;
  }

  /** Moves the letters an octave with the keyboard's Lower and Higher, so they stay on the same keys. */
  shift(by: -1 | 1): void {
    this.base = Math.max(LOWEST_BASE, Math.min(HIGHEST_BASE, this.base + 12 * by));
  }

  /** The notes the letters play now. */
  get range(): { low: number; high: number } {
    return { low: this.base, high: this.base + NOTE_LETTERS.length - 1 };
  }
}

/** The letter printed on each key the letters play from `base`, upper case as a keyboard prints it. */
export function letterLabels(base: number): Map<number, string> {
  return new Map(NOTE_LETTERS.map((l, i) => [base + i, l.toUpperCase()]));
}

/**
 * The C a keyboard of `whites` white keys starts on so the letters' notes are in view: `low` if they already
 * are, or else moved by octaves until they are (or as far as it can go, when they don't all fit).
 */
export function followLetters(low: number, whites: number, base: number): number {
  const high = base + NOTE_LETTERS.length - 1;
  const width = whites * MIN_WHITE_KEY;
  const fits = (l: number) => {
    const layout = keyboardLayout(width, l);
    return layout.low <= base && layout.high >= high;
  };
  const start = clampLow(low, whites);
  if (fits(start)) return start;
  // Up or down from where it is, an octave at a time, so the keys move as little as they can.
  for (let n = 1; n <= 11; n++) {
    for (const l of [start + 12 * n, start - 12 * n]) {
      const c = clampLow(l, whites);
      if (c === l && fits(c)) return c;
    }
  }
  // Too few keys for every letter: start on the letters' C.
  return clampLow(base, whites);
}

/** What a MIDI message from a keyboard does to the keys; null for what they don't use (pitch bend, a program change). */
export type MidiAction =
  | { kind: 'on'; pitch: number; velocity: number }
  | { kind: 'off'; pitch: number }
  | { kind: 'pedal'; down: boolean }
  | { kind: 'allOff' };

/** The sustain pedal's controller, down from 64. */
export const SUSTAIN = 64;

/** Reset all controllers: among them the sustain pedal, which it lifts, so a pedal stuck down is let go. */
export const RESET_CONTROLLERS = 121;

/**
 * A MIDI 1.0 message, on any channel. A note on at velocity 0 is a note off, as keyboards send it. Mirrored by
 * MidiInput.swift's `forwards` and the synth's own reading (Synth.swift `midi`).
 */
export function midiMessage(status: number, data1: number, data2: number): MidiAction | null {
  const kind = status & 0xf0;
  const d1 = data1 & 0x7f;
  const d2 = data2 & 0x7f;
  if (kind === 0x90) return d2 > 0 ? { kind: 'on', pitch: d1, velocity: d2 } : { kind: 'off', pitch: d1 };
  if (kind === 0x80) return { kind: 'off', pitch: d1 };
  if (kind === 0xb0) {
    if (d1 === SUSTAIN) return { kind: 'pedal', down: d2 >= 64 };
    if (d1 === RESET_CONTROLLERS) return { kind: 'pedal', down: false };
    if (d1 === 120 || d1 === 123) return { kind: 'allOff' };
  }
  return null;
}

/** The line naming the MIDI keyboards playing the keys, or null with none. */
export function midiLine(names: readonly string[]): string | null {
  const unique = [...new Set(names.map((n) => n.trim()).filter((n) => n.length > 0))];
  if (unique.length === 0) return null;
  if (unique.length === 1) return `Playing from ${unique[0]}`;
  if (unique.length === 2) return `Playing from ${unique[0]} and ${unique[1]}`;
  return `Playing from ${unique.length} MIDI keyboards`;
}
