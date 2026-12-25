import type { EffectControls } from './effectControls';
import { barSeconds, barStart } from './grid';
import { snapTime } from './noteEntry';
import { TOGETHER } from './notePicking';
import { clampVelocity, DEFAULT_VELOCITY } from './noteTrack';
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

/** The strip over the roll: each bar's number at its line, with when it starts, and each chord where it changes. */
export interface BarStrip {
  bars: { x: number; text: string; at: number }[];
  chords: { x: number; text: string }[];
}

/** How far along a chord can be put to clear a number or another chord, in letters. Farther and it would read as a later bar's, so it's left out. */
const MOST_SLIP = 8;

/**
 * The strip for bars `first` up to `count` more, at `pps` points a second. A chord that would touch a bar's number goes
 * after it, and one that would touch the chord before goes after that. Zoomed out, only every second, fourth or eighth bar
 * has its number, counted from bar 1, and a chord with no room near its place is left out. `widthOf` says about how wide a text is drawn.
 */
export function barStrip(song: Meter, first: number, count: number, chords: readonly { at: number; text: string }[], pps: number, widthOf: (text: string) => number): BarStrip {
  const gap = widthOf(' ') * 2;
  const room = widthOf(String(first + count)) + gap;
  const bar = barSeconds(song) * pps;
  let every = 1;
  while (bar > 0 && every * bar < room) every *= 2;
  const bars = Array.from({ length: count }, (_, i) => first + i)
    .filter((b) => b % every === 0)
    .map((b) => {
      const at = Math.max(0, barStart(song, b));
      return { x: at * pps, text: String(b + 1), at };
    });
  let free = 0;
  const placed = chords.flatMap((c) => {
    const wanted = c.at * pps;
    let x = Math.max(wanted, free);
    for (const b of bars) {
      const end = b.x + widthOf(b.text) + gap;
      if (x < end && x + widthOf(c.text) + gap > b.x) x = end;
    }
    if (x - wanted > widthOf('0') * MOST_SLIP) return [];
    free = x + widthOf(c.text) + gap;
    return [{ x, text: c.text }];
  });
  return { bars, chords: placed };
}

/** How far off a number a tap still lands on it. */
const NUMBER_REACH = 5;

/** Where a tap at `x` on the strip puts the playhead: the start of the bar whose number was tapped, or the nearest beat. */
export function stripTapped(song: Meter, strip: BarStrip, x: number, pps: number, widthOf: (text: string) => number): number {
  const on = strip.bars.find((b) => x >= b.x - NUMBER_REACH && x <= b.x + widthOf(b.text) + NUMBER_REACH);
  return on ? on.at : snapTime(song, x / pps, 1);
}

// ==== What's sounding ====

/** The pitches sounding at `t`, which light their keys. */
export function soundingAt(notes: readonly Note[], t: number): number[] {
  return [...new Set(notes.filter((n) => t >= n.start && t < n.start + n.length).map((n) => n.pitch))];
}

// ==== Loudness under the roll ====

/** How wide a note's bar in the loudness row is with room for it, what's between two notes that start together, and the least a bar gets where they're close. */
const LOUDNESS_W = 11;
const LOUDNESS_GAP = 3;
const LOUDNESS_LEAST = 3;
/** How far off a bar a touch still takes it. */
const LOUDNESS_REACH = 8;

export interface LoudnessBar {
  id: string;
  x: number;
  w: number;
  velocity: number;
  /** Where the bars of the notes that start with this one begin and end, so drawing over any of them turns them all. */
  chord: { from: number; to: number };
}

/** Notes closer than this, in points, are drawn as if they started together: zoomed out, a finger can't tell them apart. */
const LOUDNESS_CLOSE = 8;

/** A bar for each note where it starts. Notes that start together (`TOGETHER`) are side by side, lowest first, so none hides another, and narrower where the next ones are close. */
export function loudnessBars(notes: readonly Note[], pps: number): LoudnessBar[] {
  const chords: Note[][] = [];
  for (const n of [...notes].sort((a, b) => a.start - b.start || a.pitch - b.pitch)) {
    const last = chords[chords.length - 1];
    if (last && n.start - last[0]!.start < TOGETHER) last.push(n);
    else chords.push([n]);
  }
  const groups: { x: number; notes: Note[] }[] = [];
  for (const chord of chords) {
    const x = chord[0]!.start * pps;
    const lowestFirst = [...chord].sort((a, b) => a.pitch - b.pitch);
    const last = groups[groups.length - 1];
    if (last && x - last.x < LOUDNESS_CLOSE) last.notes.push(...lowestFirst);
    else groups.push({ x, notes: lowestFirst });
  }
  return groups.flatMap(({ x, notes: together }, i) => {
    const next = groups[i + 1];
    const slot = Math.max(LOUDNESS_LEAST + 1, Math.min(LOUDNESS_W + LOUDNESS_GAP, next ? (next.x - x) / together.length : Infinity));
    const w = Math.max(LOUDNESS_LEAST, slot - Math.min(LOUDNESS_GAP, slot / 4));
    const at = { from: x, to: x + slot * (together.length - 1) + w };
    return together.map((n, k) => ({ id: n.id, x: x + k * slot, w, velocity: n.velocity, chord: at }));
  });
}

/** The note whose bar is at `x`, or the nearest one close by; null where none is. */
export function loudnessBarAt(bars: readonly LoudnessBar[], x: number): string | null {
  let best: { id: string; off: number } | null = null;
  for (const b of bars) {
    const off = Math.max(b.x - x, x - (b.x + b.w), 0);
    if (off <= LOUDNESS_REACH && (!best || off < best.off)) best = { id: b.id, off };
  }
  return best?.id ?? null;
}

/** The loudness a bar dragged to `y` has, in a row `height` tall. */
export function loudnessAt(y: number, height: number): number {
  return Math.max(1, Math.min(127, Math.round(127 * (1 - y / Math.max(1, height)))));
}

/** The loudness of `ids` when the note `id` among them is dragged to `velocity`: each goes as far as it does, so an accent stays one. */
export function turnedLoudness(notes: readonly Note[], ids: readonly string[], id: string, velocity: number): Map<string, number> {
  const by = velocity - (notes.find((n) => n.id === id)?.velocity ?? velocity);
  const wanted = new Set(ids);
  return new Map(notes.flatMap((n) => (wanted.has(n.id) ? [[n.id, clampVelocity(n.velocity + by)] as const] : [])));
}

/**
 * The loudness a finger gives the notes it goes over from one place on the row to the next: each the height of the line it
 * drew, so a quick drag across many leaves none out. The notes of a chord get the same. `only` holds it to those notes
 * (the picked ones); null is any.
 */
export function drawnLoudness(bars: readonly LoudnessBar[], from: { x: number; y: number }, to: { x: number; y: number }, height: number, only: ReadonlySet<string> | null): Map<string, number> {
  const [left, right] = [Math.min(from.x, to.x), Math.max(from.x, to.x)];
  const out = new Map<string, number>();
  for (const b of bars) {
    if (b.chord.to < left || b.chord.from > right || (only && !only.has(b.id))) continue;
    const middle = (b.chord.from + b.chord.to) / 2;
    const along = to.x === from.x ? 1 : Math.max(0, Math.min(1, (middle - from.x) / (to.x - from.x)));
    out.set(b.id, loudnessAt(from.y + (to.y - from.y) * along, height));
  }
  return out;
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

/** The pitch to show of notes too far apart to all fit: the middle one of those that start within `seconds` of the first. */
export function middlePitch(notes: readonly Note[], seconds: number): number {
  const first = Math.min(...notes.map((n) => n.start));
  const pitches = notes.filter((n) => n.start <= first + seconds).map((n) => n.pitch).sort((a, b) => a - b);
  return pitches[Math.floor(pitches.length / 2)] ?? 60;
}
