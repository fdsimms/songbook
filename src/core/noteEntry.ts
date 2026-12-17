import { stepsPerBar } from './drums';
import { barOneOf, barSeconds } from './grid';
import { newId } from './id';
import type { Sound } from './ear';
import { KEYS_TRACK_NAME, MAX_NOTE_SECONDS, velocityGain } from './noteSound';
import { addNote, clampPitch, deleteNotes, HIGHEST_PITCH, MIN_NOTE_LENGTH, moveNotes, notesEnd, resizeNote } from './noteTrack';
import { gridSeconds, nearestOnGrid, swingApplies, TIGHTEN_GRIDS } from './tighten';
import { beatUnitOf } from './timeSignature';
import { scaleNotes, tuneStart } from './tune';
import type { SynthVoice } from './synth';
import type { Note, Song, TuneScale } from './types';

/**
 * Entering notes by hand: the two screens that write a note track's notes (src/ui/song/NoteEntry.tsx), and
 * the maths under them, so a screen only draws and passes a finger's position here. The step grid (a
 * phone) turns one square on or off at a time, a sixteenth note each, in the rows of the song's scale. The
 * piano roll (a roomy window) draws every note as a bar on a keyboard, and snaps what is added, moved or
 * stretched to a grid from Tighten (src/core/tighten.ts). Both end in the operations of
 * src/core/noteTrack.ts, so every edit is the same edit however it was made.
 */

// ==== A new track ====

/** The name of a note track added with one tap: "Keys", then "Keys 2" and so on when the song already has one by that name. */
export function keysName(song: Pick<Song, 'tracks'>): string {
  const taken = new Set(song.tracks.map((t) => t.name));
  if (!taken.has(KEYS_TRACK_NAME)) return KEYS_TRACK_NAME;
  for (let i = 2; ; i++) if (!taken.has(`${KEYS_TRACK_NAME} ${i}`)) return `${KEYS_TRACK_NAME} ${i}`;
}

// ==== Time ====

/** Seconds in one step of the grid: a sixteenth note, as the Drums beats count them. Null without a tempo, since there is no grid then. */
export function stepSeconds(song: Pick<Song, 'bpm' | 'beatsPerBar' | 'barOne' | 'beatUnit'>): number | null {
  const bar = barSeconds(song);
  return bar > 0 ? bar / stepsPerBar(song) : null;
}

/** The tempo the grid uses for a song that has none, so notes can be entered before one is set. Notes are stored in seconds, so this changes nothing in the song. */
export const DEFAULT_ENTRY_BPM = 120;

/** The song as the grid sees it: its own tempo, or `DEFAULT_ENTRY_BPM` when it has none. */
export function entrySong<T extends Pick<Song, 'bpm'>>(song: T): T {
  return song.bpm ? song : { ...song, bpm: DEFAULT_ENTRY_BPM };
}

/** The most bars offered, so the last one still leaves the sound room to ring out (src/core/noteSound.ts `MAX_NOTE_SECONDS`). */
export function mostBars(song: Pick<Song, 'bpm' | 'beatsPerBar' | 'barOne'>): number {
  const bar = barSeconds(song);
  return bar > 0 ? Math.max(1, Math.floor((MAX_NOTE_SECONDS - 2) / bar)) : 1;
}

/** Bars shown when a song has nothing yet. */
export const FEWEST_BARS = 4;

/**
 * The bars to offer: the song's length and the notes' end in whole bars, with one empty bar after the
 * last so notes can go past the end, and never fewer than `FEWEST_BARS`.
 */
export function entryBars(song: Pick<Song, 'bpm' | 'beatsPerBar' | 'barOne'>, notes: readonly Note[], songEnd: number): number {
  const bar = barSeconds(song);
  if (bar <= 0) return 0;
  const end = Math.max(songEnd, notesEnd(notes));
  // A hair past a bar line is still that bar, not another.
  const used = Math.ceil((end - barOneOf(song)) / bar - 1e-6);
  return Math.min(mostBars(song), Math.max(FEWEST_BARS, used + 1));
}

/** The time of step `step` in bar `bar` (both counted from 0, bar 0 being bar 1, src/core/grid.ts). */
export function stepTime(song: Pick<Song, 'bpm' | 'beatsPerBar' | 'barOne' | 'beatUnit'>, bar: number, step: number): number {
  const s = stepSeconds(song);
  return s === null ? 0 : barOneOf(song) + (bar * stepsPerBar(song) + step) * s;
}

/** The first step at or after the song's start, counted across bars from bar 1's first (negative in a pickup). */
function firstStep(song: Pick<Song, 'bpm' | 'beatsPerBar' | 'barOne' | 'beatUnit'>): number {
  const s = stepSeconds(song);
  return s === null ? 0 : Math.ceil(-barOneOf(song) / s - 1e-6) || 0;
}

/**
 * The first bar the step grid offers: bar 1 (0), or the earliest pickup bar before it (-1, shown as bar 0, -2...)
 * with time after the song's start, as src/core/grid.ts counts bars.
 */
export function firstEntryBar(song: Pick<Song, 'bpm' | 'beatsPerBar' | 'barOne' | 'beatUnit'>): number {
  return Math.min(0, Math.floor(firstStep(song) / stepsPerBar(song))) || 0;
}

/** Whether a square is at or after the song's start, so a note can start there: a pickup bar's first squares can come before it. */
export function stepInSong(song: Pick<Song, 'bpm' | 'beatsPerBar' | 'barOne' | 'beatUnit'>, bar: number, step: number): boolean {
  return bar * stepsPerBar(song) + step >= firstStep(song);
}

/** The step of the whole song (from 0 at bar 1, negative before it, across bar lines) nearest `t`, never before the song's start. */
function globalStepOf(song: Pick<Song, 'bpm' | 'beatsPerBar' | 'barOne' | 'beatUnit'>, t: number): number {
  const s = stepSeconds(song);
  return s === null ? 0 : Math.max(firstStep(song), Math.round((t - barOneOf(song)) / s) || 0);
}

/**
 * Where the playhead is within bar `bar`, in steps from its start (2.5 is halfway through the third
 * step), or null when it isn't in that bar.
 */
export function playheadStep(song: Pick<Song, 'bpm' | 'beatsPerBar' | 'barOne' | 'beatUnit'>, position: number, bar: number): number | null {
  const s = stepSeconds(song);
  if (s === null) return null;
  const at = (position - barOneOf(song)) / s - bar * stepsPerBar(song);
  return at >= 0 && at < stepsPerBar(song) ? at : null;
}

// ==== Rows ====

/** The key notes are drawn in and entered against: the song's key and scale, or C major for a song with none. */
export interface EntryKey {
  tonic: number;
  scale: TuneScale;
}

export function entryKey(songKey: string): EntryKey {
  const start = tuneStart(songKey);
  return start.scale === 'chromatic' ? { tonic: 0, scale: 'major' } : { tonic: start.tonic, scale: start.scale };
}

/** Rows of the step grid. */
export const STEP_ROWS = 8;

/** The lowest `bottom` the octave buttons reach, and the highest. */
export const LOWEST_BOTTOM = 12;
export const HIGHEST_BOTTOM = 96;

/** Moves the rows an octave (`by` of 1 or -1), staying in range. */
export function shiftOctave(bottom: number, by: number): number {
  return Math.min(HIGHEST_BOTTOM, Math.max(LOWEST_BOTTOM, bottom + by * 12));
}

/** Where the rows start for a track: low enough to show most of its notes (a little under the middle one), or around the C below middle C when it has none. */
export function startBottom(notes: readonly Note[]): number {
  if (notes.length === 0) return 48;
  const pitches = notes.map((n) => n.pitch).sort((a, b) => a - b);
  const middle = pitches[Math.floor(pitches.length / 2)];
  return Math.min(HIGHEST_BOTTOM, Math.max(LOWEST_BOTTOM, middle - 5));
}

/**
 * The pitches of the step grid, highest first: the first `count` notes of the key's scale from `bottom` up,
 * and any pitch outside the scale that a note in `notes` already has between them, so a note put in
 * elsewhere (by hand on the piano roll, or found in a recording) is never hidden on the grid.
 */
export function gridRows(key: EntryKey, bottom: number, notes: readonly Note[], count: number = STEP_ROWS): number[] {
  const inScale = new Set(scaleNotes(key.tonic, key.scale));
  const rows: number[] = [];
  for (let p = Math.max(0, bottom); p <= HIGHEST_PITCH && rows.length < count; p++) if (inScale.has(p % 12)) rows.push(p);
  if (rows.length === 0) return [];
  const low = rows[0];
  const high = rows[rows.length - 1];
  const extra = notes.map((n) => n.pitch).filter((p) => p >= low && p <= high && !rows.includes(p));
  return [...new Set([...rows, ...extra])].sort((a, b) => b - a);
}

// ==== The step grid ====

/** How long a note entered on the step grid is, in steps: what the Longer notes control goes through. */
export const NOTE_LENGTHS: readonly number[] = [1, 2, 3, 4, 6, 8, 16];

/** The next length after `steps`, going back to the first after the last. */
export function nextLength(steps: number): number {
  const i = NOTE_LENGTHS.indexOf(steps);
  return NOTE_LENGTHS[(i + 1) % NOTE_LENGTHS.length];
}

/** "1 square", "4 squares". */
export function lengthLabel(steps: number): string {
  return steps === 1 ? '1 square' : `${steps} squares`;
}

/** The steps a note covers, counted from bar 1 (negative in a pickup before it): from the step nearest its start, for at least one. */
function stepsCovered(song: Pick<Song, 'bpm' | 'beatsPerBar' | 'barOne' | 'beatUnit'>, n: Note): { from: number; to: number } {
  const s = stepSeconds(song);
  if (s === null) return { from: 0, to: 0 };
  const one = barOneOf(song);
  const from = globalStepOf(song, n.start);
  return { from, to: Math.max(from + 1, Math.round((n.start + n.length - one) / s)) };
}

export type CellState = 'off' | 'start' | 'held';

/** The notes of `pitch` that cover the square at `step` of `bar`. */
export function notesAtCell(notes: readonly Note[], song: Pick<Song, 'bpm' | 'beatsPerBar' | 'barOne' | 'beatUnit'>, bar: number, step: number, pitch: number): Note[] {
  const at = bar * stepsPerBar(song) + step;
  return notes.filter((n) => {
    if (n.pitch !== pitch) return false;
    const { from, to } = stepsCovered(song, n);
    return at >= from && at < to;
  });
}

/** How a square is drawn: on where a note starts, lighter where one carries on from an earlier square, off otherwise. */
export function cellState(notes: readonly Note[], song: Pick<Song, 'bpm' | 'beatsPerBar' | 'barOne' | 'beatUnit'>, bar: number, step: number, pitch: number): CellState {
  const here = notesAtCell(notes, song, bar, step, pitch);
  if (here.length === 0) return 'off';
  const at = bar * stepsPerBar(song) + step;
  return here.some((n) => stepsCovered(song, n).from === at) ? 'start' : 'held';
}

/**
 * Tapping a square: a note covering it is taken out, otherwise a note of `lengthSteps` squares starts
 * there. Says which note was added, so the screen can let it be heard.
 */
export function toggleCell(
  notes: readonly Note[],
  song: Pick<Song, 'bpm' | 'beatsPerBar' | 'barOne' | 'beatUnit'>,
  at: { bar: number; step: number; pitch: number },
  lengthSteps: number,
  now: Date,
): { notes: Note[]; added: Note | null } {
  const s = stepSeconds(song);
  if (s === null) return { notes: [...notes], added: null };
  const covering = notesAtCell(notes, song, at.bar, at.step, at.pitch);
  if (covering.length > 0) return { notes: deleteNotes(notes, covering.map((n) => n.id)), added: null };
  // A square of a pickup bar before the song's start can't have a note.
  if (!stepInSong(song, at.bar, at.step)) return { notes: [...notes], added: null };
  const made = addNote(notes, { pitch: at.pitch, start: stepTime(song, at.bar, at.step), length: Math.max(1, lengthSteps) * s }, now);
  return { notes: made.notes, added: made.note };
}

/** How wide each square of the step grid is, and where each starts: `width` points shared out with `gap` between squares of a group and `groupGap` between groups (`stepGroups` in src/core/drums.ts). */
export function stepColumns(groups: readonly number[], width: number, gap: number, groupGap: number): { x: number[]; w: number } {
  const steps = groups.reduce((a, g) => a + g, 0);
  const gaps = groups.reduce((a, g) => a + Math.max(0, g - 1) * gap, 0) + Math.max(0, groups.length - 1) * groupGap;
  const w = Math.max(1, (width - gaps) / Math.max(1, steps));
  const x: number[] = [];
  let at = 0;
  groups.forEach((g, gi) => {
    for (let i = 0; i < g; i++) {
      x.push(at);
      at += w + (i < g - 1 ? gap : gi < groups.length - 1 ? groupGap : 0);
    }
  });
  return { x, w };
}

/** Where a fractional step (2.5 is halfway through the third) is drawn across, for the playhead. */
export function stepX(columns: { x: number[]; w: number }, at: number): number {
  const last = columns.x.length - 1;
  const from = Math.min(last + 1, Math.max(0, at));
  const i = Math.min(last, Math.floor(from));
  return (columns.x[i] ?? 0) + (from - i) * columns.w;
}

// ==== The piano roll ====

/** The snaps the roll offers: Tighten's grids (`TIGHTEN_GRIDS`: a beat, or a note value whatever the time signature), and none (0). */
export const ROLL_SNAPS: readonly { grid: number; title: string }[] = [...TIGHTEN_GRIDS.map((g) => ({ grid: g.grid as number, title: g.title })), { grid: 0, title: 'Off' }];

/** Where the roll starts: a sixteenth note, the grid the step grid has (`stepSeconds`). */
export const DEFAULT_SNAP = 0.25;

/** How the roll is placed on the screen: seconds across at `pps` points a second, pitches down from `top`, `rowH` points each. */
export interface RollGeometry {
  pps: number;
  rowH: number;
  /** The highest pitch drawn. */
  top: number;
  /** How many pitches are drawn, from `top` down. */
  rows: number;
}

/** The bars across the roll at once. */
export const BARS_SHOWN = 2;

/** Points a second that fit `BARS_SHOWN` bars in a roll `width` wide, never so few that a sixteenth is a sliver. */
export function rollPps(song: Pick<Song, 'bpm' | 'beatsPerBar' | 'barOne'>, width: number): number {
  const bar = barSeconds(song);
  return bar > 0 ? Math.max(8, width / (BARS_SHOWN * bar)) : 100;
}

/** Rows the roll shows: two octaves. */
export const ROLL_ROWS = 24;

/** A roll showing two octaves from the octave `bottom` is in. */
export function rollGeometry(bottom: number, pps: number, rowH: number): RollGeometry {
  const low = Math.floor(bottom / 12) * 12;
  return { pps, rowH, top: Math.min(HIGHEST_PITCH, low + ROLL_ROWS - 1), rows: ROLL_ROWS };
}

/** The lowest pitch drawn. */
export function rollLow(g: RollGeometry): number {
  return g.top - g.rows + 1;
}

/** Whether a key is black, for the keyboard strip and the shading of its row. */
export function isBlackKey(pitch: number): boolean {
  return [1, 3, 6, 8, 10].includes(((pitch % 12) + 12) % 12);
}

export const timeToX = (g: RollGeometry, t: number): number => t * g.pps;
export const xToTime = (g: RollGeometry, x: number): number => Math.max(0, x / g.pps);
export const pitchToY = (g: RollGeometry, pitch: number): number => (g.top - pitch) * g.rowH;
/** The pitch the row at `y` is, which may be outside the drawn rows. */
export const yToPitch = (g: RollGeometry, y: number): number => g.top - Math.floor(y / g.rowH);

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** The narrowest a note is drawn, so a very short one can still be seen and touched. */
export const NOTE_MIN_WIDTH = 6;

/** Where a note is drawn. */
export function noteRect(g: RollGeometry, n: Pick<Note, 'pitch' | 'start' | 'length'>): Rect {
  return { x: timeToX(g, n.start), y: pitchToY(g, n.pitch), w: Math.max(NOTE_MIN_WIDTH, n.length * g.pps), h: g.rowH };
}

/** How wide the strip at a note's right end is that stretches it instead of moving it, at most. */
export const EDGE_WIDTH = 14;

export type Hit = { kind: 'move' | 'resize'; id: string } | { kind: 'empty' };

/**
 * What a touch at (`x`, `y`) lands on: the right end of a note (to stretch it), the rest of it (to move
 * it), or nothing. A note drawn over another is the one hit, and the strip at a note's end is a third of
 * it at most, so a short note can still be moved.
 */
export function hitTest(notes: readonly Note[], g: RollGeometry, x: number, y: number): Hit {
  for (let i = notes.length - 1; i >= 0; i--) {
    const n = notes[i];
    const r = noteRect(g, n);
    if (x < r.x || x > r.x + r.w || y < r.y || y >= r.y + r.h) continue;
    return { kind: x >= r.x + r.w - Math.min(EDGE_WIDTH, r.w / 3) ? 'resize' : 'move', id: n.id };
  }
  return { kind: 'empty' };
}

/** The size of the bubble over a picked note (Duplicate and Delete), in points. */
export const NOTE_BUBBLE = { w: 200, h: 44 };
/** The space between a picked note and its bubble. */
const BUBBLE_GAP = 6;
/** The space kept between the bubble and the sides of the roll. */
const BUBBLE_MARGIN = 4;

/**
 * Where the bubble over the picked note `n` goes, from the top-left of the visible part of the roll: centered
 * over the note and kept inside the roll's sides, above it, or below it for a note in the top rows. Null when
 * the note is scrolled out of view or on a pitch the roll doesn't draw, as the note isn't drawn either.
 * `scrollX` is how far the roll is scrolled sideways, and `viewW` how wide it is.
 */
export function bubbleSpot(g: RollGeometry, n: Pick<Note, 'pitch' | 'start' | 'length'>, scrollX: number, viewW: number): { left: number; top: number } | null {
  if (n.pitch < rollLow(g) || n.pitch > g.top) return null;
  const r = noteRect(g, n);
  if (r.x + r.w <= scrollX || r.x >= scrollX + viewW) return null;
  const centered = r.x + r.w / 2 - scrollX - NOTE_BUBBLE.w / 2;
  const left = Math.max(BUBBLE_MARGIN, Math.min(centered, viewW - NOTE_BUBBLE.w - BUBBLE_MARGIN));
  const above = r.y - NOTE_BUBBLE.h - BUBBLE_GAP;
  return { left, top: above >= 0 ? above : r.y + r.h + BUBBLE_GAP };
}

/** The length of one snap (`ROLL_SNAPS`) in seconds on the song's time signature (`gridSeconds`), or null for no snap (or no tempo). */
export function snapSeconds(song: Pick<Song, 'bpm' | 'beatsPerBar' | 'barOne' | 'beatUnit'>, grid: number): number | null {
  return song.bpm && grid > 0 ? gridSeconds(song.bpm, beatUnitOf(song), grid) : null;
}

/** `t` on the snap's grid (the nearest point, swung when the song's swing says so), or `t` itself without one. */
export function snapTime(song: Pick<Song, 'bpm' | 'beatsPerBar' | 'barOne' | 'beatUnit'>, t: number, grid: number, swing = 0): number {
  const step = snapSeconds(song, grid);
  return step === null ? Math.max(0, t) : Math.max(0, nearestOnGrid(t, step, swingApplies(grid) ? swing : 0, barOneOf(song)));
}

/** Where the note a tap at (`x`, `y`) makes goes: its start on the snap's grid, at or before the finger, a snap long (a sixteenth note without one), of the pitch tapped. */
export function noteAtTap(song: Pick<Song, 'bpm' | 'beatsPerBar' | 'barOne' | 'beatUnit'>, g: RollGeometry, snap: number, x: number, y: number): { pitch: number; start: number; length: number } {
  const t = xToTime(g, x);
  const step = snapSeconds(song, snap);
  const fallback = snapSeconds(song, DEFAULT_SNAP) ?? 0.125;
  const one = barOneOf(song);
  const start = step === null ? t : Math.max(0, one + Math.floor((t - one) / step + 1e-6) * step);
  return { pitch: clampPitch(yToPitch(g, y)), start, length: step ?? fallback };
}

/** A note being dragged: which, how, and how far the finger has moved in points. */
export interface Drag {
  kind: 'move' | 'resize';
  id: string;
  dx: number;
  dy: number;
}

/** The pitch, start and length a note has while `drag` is held, and where it lands on release. Null when the note is gone. */
export function draggedNote(notes: readonly Note[], drag: Drag, g: RollGeometry, song: Pick<Song, 'bpm' | 'beatsPerBar' | 'barOne' | 'beatUnit'>, snap: number): Note | null {
  const n = notes.find((x) => x.id === drag.id);
  if (!n) return null;
  if (drag.kind === 'resize') {
    const end = snapTime(song, n.start + n.length + drag.dx / g.pps, snap);
    return { ...n, length: Math.max(snapSeconds(song, snap) ?? MIN_NOTE_LENGTH, end - n.start) };
  }
  const start = snapTime(song, n.start + drag.dx / g.pps, snap);
  return { ...n, start, pitch: clampPitch(n.pitch - Math.round(drag.dy / g.rowH)) };
}

/** The notes after a drag is let go: the note moved (the group stopping at the song's start) or stretched. */
export function applyDrag(notes: readonly Note[], drag: Drag, g: RollGeometry, song: Pick<Song, 'bpm' | 'beatsPerBar' | 'barOne' | 'beatUnit'>, snap: number): Note[] {
  const to = draggedNote(notes, drag, g, song, snap);
  const n = notes.find((x) => x.id === drag.id);
  if (!to || !n) return [...notes];
  if (drag.kind === 'resize') return resizeNote(notes, n.id, to.length);
  return moveNotes(notes, [n.id], { seconds: to.start - n.start, semitones: to.pitch - n.pitch });
}

/** How far a finger moves, in points, before a touch on a note counts as a drag and not a tap. */
export const DRAG_SLOP = 4;

/** Adds the note a tap makes, and says which it was. `id` is for a screen that picks the new note before the edit is applied. */
export function addAtTap(notes: readonly Note[], song: Pick<Song, 'bpm' | 'beatsPerBar' | 'barOne' | 'beatUnit'>, g: RollGeometry, snap: number, x: number, y: number, now: Date, id: string = newId(now)): { notes: Note[]; added: Note } {
  const made = addNote(notes, noteAtTap(song, g, snap, x, y), now, id);
  return { notes: made.notes, added: made.note };
}

// ==== Hearing a note as it is entered ====

/** How long a previewed note lasts, and what rings out after it. */
const PREVIEW_LENGTH = 0.45;
const PREVIEW_TAIL = 0.6;

/** A short sound of one note on the track's voice, played when a note is tapped in or picked up, so it can be heard before the track's own sound is made again. */
export function previewSound(pitch: number, velocity: number, voice: SynthVoice): Sound {
  return { tones: [{ midi: pitch, at: 0, length: PREVIEW_LENGTH, level: velocityGain(velocity) }], duration: PREVIEW_LENGTH + PREVIEW_TAIL, voice };
}
