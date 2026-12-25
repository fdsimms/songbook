import { MOST_SWING, swingLabel } from './drums';
import type { EffectControls } from './effectControls';
import { barOneOf } from './grid';
import { MIN_NOTE_LENGTH, quantizeNotes, sortNotes } from './noteTrack';
import { swingApplies } from './tighten';
import { beatUnitOf } from './timeSignature';
import type { Note, Song } from './types';

/**
 * Moving notes onto the grid (src/ui/song/useGridMove.ts): how far, how much swing and whether ends move too. Every turn of
 * a knob starts over from where the notes were when it was opened, kept as `NoteTimes`, so turning Strength down
 * brings back how they were played and Cancel puts every one of them back.
 */

export interface GridMove {
  /** How far of the way to the grid each note goes, 0 to 1. */
  strength: number;
  /** How late every second step is, as a share of one (src/core/drums.ts). */
  swing: number;
  /** Whether a note's end goes to the grid too. */
  ends: boolean;
}

/** Exactly on the grid, each note keeping its length. */
export const DEFAULT_GRID_MOVE: GridMove = { strength: 1, swing: 0, ends: false };

/** Where notes started and how long they were, by id. */
export type NoteTimes = ReadonlyMap<string, Pick<Note, 'start' | 'length'>>;

/** Where these notes are now, or every note without `ids`. */
export function timesOf(notes: readonly Note[], ids: readonly string[] | null): NoteTimes {
  const wanted = ids && new Set(ids);
  return new Map(notes.flatMap(({ id, start, length }) => (!wanted || wanted.has(id) ? [[id, { start, length }] as const] : [])));
}

/** The notes with every one in `from` back at the time it was. The rest, and any added since, stay as they are. */
export function backInTime(notes: readonly Note[], from: NoteTimes): Note[] {
  return sortNotes(
    notes.map((n) => {
      const was = from.get(n.id);
      return was && (was.start !== n.start || was.length !== n.length) ? { ...n, start: was.start, length: was.length } : n;
    }),
  );
}

/** The notes in `from` moved onto the song's `grid` from where they were, whatever an earlier turn did to them. The song is one with a tempo (`entrySong`). */
export function ontoGrid(notes: readonly Note[], from: NoteTimes, move: GridMove, grid: number, song: Pick<Song, 'bpm' | 'beatsPerBar' | 'beatUnit' | 'barOne'>): Note[] {
  return quantizeNotes(backInTime(notes, from), { bpm: song.bpm ?? 0, unit: beatUnitOf(song), grid, swing: move.swing, strength: move.strength, ends: move.ends, origin: barOneOf(song), ids: [...from.keys()] });
}

/** Moved less than this, in seconds, and where a note was isn't drawn: its outline would sit under it. */
const SEEN_FROM = MIN_NOTE_LENGTH / 2;

/** The notes that moved far enough to see, where they were. */
export function placesLeft(notes: readonly Note[], from: NoteTimes): Note[] {
  return notes.flatMap((n) => {
    const was = from.get(n.id);
    return was && Math.max(Math.abs(was.start - n.start), Math.abs(was.start + was.length - n.start - n.length)) > SEEN_FROM ? [{ ...n, ...was }] : [];
  });
}

const percent = (v: number) => `${Math.round(v * 100)}%`;
const whole = (v: number) => Math.round(v * 100) / 100;

/** Strength and Swing as knobs. A grid that can't swing (a beat, a triplet) has its Swing knob off (`swingApplies`). */
export function gridMoveControls(move: GridMove, grid: number): EffectControls<GridMove> {
  const swings = swingApplies(grid);
  return {
    knobs: [
      { id: 'strength', label: 'Strength', value: move.strength, min: 0, max: 1, from: 0, shown: percent, typed: 'percent', set: (v) => ({ ...move, strength: whole(v) }), reset: () => ({ ...move, strength: DEFAULT_GRID_MOVE.strength }) },
      { id: 'swing', label: 'Swing', value: swings ? move.swing : 0, min: 0, max: MOST_SWING, from: 0, shown: swingLabel, typed: 'percent', off: !swings, set: (v) => ({ ...move, swing: whole(v) }), reset: () => ({ ...move, swing: DEFAULT_GRID_MOVE.swing }) },
    ],
    choices: [],
  };
}
