import { MIN_CLIP, trimEnd } from './timeline';
import type { Clip, Song, Take, Track } from './types';

/**
 * The clips of a Drums or note track: windows onto the one sound the track's beats or notes make
 * (src/core/drums.ts, src/core/noteSound.ts), which starts at the song's start. A window at `start`
 * plays the sound from `offset === start`, so a clip can be moved, trimmed, split and deleted like any
 * other and the sound under it stays lined up with the song's bars. The sound is made again whenever
 * the beats or notes change, and the windows are kept (`rebindMade`).
 */

const EPS = 1e-6;

/** Whether a track's clips are windows onto a made sound. */
export function isMadeTrack(track: Pick<Track, 'drums' | 'notes'>): boolean {
  return !!track.drums || !!track.notes;
}

/**
 * How much of the track's made sound the song plays: from the sound's start to the end of the song's bars and their ring-out,
 * which is the furthest a window can reach. A sound made before `Take.played` is the whole of its one clip.
 */
export function playedOf(song: Pick<Song, 'takes'>, track: Pick<Track, 'clips'>): number | null {
  const last = [...track.clips].sort((a, b) => a.start - b.start).at(-1);
  if (!last) return null;
  const take = song.takes.find((t) => t.id === last.takeId);
  if (take?.played !== undefined) return take.played;
  return track.clips.length === 1 && last.start === 0 ? last.length : (take?.duration ?? null);
}

/** The clip moved by `by` seconds, still a window onto the sound: within the sound's `played` seconds, and playing it from where it now starts. */
export function moveMade(clip: Clip, by: number, played: number): Clip {
  const start = Math.max(0, Math.min(played - clip.length, clip.start + by));
  return { ...clip, start, offset: start };
}

/** Whether `track` plays the sound `takeId` as it is: every clip a window onto it, none past its `played` seconds. */
export function madePlaced(song: Pick<Song, 'takes'>, track: Pick<Track, 'clips'>, takeId: string, played: number): boolean {
  return (
    track.clips.length > 0 &&
    song.takes.some((t) => t.id === takeId) &&
    track.clips.every((c) => c.takeId === takeId && Math.abs(c.offset - c.start) < EPS && c.start + c.length <= played + EPS)
  );
}

/**
 * The track's clips once its sound is the take `takeId`, `played` seconds long: each window kept where it is
 * and playing the new sound, cut short where the sound no longer reaches. A last window that reached the end of
 * the old sound reaches the end of the new one, so drums made for a song that gains a bar still play under it.
 * A track with no windows (or none left) plays the whole of it.
 */
export function rebindMade(song: Pick<Song, 'takes'>, track: Pick<Track, 'clips'>, takeId: string, played: number): Clip[] {
  const whole: Clip = { id: `${takeId}-clip`, takeId, start: 0, offset: 0, length: played };
  const was = playedOf(song, track);
  if (was === null) return [whole];
  const last = [...track.clips].sort((a, b) => a.start - b.start).at(-1)!;
  const kept: Clip[] = [];
  for (const clip of track.clips) {
    const reachedEnd = clip === last && clip.start + clip.length >= was - EPS;
    const length = (reachedEnd ? played : Math.min(played, clip.start + clip.length)) - clip.start;
    if (length < MIN_CLIP) continue;
    // trimEnd sets the length and fits the fades to it.
    kept.push(trimEnd({ ...clip, takeId, offset: clip.start }, { duration: Infinity }, length - clip.length));
  }
  return kept.length > 0 ? kept : [whole];
}

/** The made take `id`, `duration` seconds long with `played` of it played, as the song keeps it. */
export function madeTake(id: string, file: string, name: string, duration: number, played: number, now: Date): Take {
  return { id, file, name, duration, played, recordedAt: now.toISOString(), starred: false, note: '', made: true };
}
