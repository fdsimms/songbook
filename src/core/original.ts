import { isCover } from './cover';
import type { OriginalRecording, Song } from './types';

/**
 * The original recording of a cover: a link to the song on Apple Music, kept to listen to while
 * practicing (src/state/appleMusic.ts finds it and plays it). It is a reference and nothing else: the
 * audio stays at Apple, so it is never a take, never on Layers and never in a mix. Compare
 * `referenceTakes` (src/core/cover.ts), the copy of a recording the person owns the file of.
 */

/** What the search asks Apple for, which is the song's title and artist. */
export function searchTermFor(song: Pick<Song, 'title' | 'artist' | 'kind'>): string {
  const artist = isCover(song) ? (song.artist?.trim() ?? '') : '';
  return [song.title.trim(), artist].filter(Boolean).join(' ');
}

/** How many results the search sheet lists. */
export const SEARCH_LIMIT = 10;

/** The address of Apple's public iTunes Search for songs, which needs no account or key. */
export function searchUrl(term: string): string {
  return `https://itunes.apple.com/search?media=music&entity=song&limit=${SEARCH_LIMIT}&term=${encodeURIComponent(term.trim())}`;
}

function text(v: unknown): string {
  return typeof v === 'string' ? v.trim() : '';
}

/**
 * The songs in Apple's search reply. A result with no id or title is left out, and so is one that
 * isn't a song (a podcast, a music video). Apple's own id for a song is what Apple Music plays it by.
 */
export function parseSearch(json: unknown): OriginalRecording[] {
  const results = (json as { results?: unknown })?.results;
  if (!Array.isArray(results)) return [];
  const out: OriginalRecording[] = [];
  for (const r of results as Record<string, unknown>[]) {
    if (!r || typeof r !== 'object') continue;
    if (r.wrapperType !== undefined && r.wrapperType !== 'track') continue;
    if (r.kind !== undefined && r.kind !== 'song') continue;
    const rawId = r.trackId;
    const id = typeof rawId === 'number' ? String(rawId) : text(rawId);
    const title = text(r.trackName);
    if (!id || !title) continue;
    out.push({
      id,
      title,
      artist: text(r.artistName),
      ...(text(r.collectionName) ? { album: text(r.collectionName) } : {}),
      ...(text(r.artworkUrl100) ? { artwork: text(r.artworkUrl100) } : {}),
      ...(text(r.trackViewUrl) ? { url: text(r.trackViewUrl) } : {}),
    });
  }
  return out;
}

/**
 * The album art at about `px` pixels a side, or nothing while Apple Music is off in Settings (`appleMusic`):
 * showing it asks Apple's server for it, and the link comes with the song from a device where it was on.
 * Apple's art address carries its size ("100x100bb"), which can be asked for larger.
 */
export function artworkAt(artwork: string | undefined, px: number, appleMusic: boolean): string | undefined {
  if (!artwork || !appleMusic) return undefined;
  return artwork.replace(/\/\d+x\d+(bb|-\d+)?\.(jpg|png|webp)$/, (_m, _s, ext: string) => `/${px}x${px}bb.${ext}`);
}

/** A song's saved original read back from its file, or undefined when it isn't a usable link. */
export function parseOriginal(raw: unknown): OriginalRecording | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const r = raw as Record<string, unknown>;
  const id = typeof r.id === 'number' ? String(r.id) : text(r.id);
  const title = text(r.title);
  if (!id || !title) return undefined;
  return {
    id,
    title,
    artist: text(r.artist),
    ...(text(r.album) ? { album: text(r.album) } : {}),
    ...(text(r.artwork) ? { artwork: text(r.artwork) } : {}),
    ...(text(r.url) ? { url: text(r.url) } : {}),
  };
}
