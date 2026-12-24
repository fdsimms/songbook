import { mergeMastering, parseMastering } from './albumMaster';
import { dateOfDayKey, dayKeyOf, longDay } from './dates';
import { newId } from './id';
import { mergeText } from './mergeText';
import { liveSongs, mergeOrder, moveItem } from './order';
import { checked, isStoredId } from './storedNames';
import type { Album, AlbumKind, SongSummary } from './types';

/**
 * Albums and EPs: songs in track order, with a release date and cover art. Each is a small JSON file in
 * the songs folder's `Albums` folder, its cover art beside it, so both sync with the songs. A song can be
 * on more than one (a single, then the album), but only once on each.
 */

export const ALBUMS = 'Albums';
export const UNTITLED_ALBUM = 'Untitled album';

export const KIND_LABEL: Record<AlbumKind, string> = { album: 'Album', ep: 'EP' };

export function newAlbum(now: Date): Album {
  const at = now.toISOString();
  return { version: 1, id: newId(now), name: UNTITLED_ALBUM, kind: 'album', songIds: [], notes: '', releaseDate: null, cover: null, createdAt: at, updatedAt: at };
}

export function editAlbum(album: Album, changes: Partial<Pick<Album, 'name' | 'kind' | 'notes' | 'releaseDate' | 'cover' | 'mastering'>>, now: Date): Album {
  return { ...album, ...changes, updatedAt: now.toISOString() };
}

/** Adds the song as the last track; an album that already has it is returned as it is. */
export function addToAlbum(album: Album, songId: string, now: Date): Album {
  if (album.songIds.includes(songId)) return album;
  return editAlbumSongs(album, [...album.songIds, songId], now);
}

export function removeFromAlbum(album: Album, songId: string, now: Date): Album {
  if (!album.songIds.includes(songId)) return album;
  return editAlbumSongs(album, album.songIds.filter((id) => id !== songId), now);
}

/** Moves the track at `from` to `to` (both positions in `songIds` as it is). */
export function moveInAlbum(album: Album, from: number, to: number, now: Date): Album {
  const ids = moveItem(album.songIds, from, to);
  return ids === album.songIds ? album : editAlbumSongs(album, [...ids], now);
}

function editAlbumSongs(album: Album, songIds: string[], now: Date): Album {
  return { ...album, songIds, updatedAt: now.toISOString() };
}

/** The album's songs that are still there, in track order, each with its position in `songIds`. */
export function albumSongs(album: Album, songs: readonly SongSummary[]): { index: number; song: SongSummary }[] {
  return liveSongs(album.songIds, songs);
}

/** "2 of 5 songs done", or "No songs yet". Only songs still there count. */
export function albumProgress(album: Album, songs: readonly SongSummary[]): string {
  const live = albumSongs(album, songs);
  if (live.length === 0) return 'No songs yet';
  const done = live.filter(({ song }) => song.status === 'done').length;
  return `${done} of ${live.length} ${live.length === 1 ? 'song' : 'songs'} done`;
}

/** The albums a song is on, each with its track number among the album's songs still there. */
export function albumsWith(albums: readonly Album[], songId: string, songs: readonly SongSummary[]): { album: Album; track: number }[] {
  return albums.flatMap((album) => {
    const at = albumSongs(album, songs).findIndex(({ song }) => song.id === songId);
    return at < 0 ? [] : [{ album, track: at + 1 }];
  });
}

/** "Releases May 1, 2027", "Releases today" or "Released May 1, 2027", by the phone's calendar; null with no date. */
export function releaseLabel(releaseDate: string | null, now: Date): string | null {
  const when = longDay(releaseDate);
  if (!when || !releaseDate) return null;
  const today = dayKeyOf(now);
  if (releaseDate === today) return 'Releases today';
  return releaseDate > today ? `Releases ${when}` : `Released ${when}`;
}

/** The file name for an album's cover art, new each time so a changed cover is never mistaken for the old one. */
export function coverFile(albumId: string, now: Date, extension: string): string {
  const ext = /^[a-z0-9]{1,5}$/i.test(extension) ? extension.toLowerCase() : 'jpg';
  return `${albumId}-cover-${now.getTime()}.${ext}`;
}

export function parseAlbum(text: string): Album {
  const raw = JSON.parse(text) as Partial<Album>;
  if (typeof raw.id !== 'string' || !raw.id) throw new Error('An album needs an id');
  const at = typeof raw.createdAt === 'string' ? raw.createdAt : new Date(0).toISOString();
  const ids = Array.isArray(raw.songIds) ? raw.songIds.filter((x): x is string => typeof x === 'string') : [];
  return {
    version: 1,
    id: checked(raw.id, isStoredId),
    name: typeof raw.name === 'string' ? raw.name : UNTITLED_ALBUM,
    kind: raw.kind === 'ep' ? 'ep' : 'album',
    songIds: [...new Set(ids)],
    notes: typeof raw.notes === 'string' ? raw.notes : '',
    releaseDate: typeof raw.releaseDate === 'string' && dateOfDayKey(raw.releaseDate) ? raw.releaseDate : null,
    // Only a plain file name: a cover is always beside the album's own file.
    cover: typeof raw.cover === 'string' && /^[\w.-]+$/.test(raw.cover) && !raw.cover.startsWith('.') ? raw.cover : null,
    ...withMastering(parseMastering(raw.mastering)),
    createdAt: at,
    updatedAt: typeof raw.updatedAt === 'string' ? raw.updatedAt : at,
  };
}

export function serializeAlbum(album: Album): string {
  return JSON.stringify(album, null, 2) + '\n';
}

/**
 * Two devices' changes to an album since `base`: each detail from whichever side changed it (ours when
 * both did), the notes a line at a time, and the tracks in our order with the songs the other added since put at the end and the
 * ones it removed taken out.
 */
export function mergeAlbum(base: Album, ours: Album, theirs: Album): Album {
  const pick = <K extends 'name' | 'kind' | 'releaseDate' | 'cover'>(key: K): Album[K] => (ours[key] !== base[key] ? ours[key] : theirs[key]);
  const updatedAt = ours.updatedAt > theirs.updatedAt ? ours.updatedAt : theirs.updatedAt;
  return {
    ...ours,
    name: pick('name'),
    kind: pick('kind'),
    notes: mergeText(base.notes, ours.notes, theirs.notes).text,
    releaseDate: pick('releaseDate'),
    cover: pick('cover'),
    songIds: [...new Set(mergeOrder(base.songIds, ours.songIds, theirs.songIds))],
    ...withMastering(mergeMastering(base.mastering, ours.mastering, theirs.mastering)),
    updatedAt,
  };
}

/** The mastering as a field to spread in, so an album that never had any keeps no `mastering` key. */
function withMastering(mastering: Album['mastering']): Pick<Album, 'mastering'> {
  return mastering ? { mastering } : {};
}
