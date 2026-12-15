import { mergeSong } from './merge';
import type { Song } from './types';

/**
 * Undo and redo for edits to a song: moving, trimming or splitting a clip, a track's level, typing
 * lyrics, a section's edges. Each step keeps the song before and after the edit.
 *
 * Undoing doesn't put the whole song back to `before`: that would also throw away whatever happened
 * since (a take recorded, a change the other device saved, a later edit already undone). It reverses
 * only what the step changed, with the same three-way merge a save uses (src/core/merge.ts): `after`
 * is the base, `before` is "ours", and the song as it is now is "theirs", so the fields and items the
 * step changed go back and everything else stays as it is now. Redo is the same the other way round.
 *
 * Recordings never become steps (useSong's `history: false`): a take's file is on disk, and undo
 * taking the take out of the list would leave the recording behind as a stray.
 */

export interface Step {
  before: Song;
  after: Song;
  /** What the edit touched (`touches`), so a run of the same edit is one step. */
  touches: string;
  /** When the edit was made (ms), for running edits together. */
  at: number;
}

export interface History {
  undo: Step[];
  redo: Step[];
}

export const EMPTY_HISTORY: History = { undo: [], redo: [] };

/** Edits to the same thing this close together are one step: typing a line, nudging a clip. */
export const RUN_TOGETHER_MS = 1500;
const MOST_STEPS = 100;

const LISTS = ['takes', 'tracks', 'sections', 'alternates', 'rhymeOverrides', 'recall', 'deletedTakes', 'workOn'] as const;

/**
 * What an edit changed, as a short key: the song's own fields that differ, and for its lists the ids
 * of the items that differ ("lyrics", "tracks:abc"). Two edits with the same key are the same kind of
 * edit to the same thing.
 */
export function touches(before: Song, after: Song): string {
  const out: string[] = [];
  const keys = new Set([...Object.keys(before), ...Object.keys(after)]) as Set<keyof Song>;
  for (const key of keys) {
    if (key === 'updatedAt') continue;
    if ((LISTS as readonly string[]).includes(key)) {
      const a = (before[key] ?? []) as { id: string }[];
      const b = (after[key] ?? []) as { id: string }[];
      const byId = new Map(a.map((x) => [x.id, JSON.stringify(x)]));
      const ids = new Set<string>();
      for (const x of b) if (byId.get(x.id) !== JSON.stringify(x)) ids.add(x.id);
      for (const x of a) if (!b.some((y) => y.id === x.id)) ids.add(x.id);
      for (const id of [...ids].sort()) out.push(`${key}:${id}`);
    } else if (JSON.stringify(before[key]) !== JSON.stringify(after[key])) {
      out.push(key);
    }
  }
  return out.sort().join(' ');
}

/** Adds an edit. A new edit clears what could be redone. */
export function recordEdit(h: History, before: Song, after: Song, at: number): History {
  const key = touches(before, after);
  if (!key) return h;
  const last = h.undo[h.undo.length - 1];
  // Typing more of the same line extends the step rather than adding one per letter.
  if (last && last.touches === key && at - last.at < RUN_TOGETHER_MS && last.after.updatedAt === before.updatedAt) {
    return { undo: [...h.undo.slice(0, -1), { ...last, after, at }], redo: [] };
  }
  return { undo: [...h.undo, { before, after, touches: key, at }].slice(-MOST_STEPS), redo: [] };
}

/** Reverses what going from `from` to `to` changed, applied to `current` (see the top of this file). */
function reverse(from: Song, to: Song, current: Song, now: Date): Song {
  return { ...mergeSong(from, to, current), updatedAt: now.toISOString() };
}

/** Undoes the latest step. Null when there's nothing to undo. */
export function undo(h: History, current: Song, now: Date): { history: History; song: Song } | null {
  const step = h.undo[h.undo.length - 1];
  if (!step) return null;
  const song = reverse(step.after, step.before, current, now);
  return { song, history: { undo: h.undo.slice(0, -1), redo: [...h.redo, { ...step, at: 0 }] } };
}

/** Redoes the step undone last. Null when there's nothing to redo. */
export function redo(h: History, current: Song, now: Date): { history: History; song: Song } | null {
  const step = h.redo[h.redo.length - 1];
  if (!step) return null;
  const song = reverse(step.before, step.after, current, now);
  // `at` 0 so an edit made straight after a redo never runs into it.
  return { song, history: { undo: [...h.undo, { ...step, at: 0 }], redo: h.redo.slice(0, -1) } };
}
