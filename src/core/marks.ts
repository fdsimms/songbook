import { newId } from './id';
import type { PassPiece } from './loop';
import { withStretchedFollowing } from './stretchedTakes';
import type { Clip, Song, Take, TakeMark } from './types';

/**
 * Marks on a take: a moment worth coming back to ("great line", "flat here"), made while the take
 * records or plays, shown on its waveform in Takes and on its clips in Layers.
 */

function touched(song: Song, now: Date): Song {
  return { ...song, updatedAt: now.toISOString() };
}

function withMarks(take: Take, marks: TakeMark[]): Take {
  const { marks: _old, ...rest } = take;
  return marks.length > 0 ? { ...rest, marks: [...marks].sort((a, b) => a.at - b.at) } : rest;
}

function onTake(song: Song, takeId: string, fn: (marks: TakeMark[], take: Take) => TakeMark[], now: Date): Song {
  return touched({ ...song, takes: withStretchedFollowing(song.takes.map((t) => (t.id === takeId ? withMarks(t, fn(t.marks ?? [], t)) : t)), takeId) }, now);
}

/** How far before the tap a moment marked while recording is put, in seconds: you tap after hearing the moment. */
export const MARK_BACK_CHOICES = [0, 2, 5] as const;
export const DEFAULT_MARK_BACK = 2;

/** The run time a moment tapped at `position` is marked at: `backUp` seconds earlier, never before the start. */
export function markTime(position: number, backUp: number): number {
  return Math.max(0, position - Math.max(0, backUp));
}

/** A new mark `at` seconds into the take, kept inside it. */
export function newMark(at: number, now: Date, text = ''): TakeMark {
  return { id: newId(now), at: Math.max(0, at), text };
}

export function addMark(song: Song, takeId: string, mark: TakeMark, now: Date): Song {
  return onTake(song, takeId, (marks, take) => [...marks, { ...mark, at: Math.min(Math.max(0, mark.at), take.duration) }], now);
}

export function editMark(song: Song, takeId: string, markId: string, text: string, now: Date): Song {
  return onTake(song, takeId, (marks) => marks.map((m) => (m.id === markId ? { ...m, text } : m)), now);
}

export function removeMark(song: Song, takeId: string, markId: string, now: Date): Song {
  return onTake(song, takeId, (marks) => marks.filter((m) => m.id !== markId), now);
}

/** The take's marks that fall inside a clip, each with where it is on the song's timeline. */
export function marksInClip(clip: Clip, take: Take | undefined): { mark: TakeMark; time: number }[] {
  if (!take?.marks) return [];
  return take.marks.filter((m) => m.at >= clip.offset && m.at <= clip.offset + clip.length).map((m) => ({ mark: m, time: clip.start + (m.at - clip.offset) }));
}

/**
 * Where moments marked while recording fall in the recorded file. `times` are run times (what the
 * engine's position said when Mark was tapped); `performedAt` is the run time the file's first sample
 * was sung (its arrival less the recording delay, as `placeRecording` works it out). Kept inside the file.
 */
export function marksInFile(times: readonly number[], performedAt: number, duration: number): number[] {
  return times.map((t) => Math.min(duration, Math.max(0, t - performedAt)));
}

/** Which pass (by index in `pieces`) each file time falls in, and how far into that pass's take. */
export function marksInPasses(fileTimes: readonly number[], pieces: readonly PassPiece[]): { piece: number; at: number }[] {
  const out: { piece: number; at: number }[] = [];
  for (const f of fileTimes) {
    const i = pieces.findIndex((p, n) => f >= p.from && (f < p.from + p.length || n === pieces.length - 1));
    if (i >= 0) out.push({ piece: i, at: Math.min(pieces[i].length, f - pieces[i].from) });
  }
  return out;
}
