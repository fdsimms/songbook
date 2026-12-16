import { newId } from './id';
import { LYRICS_FOLDER } from './lyricsHistory';

/**
 * Versions of a song's lyrics the person saved under a name ("Before rewriting verse 2"), to compare
 * with and restore. Unlike the copies kept each day (src/core/lyricsHistory.ts) they're kept until the
 * person deletes one: never thinned, and never counted toward `MOST_VERSIONS`.
 *
 * Each is its own file in a folder of its own (`lyrics/saved/<id>.json`), written once and never edited,
 * so iCloud Drive syncs them like any file and `mergeSong` needs no knowledge of them. A folder of their
 * own because the day copies' thinning lists `lyrics/` and removes what it doesn't keep: a build that
 * knows nothing of saved versions sees only a folder there, never a file to thin.
 *
 * Nothing here writes a word: a saved version is only ever lyrics the person wrote.
 */

export interface SavedLyrics {
  /** From `newId`, and its file's name. */
  id: string;
  /** What the person called it. */
  name: string;
  /** When it was saved. */
  savedAt: string;
  lyrics: string;
}

/** The folder in a song's folder holding them. */
export const SAVED_LYRICS_FOLDER = `${LYRICS_FOLDER}/saved`;

/** The longest name kept; a longer one is cut. */
export const SAVED_NAME_MAX = 80;

export function savedLyricsFile(id: string): string {
  return `${SAVED_LYRICS_FOLDER}/${id}.json`;
}

/** A new saved version of `lyrics`. A blank name is "Saved" and the day ("Saved Dec 16"), so saving never waits on naming. */
export function newSavedLyrics(name: string, lyrics: string, now: Date): SavedLyrics {
  const named = name.trim().replace(/\s+/g, ' ').slice(0, SAVED_NAME_MAX).trim();
  return { id: newId(now), name: named || `Saved ${now.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}`, savedAt: now.toISOString(), lyrics };
}

export function serializeSaved(v: SavedLyrics): string {
  return JSON.stringify(v, null, 2) + '\n';
}

/** A saved version read back from its file, or null when the file isn't one (damaged, or something else). */
export function parseSaved(text: string): SavedLyrics | null {
  try {
    const v = JSON.parse(text) as Partial<SavedLyrics> | null;
    if (!v || typeof v.id !== 'string' || !/^[0-9a-z]+$/.test(v.id) || typeof v.lyrics !== 'string') return null;
    const savedAt = typeof v.savedAt === 'string' ? v.savedAt : '';
    return { id: v.id, name: typeof v.name === 'string' && v.name.trim() ? v.name.trim() : 'Saved lyrics', savedAt, lyrics: v.lyrics };
  } catch {
    return null;
  }
}

/** Newest first. */
export function newestSavedFirst(saved: readonly SavedLyrics[]): SavedLyrics[] {
  return [...saved].sort((a, b) => (a.savedAt < b.savedAt ? 1 : a.savedAt > b.savedAt ? -1 : a.id < b.id ? 1 : -1));
}
