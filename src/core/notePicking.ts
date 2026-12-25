import { barIndexAt, barOneOf, barSeconds, barStart } from './grid';
import { newId } from './id';
import { noteRect, snapSeconds, snapTime, type Rect, type RollGeometry } from './noteEntry';
import { clampVelocity, duplicateNotes, sortNotes, tidyNote } from './noteTrack';
import type { Note, Song } from './types';

/**
 * Several notes picked in the piano roll (src/ui/song/NotePianoRoll.tsx), to move, turn up or down, copy or delete
 * together. Which ones a box round them or a drag along the bar numbers takes, how loud they are as one, where a duplicate
 * of them goes, and copying them to paste at another bar, on this track or another one. Moving them is `applyDrag` (noteEntry.ts).
 */

type Meter = Pick<Song, 'bpm' | 'beatsPerBar' | 'barOne' | 'beatUnit'>;

/** The picked notes the track still has, in its order (an undo or the other device can take one away). */
export function pickedNotes(notes: readonly Note[], ids: readonly string[]): Note[] {
  if (ids.length === 0) return [];
  const wanted = new Set(ids);
  return notes.filter((n) => wanted.has(n.id));
}

// ==== The box ====

/** A box from where the drag started to where the finger is, in the roll's points. */
export interface Box {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

export function boxRect(b: Box): Rect {
  return { x: Math.min(b.x0, b.x1), y: Math.min(b.y0, b.y1), w: Math.abs(b.x1 - b.x0), h: Math.abs(b.y1 - b.y0) };
}

/** `had` and every note the box touches, however little of it: a long chord is picked by its start alone. `had` itself where that adds none, so nothing is drawn again. */
export function withBoxed(had: readonly string[], notes: readonly Note[], g: RollGeometry, box: Box): readonly string[] {
  const b = boxRect(box);
  const has = new Set(had);
  const added = notes.filter((n) => {
    const r = noteRect(g, n);
    return !has.has(n.id) && r.x < b.x + b.w && r.x + r.w > b.x && r.y < b.y + b.h && r.y + r.h > b.y;
  });
  return added.length > 0 ? [...had, ...added.map((n) => n.id)] : had;
}

// ==== Whole bars ====

/** Bars in a row, counted from 0 for bar 1 as `barStart` counts them. */
export interface Bars {
  first: number;
  count: number;
}

/** How far ahead of a beat a note can start and still be on it, as a share of a beat: a hand is often a little early. */
const EARLY = 0.12;

/** The bars a drag along the bar numbers goes over, from `a` to `b` seconds whichever way it went, held to the `count` bars from `first`. */
export function barsBetween(song: Meter, a: number, b: number, first: number, count: number): Bars {
  const held = (t: number) => Math.min(first + count - 1, Math.max(first, barIndexAt(song, t)));
  const from = held(Math.min(a, b));
  return { first: from, count: held(Math.max(a, b)) - from + 1 };
}

/** The notes that start in these bars, a note played just ahead of the first of them among them. */
export function notesInBars(notes: readonly Note[], song: Meter, bars: Bars): string[] {
  const early = beatOf(song) * EARLY;
  const from = barStart(song, bars.first) - early;
  const to = barStart(song, bars.first + bars.count) - early;
  return notes.filter((n) => n.start >= from - 1e-6 && n.start < to - 1e-6).map((n) => n.id);
}

// ==== Loudness ====

/** How loud notes are as one: what they average, as the knob shows it. */
export function loudnessOf(notes: readonly Pick<Note, 'velocity'>[]): number {
  return notes.length === 0 ? 0 : Math.round(notes.reduce((sum, n) => sum + n.velocity, 0) / notes.length);
}

/**
 * How far to turn notes (`shiftVelocity`) for them to average `to`. Farther than the difference where some reach the
 * loudest or softest on the way, so the knob stays where it was let go and its two ends are every note's.
 */
export function loudnessShift(notes: readonly Pick<Note, 'velocity'>[], to: number): number {
  const target = clampVelocity(to);
  if (target === 1 || target === 127) return target === 1 ? -127 : 127;
  const step = target > loudnessOf(notes) ? 1 : -1;
  let by = 0;
  // A step moves the average by one at most, so it can't be stepped over.
  while (notes.length > 0 && Math.abs(by) < 127 && loudnessOf(notes.map((n) => ({ velocity: clampVelocity(n.velocity + by) }))) !== target) by += step;
  return by;
}

// ==== Duplicate ====

/**
 * How much later a duplicate of these notes goes. One note, or a chord, goes right after itself. A phrase goes whole
 * bars later, the fewest that clear it, so the copy falls on the same beats.
 */
export function duplicateShift(song: Meter, notes: readonly Note[]): number {
  if (notes.length === 0) return 0;
  const start = Math.min(...notes.map((n) => n.start));
  const end = Math.max(...notes.map((n) => n.start + n.length));
  // Played by hand, a chord's notes are a few hundredths apart.
  const together = Math.max(...notes.map((n) => n.start)) - start < TOGETHER;
  const bar = barStart(song, 1) - barStart(song, 0);
  if (together || !(bar > 0)) return end - start;
  // A last note held a moment too long doesn't take another bar.
  return Math.max(1, Math.ceil((end - start) / bar - OVER_THE_LINE)) * bar;
}

/** Notes this close together start as one, in seconds. */
export const TOGETHER = 0.05;
/** How far over whole bars a phrase can run and still count as that many, as a share of a bar. */
const OVER_THE_LINE = 0.05;

/** The picked notes again, `duplicateShift` later, or right after the whole bars they were picked by. */
export function duplicatePicks(notes: readonly Note[], ids: readonly string[], song: Meter, bars: Bars | null, now: Date): { notes: Note[]; added: Note[] } {
  return duplicateNotes(notes, ids, bars ? bars.count * barSeconds(song) : duplicateShift(song, pickedNotes(notes, ids)), now);
}

// ==== Copy and paste ====

/** Notes copied to paste: each start is from the beat the first of them is on, or the first of the bars they were picked by, and `beat` is how long a beat was. */
export interface NoteBoard {
  notes: Omit<Note, 'id'>[];
  beat: number;
}

const beatOf = (song: Meter): number => snapSeconds(song, 1) ?? 0;

/** The picked notes to paste elsewhere, or null when none is there. Ones picked by whole `bars` keep their place in them, a rest before the first included. The song is one with a tempo (`entrySong`). */
export function copyNotes(notes: readonly Note[], ids: readonly string[], song: Meter, bars: Bars | null): NoteBoard | null {
  const picked = pickedNotes(notes, ids);
  const beat = beatOf(song);
  if (picked.length === 0 || !(beat > 0)) return null;
  const first = Math.min(...picked.map((n) => n.start));
  // One played just ahead of a beat is on that beat, not at the end of the one before.
  const from = bars ? barStart(song, bars.first) : barOneOf(song) + Math.floor((first - barOneOf(song)) / beat + EARLY) * beat;
  return { beat, notes: picked.map(({ id: _id, ...n }) => ({ ...n, start: n.start - from })) };
}

/**
 * The copied notes pasted at the beat nearest `at`, as far into it as they were into theirs, so notes copied from
 * just after a beat stay just after one. In a song at another tempo they keep their beats, not their seconds.
 */
export function pasteNotes(notes: readonly Note[], board: NoteBoard, song: Meter, at: number, now: Date): { notes: Note[]; added: Note[] } {
  const base = snapTime(song, at, 1);
  const scale = beatOf(song) > 0 ? beatOf(song) / board.beat : 1;
  const added = board.notes.map((n, i) => tidyNote({ ...n, id: newId(new Date(now.getTime() + i)), start: base + n.start * scale, length: n.length * scale }));
  return { notes: sortNotes([...notes, ...added]), added };
}

/** "1 note", "4 notes". */
export function noteCount(n: number): string {
  return n === 1 ? '1 note' : `${n} notes`;
}
