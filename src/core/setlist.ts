import { capoOf, keyTonic, transposeLyrics } from './chords';
import { newId } from './id';
import { mergeText } from './mergeText';
import { liveSongs, mergeOrder, moveItem } from './order';
import type { Setlist, SetlistGig, Song, SongSummary } from './types';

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

/** `gigs` without the songs `songIds` no longer lists, and undefined when none are left. */
function gigsFor(gigs: Setlist['gigs'], songIds: readonly string[]): Setlist['gigs'] {
  const kept = Object.entries(gigs ?? {}).filter(([id]) => songIds.includes(id));
  return kept.length > 0 ? Object.fromEntries(kept) : undefined;
}

/** Takes the song at `index` out. Its key and capo go with the last copy of it. */
export function removeFromSetlist(setlist: Setlist, index: number, now: Date): Setlist {
  if (index < 0 || index >= setlist.songIds.length) return setlist;
  const songIds = setlist.songIds.filter((_, i) => i !== index);
  const { gigs: _gigs, ...rest } = setlist;
  const gigs = gigsFor(setlist.gigs, songIds);
  return touched({ ...rest, ...(gigs ? { gigs } : {}), songIds }, now);
}

/** The key and capo `setlist` plays a song in; empty when it plays the song as it is. */
export function gigOf(setlist: Pick<Setlist, 'gigs'>, songId: string): SetlistGig {
  return setlist.gigs?.[songId] ?? {};
}

/**
 * Sets the key and capo a song is played in for this setlist. `null` takes one back to the song's own, and
 * so does a value the song already has. A key only counts where the song has one to move from, so it's
 * left out for a song with no key (the sheet says so instead of offering it). A song listed twice shares
 * one gig.
 */
export function setGig(setlist: Setlist, song: Pick<Song, 'key' | 'capo'>, songId: string, patch: { key?: string | null; capo?: number | null }, now: Date): Setlist {
  const was = gigOf(setlist, songId);
  const next: SetlistGig = { ...was };
  if (patch.key !== undefined) {
    const key = patch.key?.trim() ?? '';
    if (key && keyTonic(song.key) !== null && keyTonic(key) !== null && key !== song.key.trim()) next.key = key;
    else delete next.key;
  }
  if (patch.capo !== undefined) {
    if (patch.capo !== null && capoOf(patch.capo) !== capoOf(song.capo)) next.capo = capoOf(patch.capo);
    else delete next.capo;
  }
  const { gigs: _gigs, ...rest } = setlist;
  const gigs = { ...(setlist.gigs ?? {}) };
  if (next.key === undefined && next.capo === undefined) delete gigs[songId];
  else gigs[songId] = next;
  return touched({ ...rest, ...(Object.keys(gigs).length > 0 ? { gigs } : {}) }, now);
}

/**
 * The song as played for the gig: the lyrics' chords moved to the gig key (spelled the way it's written) and
 * the gig's capo, so the chord views read them like any song's. The song itself is never changed.
 */
export function gigSong<S extends Pick<Song, 'key' | 'capo' | 'lyrics'>>(song: S, gig: SetlistGig): S {
  const from = keyTonic(song.key);
  const to = gig.key ? keyTonic(gig.key) : null;
  const moved = from !== null && to !== null && !!gig.key && gig.key !== song.key;
  const key = moved ? gig.key! : song.key;
  const lyrics = moved ? transposeLyrics(song.lyrics, (((to! - from!) % 12) + 12) % 12, key) : song.lyrics;
  const capo = gig.capo !== undefined ? capoOf(gig.capo) : song.capo;
  return { ...song, key, capo, lyrics };
}

/** What a gig changes, a line each, for a setlist's row and the performance view: "Key of D", "Capo 2" or "No capo". */
export function gigLines(gig: SetlistGig): string[] {
  return [...(gig.key ? [`Key of ${gig.key}`] : []), ...(gig.capo === undefined ? [] : [gig.capo > 0 ? `Capo ${gig.capo}` : 'No capo'])];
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

/** The gigs a file holds, keeping only a key that is text and a capo that is a number. */
function parseGigs(raw: unknown): Setlist['gigs'] {
  if (!raw || typeof raw !== 'object') return undefined;
  const out: Record<string, SetlistGig> = {};
  for (const [id, value] of Object.entries(raw)) {
    const v = value as Partial<SetlistGig> | null;
    const gig: SetlistGig = {};
    if (typeof v?.key === 'string' && v.key.trim()) gig.key = v.key.trim();
    if (typeof v?.capo === 'number' && Number.isFinite(v.capo)) gig.capo = capoOf(v.capo);
    if (gig.key !== undefined || gig.capo !== undefined) out[id] = gig;
  }
  return Object.keys(out).length > 0 ? out : undefined;
}

export function parseSetlist(text: string): Setlist {
  const raw = JSON.parse(text) as Partial<Setlist>;
  if (typeof raw.id !== 'string' || !raw.id) throw new Error('A setlist needs an id');
  const at = typeof raw.createdAt === 'string' ? raw.createdAt : new Date(0).toISOString();
  const gigs = parseGigs(raw.gigs);
  return {
    version: 1,
    id: raw.id,
    name: typeof raw.name === 'string' ? raw.name : 'Setlist',
    songIds: Array.isArray(raw.songIds) ? raw.songIds.filter((x): x is string => typeof x === 'string') : [],
    notes: typeof raw.notes === 'string' ? raw.notes : '',
    ...(gigs ? { gigs } : {}),
    createdAt: at,
    updatedAt: typeof raw.updatedAt === 'string' ? raw.updatedAt : at,
  };
}

export function serializeSetlist(setlist: Setlist): string {
  return JSON.stringify(setlist, null, 2) + '\n';
}

/**
 * Two devices' changes to a setlist since `base`: the name from whichever changed it (ours when both
 * did), the notes a line at a time, and the order from ours with the songs the other added since put at the end and the ones it
 * removed taken out.
 */
export function mergeSetlist(base: Setlist, ours: Setlist, theirs: Setlist): Setlist {
  const name = ours.name !== base.name ? ours.name : theirs.name;
  const notes = mergeText(base.notes, ours.notes, theirs.notes).text;
  const updatedAt = ours.updatedAt > theirs.updatedAt ? ours.updatedAt : theirs.updatedAt;
  const songIds = mergeOrder(base.songIds, ours.songIds, theirs.songIds);
  // Each song's gig from ours where we changed it since `base`, from theirs otherwise.
  const gigs: Record<string, SetlistGig> = {};
  for (const id of new Set([...Object.keys(ours.gigs ?? {}), ...Object.keys(theirs.gigs ?? {}), ...Object.keys(base.gigs ?? {})])) {
    const mine = JSON.stringify(ours.gigs?.[id] ?? null);
    const gig = mine !== JSON.stringify(base.gigs?.[id] ?? null) ? ours.gigs?.[id] : theirs.gigs?.[id];
    if (gig && songIds.includes(id)) gigs[id] = gig;
  }
  const { gigs: _gigs, ...rest } = ours;
  return { ...rest, ...(Object.keys(gigs).length > 0 ? { gigs } : {}), name, notes, songIds, updatedAt };
}
