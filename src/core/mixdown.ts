import { newId } from './id';
import { mixLength, mixOf, scheduleOf, type MixEntry, type ScheduledClip } from './timeline';
import type { Song, Take, Track } from './types';

/**
 * Mixing tracks down: how loud Share mix comes out, and merging several tracks into one take. The
 * engine (modules/song-audio `export`, `measureMix`) only renders what's worked out here.
 */

/** Where a leveled mix's loudest moment lands: about 1 dB under the most a file can hold. */
export const LEVEL_TARGET = 0.89;
/** The most a quiet mix is raised (about 18 dB), so a near-silent one doesn't become all hiss. */
export const MOST_GAIN = 8;

/**
 * How much to scale a mix whose loudest sample is `peak` so it comes out at a usual level: a quiet one
 * raised to `LEVEL_TARGET`, one that would clip brought down to it, and one already close left alone.
 */
export function levelGain(peak: number): number {
  if (!(peak > 0)) return 1;
  if (peak < LEVEL_TARGET) return Math.min(MOST_GAIN, LEVEL_TARGET / peak);
  if (peak > 1) return LEVEL_TARGET / peak;
  return 1;
}

/** How much to scale a merge whose loudest sample is `peak`: only down, and only when it would clip. */
export function mergeGain(peak: number): number {
  return peak > 1 ? 0.99 / peak : 1;
}

/** What merging some tracks mixes: those tracks alone, from where their first clip starts. */
export interface MergePlan {
  schedule: ScheduledClip[];
  mix: MixEntry[];
  /** Where on the timeline the merged take begins. */
  start: number;
  /** How long the mix runs, with any reverb or echo ringing on at the end. */
  length: number;
}

/**
 * The mix of just `trackIds`, each at its own volume, pan and effects whatever mute and solo say (they
 * were chosen to be merged), shifted so the first clip starts at 0. Null when they have no clips.
 */
export function mergePlan(song: Song, trackIds: readonly string[]): MergePlan | null {
  const chosen = song.tracks.filter((t) => trackIds.includes(t.id) && t.clips.length > 0 && !t.reference);
  if (chosen.length === 0) return null;
  const start = Math.min(...chosen.flatMap((t) => t.clips.map((c) => c.start)));
  const alone: Song = {
    ...song,
    tracks: chosen.map((t) => ({ ...t, muted: false, solo: false, clips: t.clips.map((c) => ({ ...c, start: c.start - start })) })),
  };
  const length = mixLength(alone);
  if (length <= 0) return null;
  return { schedule: scheduleOf(alone), mix: mixOf(alone), start, length };
}

/** The name a merge of these tracks gets: their names joined, or a plain one past three. */
export function mergedName(tracks: readonly Pick<Track, 'name'>[]): string {
  return tracks.length > 0 && tracks.length <= 3 ? tracks.map((t) => t.name).join(' + ') : 'Merged tracks';
}

/**
 * Puts a merge in the song: `take` (the mixed file, already moved in) on a new track after the last of
 * the merged ones, starting at `start`, with the merged tracks muted rather than removed, so going back
 * is a matter of unmuting. A soloed track's solo moves to the new one, which would otherwise be silent.
 */
export function addMerge(song: Song, trackIds: readonly string[], take: Take, start: number, now: Date): Song {
  const merged = song.tracks.filter((t) => trackIds.includes(t.id));
  if (merged.length === 0) return song;
  const track: Track = {
    id: newId(now),
    name: take.name,
    volume: 1,
    pan: 0,
    muted: false,
    solo: merged.some((t) => t.solo),
    clips: [{ id: newId(now), takeId: take.id, start, offset: 0, length: take.duration }],
  };
  const last = Math.max(...merged.map((t) => song.tracks.indexOf(t)));
  const tracks = song.tracks.map((t) => (trackIds.includes(t.id) ? { ...t, muted: true, solo: false } : t));
  tracks.splice(last + 1, 0, track);
  return { ...song, takes: [...song.takes, take], tracks, updatedAt: now.toISOString() };
}
