import { newId } from './id';
import { liveSongs, mergeOrder, moveItem } from './order';
import type { Setlist, SongSummary } from './types';

/**
 * Setlists: songs in the order they'll be played, for rehearsing and for the performance view. Each is
 * a small JSON file in the songs folder's `Setlists` folder, so it syncs with the songs.
 */

export const SETLISTS = 'Setlists';

export function newSetlist(name: string, now: Date): Setlist {
  const at = now.toISOString();
  return { version: 1, id: newId(now), name, songIds: [], notes: '', createdAt: at, updatedAt: at };
}

/** "Setlist 1", "Setlist 2"... one past the highest number already used. */
export function nextSetlistName(setlists: readonly Pick<Setlist, 'name'>[]): string {
  let highest = 0;
  for (const s of setlists) {
    const m = /^Setlist (\d+)$/.exec(s.name);
    if (m) highest = Math.max(highest, Number(m[1]));
  }
  return `Setlist ${Math.max(highest, setlists.length) + 1}`;
}

function touched(setlist: Setlist, now: Date): Setlist {
  return { ...setlist, updatedAt: now.toISOString() };
}

export function renameSetlist(setlist: Setlist, name: string, now: Date): Setlist {
  return touched({ ...setlist, name }, now);
}

export function setSetlistNotes(setlist: Setlist, notes: string, now: Date): Setlist {
  return touched({ ...setlist, notes }, now);
}

export function addToSetlist(setlist: Setlist, songId: string, now: Date): Setlist {
  return touched({ ...setlist, songIds: [...setlist.songIds, songId] }, now);
}

export function removeFromSetlist(setlist: Setlist, index: number, now: Date): Setlist {
  if (index < 0 || index >= setlist.songIds.length) return setlist;
  return touched({ ...setlist, songIds: setlist.songIds.filter((_, i) => i !== index) }, now);
}

/** Moves the song at `from` to `to` (both positions in the list as it is). */
export function moveInSetlist(setlist: Setlist, from: number, to: number, now: Date): Setlist {
  const ids = moveItem(setlist.songIds, from, to);
  return ids === setlist.songIds ? setlist : touched({ ...setlist, songIds: [...ids] }, now);
}

/** The songs of a setlist that are still there, in order, each with its position in `songIds`. */
export function setlistSongs(setlist: Setlist, songs: readonly SongSummary[]): { index: number; song: SongSummary }[] {
  return liveSongs(setlist.songIds, songs);
}

/** Where `index` is among the songs still there, and the positions before and after it. */
export function setlistStep(setlist: Setlist, index: number, songs: readonly SongSummary[]): { previous: number | null; next: number | null; place: number; count: number } {
  const live = setlistSongs(setlist, songs).map((s) => s.index);
  const at = live.indexOf(index);
  return {
    previous: at > 0 ? live[at - 1] : null,
    next: at >= 0 && at < live.length - 1 ? live[at + 1] : null,
    place: at + 1,
    count: live.length,
  };
}

export function parseSetlist(text: string): Setlist {
  const raw = JSON.parse(text) as Partial<Setlist>;
  if (typeof raw.id !== 'string' || !raw.id) throw new Error('A setlist needs an id');
  const at = typeof raw.createdAt === 'string' ? raw.createdAt : new Date(0).toISOString();
  return {
    version: 1,
    id: raw.id,
    name: typeof raw.name === 'string' ? raw.name : 'Setlist',
    songIds: Array.isArray(raw.songIds) ? raw.songIds.filter((x): x is string => typeof x === 'string') : [],
    notes: typeof raw.notes === 'string' ? raw.notes : '',
    createdAt: at,
    updatedAt: typeof raw.updatedAt === 'string' ? raw.updatedAt : at,
  };
}

export function serializeSetlist(setlist: Setlist): string {
  return JSON.stringify(setlist, null, 2) + '\n';
}

/**
 * Two devices' changes to a setlist since `base`: the name and the notes each from whichever changed
 * it (ours when both did), and the order from ours with the songs the other added since put at the end and the ones it
 * removed taken out.
 */
export function mergeSetlist(base: Setlist, ours: Setlist, theirs: Setlist): Setlist {
  const name = ours.name !== base.name ? ours.name : theirs.name;
  const notes = ours.notes !== base.notes ? ours.notes : theirs.notes;
  const updatedAt = ours.updatedAt > theirs.updatedAt ? ours.updatedAt : theirs.updatedAt;
  return { ...ours, name, notes, songIds: mergeOrder(base.songIds, ours.songIds, theirs.songIds), updatedAt };
}
