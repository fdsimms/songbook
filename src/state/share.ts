import { Share } from 'react-native';
import { SongAudio } from '../../modules/song-audio';
import { exportFileName } from '../core/song';
import { songSegments, withFades } from '../core/loop';
import { mixLength, mixOf, scheduleOf, songLength } from '../core/timeline';
import type { Song, Take } from '../core/types';
import type { Storage } from './storage';

/**
 * Sending recordings out of the app with the share sheet: a whole song mixed down to one file, or a
 * single take as it was recorded.
 */

/** A file:// URL for the share sheet. Paths in iCloud Drive have spaces and tildes in them. */
export function fileUrl(path: string): string {
  return 'file://' + encodeURI(path);
}

export type ShareResult = { ok: true } | { ok: false; reason: string };

/** Mixes the song as it sounds now (mute and solo included) and opens the share sheet with it. */
export async function shareMix(song: Song, storage: Storage): Promise<ShareResult> {
  const engine = SongAudio;
  if (!engine) return { ok: false, reason: 'Sharing a mix works in the iPhone and Mac app.' };
  const length = songLength(song);
  if (length <= 0) return { ok: false, reason: 'There are no layers to mix yet. Record one, or add a take to Layers.' };
  const schedule = scheduleOf(song);
  const clips = schedule.map((c) => ({ ...c, path: storage.library.path(song.id, c.file) }));
  for (const path of new Set(clips.map((c) => c.path))) await storage.ensureDownloaded(path);
  // Past the last clip by as long as reverb and echo ring on.
  const path = await engine.export(clips, mixOf(song), mixLength(song), exportFileName(song.title), withFades(songSegments(schedule), schedule));
  await Share.share({ url: fileUrl(path), title: song.title });
  return { ok: true };
}

export async function shareTake(song: Song, take: Take, storage: Storage): Promise<void> {
  const path = storage.library.path(song.id, take.file);
  await storage.ensureDownloaded(path);
  await Share.share({ url: fileUrl(path), title: take.name });
}
