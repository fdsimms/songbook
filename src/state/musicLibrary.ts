import { MusicLibrary } from '../../modules/music-library';
import { SongAudio } from '../../modules/song-audio';
import { asReference } from '../core/cover';
import type { Take } from '../core/types';
import type { Storage } from './storage';

/** Whether this build can pick from the music library (not the web preview). */
export const canPickFromMusicLibrary = !!MusicLibrary && !!SongAudio;

/**
 * Shows the music library's picker and moves the chosen song into the song as a reference take
 * (src/core/cover.ts), named after the song. Null when the picker is closed without a choice. The
 * caller adds the take to the song.
 */
export async function pickReference(storage: Storage, songId: string, now: Date): Promise<Take | null> {
  if (!MusicLibrary || !SongAudio) throw new Error('Adding from the music library works in the iPhone and Mac app.');
  const picked = await MusicLibrary.pickSong();
  if (!picked) return null;
  const duration = await SongAudio.duration(picked.path);
  const name = picked.title.trim() || 'Original recording';
  return asReference(await storage.library.importRecording(songId, picked.path, duration, name, now));
}
