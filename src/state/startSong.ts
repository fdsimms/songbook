import { ideaTitle, newSong } from '../core/song';
import type { Song } from '../core/types';
import type { Storage } from './storage';

/**
 * Makes and saves a new song: a plain one ("Untitled song"), or a quick idea titled with today's date
 * that opens recording straight away. The song list's two buttons, its ⌘N and ⌘R, and "Record an idea"
 * from outside the app (src/state/useRecordRequests.ts) all come here.
 */
export async function createSong(storage: Storage, kind: 'new' | 'idea', now = new Date()): Promise<Song> {
  return storage.library.saveSong(newSong(kind === 'idea' ? ideaTitle(now) : 'Untitled song', now), null);
}
