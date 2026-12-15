import { newSong } from '../core/song';
import { randomSongName } from '../core/songNames';
import type { Song } from '../core/types';
import type { Storage } from './storage';

/**
 * Makes and saves a new song: New song on the song list, and its ⌘N. It starts with a random
 * three-word name (`randomSongName`) so songs without a real title yet are easy to tell apart.
 */
export async function createSong(storage: Storage, now = new Date()): Promise<Song> {
  return storage.library.saveSong(newSong(randomSongName(), now), null);
}
