import { STATUSES, type SongSort, type SongSummary } from './types';

/**
 * Searching the song list: the title, a cover's artist, tags and every line of the lyrics (`SongSummary.lyricLines`).
 * Case, curly quotes and extra spaces don't matter, and every word of the search has to be in the
 * song, though not next to each other.
 */

export interface SongMatch {
  song: SongSummary;
  /** The lyric line to show under the title when it's a line other than the first that matched. */
  line: string | null;
}

function plain(text: string): string {
  return text.toLowerCase().replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/\s+/g, ' ').trim();
}

export function searchSongs(songs: readonly SongSummary[], query: string): SongMatch[] {
  const q = plain(query);
  if (!q) return songs.map((song) => ({ song, line: null }));
  const words = q.split(' ');
  const out: SongMatch[] = [];
  for (const song of songs) {
    const lines = song.lyricLines.map(plain);
    const all = [plain(song.title), plain(song.artist), ...song.tags.map(plain), ...lines].join('\n');
    if (!words.every((w) => all.includes(w))) continue;
    // The line to show: the one holding the whole search, else the one holding most of its words.
    let best = -1;
    let bestScore = 0;
    lines.forEach((l, i) => {
      const score = l.includes(q) ? words.length + 1 : words.filter((w) => l.includes(w)).length;
      if (score > bestScore) {
        best = i;
        bestScore = score;
      }
    });
    const inTitle = words.every((w) => plain(song.title).includes(w));
    // The first line is on the row already, and a title match needs no line to explain it.
    const line = best > 0 && !inTitle ? song.lyricLines[best] : null;
    out.push({ song, line });
  }
  return out;
}

/** Which songs the list shows by whose they are: every song, the person's own, or covers (`Song.kind`). */
export type KindFilter = 'all' | 'original' | 'cover';

export function filterByKind<T extends Pick<SongSummary, 'kind'>>(songs: readonly T[], by: KindFilter): T[] {
  return by === 'all' ? [...songs] : songs.filter((s) => s.kind === by);
}

/** The titles' own order: case and a leading "The" or "A" don't count, and "Song 2" comes before "Song 10". */
function titleKey(title: string): string {
  return title.trim().replace(/^(the|a|an)\s+/i, '');
}

/**
 * The songs in the order the list shows them: the latest change first, by title, or by status (ideas
 * first, then each status newest change first).
 */
export function sortSongs(songs: readonly SongSummary[], by: SongSort): SongSummary[] {
  const newest = (a: SongSummary, b: SongSummary) => b.updatedAt.localeCompare(a.updatedAt);
  const out = [...songs];
  if (by === 'title') out.sort((a, b) => titleKey(a.title).localeCompare(titleKey(b.title), 'en', { sensitivity: 'base', numeric: true }) || newest(a, b));
  else if (by === 'status') out.sort((a, b) => STATUSES.indexOf(a.status) - STATUSES.indexOf(b.status) || newest(a, b));
  else out.sort(newest);
  return out;
}

/** After this many days untouched, an idea or a song still being written is offered again at the top of the list. */
export const STALE_DAYS = 30;

/** An idea or a song still being written that hasn't changed in `STALE_DAYS`. Demos and finished songs are left alone. */
export function isStale(song: Pick<SongSummary, 'status' | 'updatedAt'>, now: Date): boolean {
  if (song.status !== 'idea' && song.status !== 'writing') return false;
  const at = new Date(song.updatedAt).getTime();
  return Number.isFinite(at) && now.getTime() - at > STALE_DAYS * 24 * 60 * 60 * 1000;
}
