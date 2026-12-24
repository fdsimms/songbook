import type { EffectControls } from './effectControls';
import { barStart } from './grid';
import { DEFAULT_VELOCITY } from './noteTrack';
import type { Note, Song } from './types';
import type { RowLine } from './wordsRow';

/**
 * What's drawn around a note track's notes as they're entered (src/ui/song/NoteEntryParts.tsx): the song's chords over the
 * bars, the keys that light up as it plays, and the loudness of each note under the roll. Where the notes
 * themselves go is src/core/noteEntry.ts.
 */

type Meter = Pick<Song, 'bpm' | 'beatsPerBar' | 'beatUnit' | 'barOne'>;

// ==== Chords over the bars ====

/** A chord where it changes, in the key its line is in (`showChord`). */
export interface TimedChord {
  at: number;
  chord: string;
  key: string;
}

/** The chords of the words row (src/core/wordsRow.ts), each where the word it's written over is sung. */
export function timedChords(lines: readonly RowLine[]): TimedChord[] {
  return lines.flatMap((l) => l.words.flatMap((w) => (w.chord === null ? [] : [{ at: w.at, chord: w.chord, key: l.key }]))).sort((a, b) => a.at - b.at);
}

/** How long before a bar a chord can come and still be that bar's, in beats: a word sung just ahead of the bar line brings its chord with it. */
const AHEAD_BEATS = 1;

/** The chords that go with bar `bar`: the ones that change in it, or just before it and not at its end. */
export function chordsOfBar<T extends { at: number }>(chords: readonly T[], song: Meter, bar: number): T[] {
  if (!song.bpm) return [];
  const ahead = (AHEAD_BEATS * 60) / song.bpm;
  return chords.filter((c) => c.at >= barStart(song, bar) - ahead - 1e-6 && c.at < barStart(song, bar + 1) - ahead - 1e-6);
}

/** The strip over the roll: each bar's number at its line, and each chord where it changes. */
export interface BarStrip {
  bars: { x: number; text: string }[];
  chords: { x: number; text: string }[];
}

/**
 * The strip for bars `first` up to `count` more, at `pps` points a second. A chord that would touch a bar's number goes
 * after it, and one that would touch the chord before goes after that. `widthOf` says about how wide a text is drawn.
 */
export function barStrip(song: Meter, first: number, count: number, chords: readonly { at: number; text: string }[], pps: number, widthOf: (text: string) => number): BarStrip {
  const gap = widthOf(' ') * 2;
  const bars = Array.from({ length: count }, (_, i) => ({ x: Math.max(0, barStart(song, first + i) * pps), text: String(first + i + 1) }));
  let free = 0;
  const placed = chords.map((c) => {
    let x = Math.max(c.at * pps, free);
    for (const b of bars) {
      const end = b.x + widthOf(b.text) + gap;
      if (x < end && x + widthOf(c.text) + gap > b.x) x = end;
    }
    free = x + widthOf(c.text) + gap;
    return { x, text: c.text };
  });
  return { bars, chords: placed };
}

// ==== What's sounding ====

/** The pitches sounding at `t`, which light their keys. */
export function soundingAt(notes: readonly Note[], t: number): number[] {
  return [...new Set(notes.filter((n) => t >= n.start && t < n.start + n.length).map((n) => n.pitch))];
}

// ==== Loudness under the roll ====

/** How wide a note's bar in the loudness row is, and what's between two notes that start together. */
export const LOUDNESS_W = 11;
const LOUDNESS_GAP = 3;
/** How far off a bar a touch still takes it. */
const LOUDNESS_REACH = 8;

export interface LoudnessBar {
  id: string;
  x: number;
  velocity: number;
}

/** A bar for each note where it starts. Notes that start together are side by side, lowest first, so none hides another. */
export function loudnessBars(notes: readonly Note[], pps: number): LoudnessBar[] {
  let chord = -Infinity;
  let nth = 0;
  return [...notes]
    .sort((a, b) => a.start - b.start || a.pitch - b.pitch)
    .map((n) => {
      const x = n.start * pps;
      if (x - chord < LOUDNESS_W / 2) nth++;
      else {
        chord = x;
        nth = 0;
      }
      return { id: n.id, x: chord + nth * (LOUDNESS_W + LOUDNESS_GAP), velocity: n.velocity };
    });
}

/** The note whose bar is at `x`, or the nearest one close by; null where none is. */
export function loudnessBarAt(bars: readonly LoudnessBar[], x: number): string | null {
  let best: { id: string; off: number } | null = null;
  for (const b of bars) {
    const off = Math.max(b.x - x, x - (b.x + LOUDNESS_W), 0);
    if (off <= LOUDNESS_REACH && (!best || off < best.off)) best = { id: b.id, off };
  }
  return best?.id ?? null;
}

/** The loudness a bar dragged to `y` has, in a row `height` tall. */
export function loudnessAt(y: number, height: number): number {
  return Math.max(1, Math.min(127, Math.round(127 * (1 - y / Math.max(1, height)))));
}

// ==== A note's loudness ====

/** The least of its color a note is drawn in, so its name can still be read on the softest. */
const PALEST = 0.7;

/** How solid a note is drawn: in full from the loudness notes are entered at, and paler the softer it is. */
export function noteOpacity(velocity: number): number {
  return PALEST + (1 - PALEST) * Math.min(1, velocity / DEFAULT_VELOCITY);
}

/** A note's loudness as a knob. */
export function loudnessControls(velocity: number): EffectControls<number> {
  return {
    knobs: [{ id: 'loudness', label: 'Loudness', value: velocity, min: 1, max: 127, from: 1, shown: (v) => String(Math.round(v)), typed: 'loudness', set: (v) => Math.round(v), reset: () => DEFAULT_VELOCITY }],
    choices: [],
  };
}
