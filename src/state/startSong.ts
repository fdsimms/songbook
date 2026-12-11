import { newSong, UNTITLED } from '../core/song';
import type { Song } from '../core/types';
import type { Storage } from './storage';

/** Makes and saves a new, untitled song: New song on the song list, and its ⌘N. */
export async function createSong(storage: Storage, now = new Date()): Promise<Song> {
  return storage.library.saveSong(newSong(UNTITLED, now), null);
}
