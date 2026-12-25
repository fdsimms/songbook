import { newTrack } from './song';
import { stretchedFrom } from './stretchedTakes';
import type { DeletedTake, Song } from './types';

/**
 * Deleting a take puts it in the song's Recently Deleted for `TRASH_DAYS`, the way a deleted song goes
 * to Recently Deleted in Settings: nothing that went through the microphone is lost to one tap. The
 * take leaves the list and its clips leave Layers, but the song remembers both (`Song.deletedTakes`)
 * and its audio file moves to the song's `deleted/` folder, out of `audio/` so it isn't offered back as
 * a stray recording. Putting it back returns the take and its clips where they were. A clip stretched from it
 * (src/core/stretch.ts) goes and comes back with it, its sound's file staying where it is.
 *
 * The song is saved first and the file moved after, so a failed move leaves the file in `audio/`,
 * where `trashedFile` and `Library.strayRecordings` still account for it.
 */

export const TRASH_DAYS = 30;
const DAY = 24 * 60 * 60 * 1000;

function touched(song: Song, now: Date): Song {
  return { ...song, updatedAt: now.toISOString() };
}

/** Where a deleted take's file waits, relative to the song's folder: `deleted/<its file name>`. */
export function trashedFile(file: string): string {
  return `deleted/${file.split('/').pop()}`;
}

function withDeleted(song: Song, deleted: DeletedTake[]): Song {
  const { deletedTakes: _old, ...rest } = song;
  return deleted.length > 0 ? { ...rest, deletedTakes: deleted } : rest;
}

/** Takes the take out of the song (and its clips out of every track) and keeps it in `deletedTakes`. */
export function deleteTake(song: Song, takeId: string, now: Date): Song {
  const take = song.takes.find((t) => t.id === takeId);
  if (!take) return song;
  const stretched = stretchedFrom(song.takes, takeId);
  const gone = new Set([takeId, ...stretched.map((t) => t.id)]);
  const clips = song.tracks.flatMap((tr) => tr.clips.filter((c) => gone.has(c.takeId)).map((clip) => ({ trackId: tr.id, trackName: tr.name, clip })));
  const played = stretched.filter((t) => clips.some((c) => c.clip.takeId === t.id));
  const entry: DeletedTake = { id: take.id, take, clips, ...(played.length > 0 ? { stretched: played } : {}), deletedAt: now.toISOString() };
  const next: Song = {
    ...song,
    takes: song.takes.filter((t) => !gone.has(t.id)),
    tracks: song.tracks.map((tr) => ({ ...tr, clips: tr.clips.filter((c) => !gone.has(c.takeId)) })),
  };
  return touched(withDeleted(next, [...(song.deletedTakes ?? []).filter((d) => d.id !== takeId), entry]), now);
}

/** Several takes at once, as the Takes list's selection deletes them: each goes to Recently Deleted as `deleteTake` would send it. */
export function deleteTakes(song: Song, takeIds: readonly string[], now: Date): Song {
  return takeIds.reduce((acc, id) => deleteTake(acc, id, now), song);
}

/**
 * Puts a deleted take back, with its clips on the tracks they were on. A clip whose track has since
 * been deleted goes on a new track with that track's name, so the arrangement comes back as it was.
 */
export function restoreTake(song: Song, takeId: string, now: Date): Song {
  const entry = song.deletedTakes?.find((d) => d.id === takeId);
  if (!entry) return song;
  let tracks = song.tracks;
  const madeFor = new Map<string, string>();
  for (const { trackId, trackName, clip } of entry.clips) {
    let id = tracks.some((t) => t.id === trackId) ? trackId : madeFor.get(trackId);
    if (!id) {
      const track = newTrack(trackName, now);
      tracks = [...tracks, track];
      madeFor.set(trackId, track.id);
      id = track.id;
    }
    tracks = tracks.map((t) => (t.id === id ? { ...t, clips: [...t.clips.filter((c) => c.id !== clip.id), clip] } : t));
  }
  const takes = [...song.takes, ...[entry.take, ...(entry.stretched ?? [])].filter((back) => !song.takes.some((t) => t.id === back.id))];
  return touched(withDeleted({ ...song, takes, tracks }, (song.deletedTakes ?? []).filter((d) => d.id !== takeId)), now);
}

/** Deleted takes older than `TRASH_DAYS`, whose files can go for good. */
export function expiredTakes(song: Song, now: Date): DeletedTake[] {
  return (song.deletedTakes ?? []).filter((d) => now.getTime() - new Date(d.deletedAt).getTime() > TRASH_DAYS * DAY);
}

/** Forgets these deleted takes. The caller removes their files once this is saved. */
export function forgetDeleted(song: Song, takeIds: readonly string[], now: Date): Song {
  if (takeIds.length === 0) return song;
  const ids = new Set(takeIds);
  return touched(withDeleted(song, (song.deletedTakes ?? []).filter((d) => !ids.has(d.id))), now);
}

/** How many days a deleted take has left before it goes for good, at least 0. */
export function daysLeft(deletedAt: string, now: Date): number {
  return Math.max(0, TRASH_DAYS - Math.floor((now.getTime() - new Date(deletedAt).getTime()) / DAY));
}
