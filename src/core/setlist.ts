import { capoOf, keyTonic, transposeLyrics } from './chords';
import { newId } from './id';
import { mergeText } from './mergeText';
import { liveSongs, mergeOrder, moveItem } from './order';
import { checked, isStoredId } from './storedNames';
import type { Setlist, SetlistBreak, SetlistGig, Song, SongSummary } from './types';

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

/** `setlist` with `breaks`, or without the field when there are none. */
function withBreaks<S extends Setlist>(setlist: S, breaks: readonly SetlistBreak[]): S {
  const { breaks: _breaks, ...rest } = setlist;
  return { ...rest, ...(breaks.length > 0 ? { breaks: [...breaks] } : {}) } as S;
}

/** Takes the song at `index` out. Its key and capo go with the last copy of it, and the breaks after it stay where they were among the rest. */
export function removeFromSetlist(setlist: Setlist, index: number, now: Date): Setlist {
  if (index < 0 || index >= setlist.songIds.length) return setlist;
  const songIds = setlist.songIds.filter((_, i) => i !== index);
  const { gigs: _gigs, ...rest } = setlist;
  const gigs = gigsFor(setlist.gigs, songIds);
  const breaks = (setlist.breaks ?? []).map((b) => (b.after > index ? { ...b, after: b.after - 1 } : b));
  return touched(withBreaks({ ...rest, ...(gigs ? { gigs } : {}), songIds }, breaks), now);
}

/** Puts a break after the last song. Songs added later go after it. */
export function addBreak(setlist: Setlist, now: Date): Setlist {
  return touched(withBreaks(setlist, [...(setlist.breaks ?? []), { id: newId(now), after: setlist.songIds.length, minutes: BREAK_MINUTES }]), now);
}

export function removeBreak(setlist: Setlist, id: string, now: Date): Setlist {
  return touched(withBreaks(setlist, (setlist.breaks ?? []).filter((b) => b.id !== id)), now);
}

/** A break's length a step longer or shorter, within what a break can be. */
export function nudgeBreak(setlist: Setlist, id: string, by: 1 | -1, now: Date): Setlist {
  return touched(withBreaks(setlist, (setlist.breaks ?? []).map((b) => (b.id === id ? { ...b, minutes: minutesIn(b.minutes + by * BREAK_STEP) } : b))), now);
}

/** A new break's length, the steps it changes by and the most it can be, in minutes. */
export const BREAK_MINUTES = 15;
export const BREAK_STEP = 5;
export const MOST_BREAK = 120;
const minutesIn = (minutes: number) => Math.max(BREAK_STEP, Math.min(MOST_BREAK, Math.round(minutes)));

/** One row of a setlist as it's shown: a song with its place among the songs, or a break. `at` is where it is in the whole order, for `moveSetlistRow`. */
export type SetlistRow = { kind: 'song'; at: number; index: number; place: number; song: SongSummary } | { kind: 'break'; at: number; rest: SetlistBreak };

/** Everything in it in playing order: a position in `songIds`, or a break. */
function orderOf(setlist: Setlist): (number | SetlistBreak)[] {
  const out: (number | SetlistBreak)[] = [];
  const breaks = setlist.breaks ?? [];
  const last = setlist.songIds.length;
  for (let i = 0; i <= last; i++) {
    // One past the end belongs at the end: an older Tinpan can take songs out without moving it.
    out.push(...breaks.filter((b) => (i === last ? b.after >= last : b.after === i)));
    if (i < last) out.push(i);
  }
  return out;
}

/** The songs still there and the breaks, in playing order. */
export function setlistRows(setlist: Setlist, songs: readonly SongSummary[]): SetlistRow[] {
  const live = new Map(setlistSongs(setlist, songs).map((s, n) => [s.index, { song: s.song, place: n + 1 }]));
  return orderOf(setlist).flatMap((item, at): SetlistRow[] => {
    if (typeof item !== 'number') return [{ kind: 'break', at, rest: item }];
    const found = live.get(item);
    return found ? [{ kind: 'song', at, index: item, ...found }] : [];
  });
}

/** Moves a song or a break from one place in the whole order to another (`SetlistRow.at`). */
export function moveSetlistRow(setlist: Setlist, from: number, to: number, now: Date): Setlist {
  const order = orderOf(setlist);
  const keys = order.map((_, i) => String(i));
  const moved = moveItem(keys, from, to);
  if (moved === keys) return setlist;
  const songIds: string[] = [];
  const breaks: SetlistBreak[] = [];
  for (const key of moved) {
    const item = order[Number(key)];
    if (typeof item === 'number') songIds.push(setlist.songIds[item]);
    else breaks.push({ ...item, after: songIds.length });
  }
  return touched(withBreaks({ ...setlist, songIds }, breaks), now);
}

/** What `setlist` changes about how a song is played, with its note; empty when it plays the song as it is. */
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
  return withGig(setlist, songId, next, now);
}

/** `setlist` with a song's gig as given, or without one when it changes nothing. */
function withGig(setlist: Setlist, songId: string, gig: SetlistGig, now: Date): Setlist {
  const { gigs: _gigs, ...rest } = setlist;
  const gigs = { ...(setlist.gigs ?? {}) };
  if (Object.keys(gig).length === 0) delete gigs[songId];
  else gigs[songId] = gig;
  return touched({ ...rest, ...(Object.keys(gigs).length > 0 ? { gigs } : {}) }, now);
}

/** Sets the note shown over a song's words in this setlist; empty takes it out. */
export function setGigNote(setlist: Setlist, songId: string, note: string, now: Date): Setlist {
  const { note: _note, ...rest } = gigOf(setlist, songId);
  return withGig(setlist, songId, note.trim() ? { ...rest, note } : rest, now);
}

/** Sets how long a song takes in this setlist, in seconds; null goes back to what its recordings say. */
export function setGigLength(setlist: Setlist, songId: string, seconds: number | null, now: Date): Setlist {
  const { length: _length, ...rest } = gigOf(setlist, songId);
  return withGig(setlist, songId, seconds !== null && seconds > 0 ? { ...rest, length: Math.round(seconds) } : rest, now);
}

/** The most a song's typed length can be: an hour. */
const MOST_LENGTH = 3600;
export const LENGTH_REFUSED = "That isn't a length. Type minutes and seconds, like 3:30.";

/** A song's length as it's typed: "3:30", or "4" for 4 minutes. Empty is null, and `undefined` isn't a length. */
export function typedLength(text: string): number | null | undefined {
  const typed = text.trim();
  if (!typed) return null;
  const m = /^(\d{1,2})(?:[:.](\d{2}))?$/.exec(typed);
  if (!m || Number(m[2] ?? 0) > 59) return undefined;
  const seconds = Number(m[1]) * 60 + Number(m[2] ?? 0);
  return seconds > 0 && seconds <= MOST_LENGTH ? seconds : undefined;
}

/** How long a song takes: what the setlist says, else its tracks, else its newest take. Null when nothing says. */
export function playingLength(song: Pick<SongSummary, 'mix' | 'latestTake'>, gig: SetlistGig): number | null {
  return gig.length ?? song.mix?.length ?? song.latestTake?.duration ?? null;
}

/** "Under a minute", "42 minutes", "1 hour 5 minutes". */
export function roughTime(seconds: number): string {
  const minutes = Math.round(seconds / 60);
  if (minutes < 1) return 'Under a minute';
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  const parts = [...(h > 0 ? [h === 1 ? '1 hour' : `${h} hours`] : []), ...(m > 0 ? [m === 1 ? '1 minute' : `${m} minutes`] : [])];
  return parts.join(' ');
}

/** How long the whole set takes, a line each: the songs, then with its breaks, and how many songs have no length to count. */
export function setlistTime(setlist: Setlist, songs: readonly SongSummary[]): { songs: string | null; withBreaks: string | null; uncounted: number } {
  const lengths = setlistSongs(setlist, songs).map(({ song }) => playingLength(song, gigOf(setlist, song.id)));
  const known = lengths.filter((l): l is number => l !== null);
  const playing = known.reduce((sum, l) => sum + l, 0);
  const resting = (setlist.breaks ?? []).reduce((sum, b) => sum + b.minutes * 60, 0);
  return {
    songs: known.length > 0 ? roughTime(playing) : null,
    withBreaks: known.length > 0 && resting > 0 ? roughTime(playing + resting) : null,
    uncounted: lengths.length - known.length,
  };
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

/** The songs of a setlist that are still there, in order, each with its position in `songIds`. */
export function setlistSongs(setlist: Setlist, songs: readonly SongSummary[]): { index: number; song: SongSummary }[] {
  return liveSongs(setlist.songIds, songs);
}

/** Where `index` is among the songs still there, the positions before and after it, and how many minutes of break come before the one after. */
export function setlistStep(setlist: Setlist, index: number, songs: readonly SongSummary[]): { previous: number | null; next: number | null; breakBefore: number; place: number; count: number } {
  const live = setlistSongs(setlist, songs).map((s) => s.index);
  const at = live.indexOf(index);
  const next = at >= 0 && at < live.length - 1 ? live[at + 1] : null;
  return {
    previous: at > 0 ? live[at - 1] : null,
    next,
    breakBefore: next === null ? 0 : (setlist.breaks ?? []).filter((b) => b.after > index && b.after <= next).reduce((sum, b) => sum + b.minutes, 0),
    place: at + 1,
    count: live.length,
  };
}

/** The gigs a file holds, keeping only a key and a note that are text, and a capo and a length that are numbers. */
function parseGigs(raw: unknown): Setlist['gigs'] {
  if (!raw || typeof raw !== 'object') return undefined;
  const out: Record<string, SetlistGig> = {};
  for (const [id, value] of Object.entries(raw)) {
    const v = value as Partial<SetlistGig> | null;
    const gig: SetlistGig = {};
    if (typeof v?.key === 'string' && v.key.trim()) gig.key = v.key.trim();
    if (typeof v?.capo === 'number' && Number.isFinite(v.capo)) gig.capo = capoOf(v.capo);
    if (typeof v?.note === 'string' && v.note.trim()) gig.note = v.note;
    if (typeof v?.length === 'number' && v.length > 0 && v.length <= MOST_LENGTH) gig.length = v.length;
    if (Object.keys(gig).length > 0) out[id] = gig;
  }
  return Object.keys(out).length > 0 ? out : undefined;
}

function parseBreaks(raw: unknown): SetlistBreak[] {
  return (Array.isArray(raw) ? raw : []).flatMap((value) => {
    const b = value as Partial<SetlistBreak> | null;
    if (typeof b?.id !== 'string' || !b.id || typeof b.after !== 'number' || !Number.isFinite(b.after)) return [];
    return [{ id: b.id, after: Math.max(0, Math.round(b.after)), minutes: typeof b.minutes === 'number' && Number.isFinite(b.minutes) ? minutesIn(b.minutes) : BREAK_MINUTES }];
  });
}

export function parseSetlist(text: string): Setlist {
  const raw = JSON.parse(text) as Partial<Setlist>;
  if (typeof raw.id !== 'string' || !raw.id) throw new Error('A setlist needs an id');
  const at = typeof raw.createdAt === 'string' ? raw.createdAt : new Date(0).toISOString();
  const gigs = parseGigs(raw.gigs);
  const breaks = parseBreaks(raw.breaks);
  return {
    version: 1,
    id: checked(raw.id, isStoredId),
    name: typeof raw.name === 'string' ? raw.name : 'Setlist',
    songIds: Array.isArray(raw.songIds) ? raw.songIds.filter((x): x is string => typeof x === 'string') : [],
    notes: typeof raw.notes === 'string' ? raw.notes : '',
    ...(gigs ? { gigs } : {}),
    ...(breaks.length > 0 ? { breaks } : {}),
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
 * removed taken out. A break moved, changed or taken out goes with whoever did it.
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
  return withBreaks({ ...rest, ...(Object.keys(gigs).length > 0 ? { gigs } : {}), name, notes, songIds, updatedAt }, mergeBreaks(base, ours, theirs));
}

function mergeBreaks(base: Setlist, ours: Setlist, theirs: Setlist): SetlistBreak[] {
  const find = (s: Setlist, id: string) => s.breaks?.find((b) => b.id === id);
  const ids = new Set([...(ours.breaks ?? []), ...(theirs.breaks ?? [])].map((b) => b.id));
  const out = [...ids].flatMap((id) => {
    const mine = find(ours, id);
    const kept = JSON.stringify(mine) !== JSON.stringify(find(base, id)) ? mine : find(theirs, id);
    return kept ? [kept] : [];
  });
  return out.sort((a, b) => a.after - b.after);
}
