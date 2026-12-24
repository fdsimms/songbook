import type { Library } from '../../src/core/library';
import { isStoredId } from '../../src/core/storedNames';
import type { Song } from '../../src/core/types';

/** How the MCP's tools reach a file: ids checked before they go into a path, and saves made against the version they were made from. */

export const str = (v: unknown) => (typeof v === 'string' ? v : undefined);

/**
 * A song's id, checked before it's used: the id is the name of the song's folder, so it goes straight
 * into a path, and one with a "/" or ".." in it would read or write outside the songs folder. Ids the
 * app makes are letters and digits (src/core/id.ts).
 */
export function songId(id: unknown): string {
  const text = String(id ?? '');
  if (!isStoredId(text)) throw new Error(`"${text}" is not a song id. list_songs shows the ids.`);
  return text;
}

/**
 * A scrap's id, checked the same way. A recording dropped into the Scraps folder by hand is listed under
 * its file name, which can have spaces in it, so this only refuses what would leave the folder.
 */
export function scrapId(id: unknown): string {
  const text = String(id ?? '');
  if (!text || text.startsWith('.') || /[/\\]/.test(text)) throw new Error(`"${text}" is not a scrap id. list_scraps shows the ids.`);
  return text;
}

export async function loadOrThrow(library: Library, id: unknown): Promise<Song> {
  const song = await library.loadSong(songId(id));
  if (!song) throw new Error(`There is no song with the id ${String(id)}. list_songs shows the ids.`);
  return song;
}

/**
 * What a tool that lists things adds when some of them couldn't be read, so an agent never takes the list for
 * all there is. A folder renamed or copied in Finder is put right by the app when it lists songs; a tool that
 * only reads leaves it be.
 */
export function unread(count: number, thing: 'song' | 'scrap' | 'setlist' | 'album'): { unreadable?: number; note?: string } {
  if (count === 0) return {};
  const why = thing === 'song' ? 'still downloading from iCloud, damaged, or in a folder renamed in Finder, which opening Tinpan puts right' : 'still downloading from iCloud, or damaged';
  return { unreadable: count, note: `${count} ${thing} ${count === 1 ? 'file' : 'files'} couldn't be read (${why}).` };
}

/** Saves the change against the version it was made from, so a recording made on the phone meanwhile is merged, not lost. */
export async function change(library: Library, id: unknown, edit: (song: Song) => Song): Promise<Song> {
  const base = await loadOrThrow(library, id);
  return library.saveSong(edit(base), base);
}
