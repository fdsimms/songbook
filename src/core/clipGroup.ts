import { laidOver } from './overlap';
import type { Clip, Song } from './types';

/**
 * Several clips picked on the Tracks tab (Select), to copy, delete or move together. A clip on a Drums or
 * note track is made from its beats or notes, so it can't be picked: a tap on one opens its track.
 */

/** Whether a clip can be picked with others: it's there, and its track holds recordings. */
export function canPickClip(song: Song, clipId: string): boolean {
  const track = song.tracks.find((t) => t.clips.some((c) => c.id === clipId));
  return !!track && !track.drums && !track.notes;
}

/** `ids` with `id` added, or taken out if it was there. */
export function togglePicked(ids: readonly string[], id: string): string[] {
  return ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id];
}

/** The picked clips the song still has, in the order the song keeps them (an undo or the other device can take one away). */
export function pickedClips(song: Song, ids: readonly string[]): Clip[] {
  const wanted = new Set(ids);
  return song.tracks.flatMap((t) => t.clips.filter((c) => wanted.has(c.id)));
}

/** How far the picked clips can move by `by` seconds: never so far left that the earliest starts before 0, so their gaps hold. */
export function groupShift(clips: readonly Pick<Clip, 'start'>[], by: number): number {
  if (clips.length === 0) return 0;
  const earliest = Math.min(...clips.map((c) => c.start));
  return Math.max(by, -earliest);
}

/**
 * The picked clips moved together by `by` seconds (held by `groupShift`), each on its own track, and laid
 * over whatever they land on there (`laidOver`; `makeId` names a clip split in two under one).
 */
export function moveClips(song: Song, ids: readonly string[], by: number, makeId: () => string, now: Date): Song {
  const shift = groupShift(pickedClips(song, ids), by);
  if (shift === 0) return song;
  const wanted = new Set(ids);
  const moved = {
    ...song,
    updatedAt: now.toISOString(),
    tracks: song.tracks.map((t) => (t.clips.some((c) => wanted.has(c.id)) ? { ...t, clips: t.clips.map((c) => (wanted.has(c.id) ? { ...c, start: c.start + shift } : c)) } : t)),
  };
  return laidOver(moved, ids, makeId);
}

/**
 * A copy of each picked clip, all of them right after the last one ends, with the same gaps between them
 * and each on its own clip's track: three clips in a row come out as the same three again after them.
 * Returns the copies' ids, which become the picked clips, so Copy again makes another run. The copies are
 * laid over whatever was already there (`laidOver`).
 */
export function copyClips(song: Song, ids: readonly string[], makeId: () => string, now: Date): { song: Song; ids: string[] } {
  const clips = pickedClips(song, ids);
  if (clips.length === 0) return { song, ids: [] };
  const start = Math.min(...clips.map((c) => c.start));
  const end = Math.max(...clips.map((c) => c.start + c.length));
  const by = end - start;
  const copies = new Map(clips.map((c) => [c.id, { ...c, id: makeId(), start: c.start + by }]));
  const made = clips.map((c) => copies.get(c.id)!.id);
  const copied = {
    ...song,
    updatedAt: now.toISOString(),
    tracks: song.tracks.map((t) => (t.clips.some((c) => copies.has(c.id)) ? { ...t, clips: t.clips.flatMap((c) => { const copy = copies.get(c.id); return copy ? [c, copy] : [c]; }) } : t)),
  };
  return { song: laidOver(copied, made, makeId), ids: made };
}

/** The song without the picked clips. */
export function deleteClips(song: Song, ids: readonly string[], now: Date): Song {
  const wanted = new Set(ids);
  if (!song.tracks.some((t) => t.clips.some((c) => wanted.has(c.id)))) return song;
  return { ...song, updatedAt: now.toISOString(), tracks: song.tracks.map((t) => (t.clips.some((c) => wanted.has(c.id)) ? { ...t, clips: t.clips.filter((c) => !wanted.has(c.id)) } : t)) };
}
