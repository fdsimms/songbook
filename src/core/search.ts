import { STATUSES, type SongSort, type SongSummary } from './types';

/**
 * Searching the song list and the sheets that pick a song: the title, a cover's artist, tags and every line of the lyrics (`SongSummary.lyricLines`).
 * Case, curly quotes and extra spaces don't matter, and every word of the search has to be in the
 * song, though not next to each other.
 */

export interface SongMatch {
  song: SongSummary;
  /** The lyric line to show under the title when it's a line other than the first that matched. */
  line: string | null;
}

/** Text as search compares it: lowercase, straight quotes, single spaces. */
export function plain(text: string): string {
  return text.toLowerCase().replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/\s+/g, ' ').trim();
}

/** A piece of a line, and whether it is a word of the search. */
export interface MatchPart {
  text: string;
  match: boolean;
}

/**
 * A line cut where the search's words are, for bolding them. Matches the way `searchSongs` does (case and
 * curly quotes don't matter) but on the line as written, so the pieces join back into exactly `text`.
 */
export function matchParts(text: string, query: string): MatchPart[] {
  const words = plain(query).split(' ').filter(Boolean);
  if (words.length === 0) return [{ text, match: false }];
  const escaped = words.map((w) =>
    w
      .replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
      .replace(/'/g, "['‘’]")
      .replace(/"/g, '["“”]'),
  );
  // Longest first, so "light" is bolded whole when the search is "light li".
  escaped.sort((a, b) => b.length - a.length);
  const parts: MatchPart[] = [];
  let last = 0;
  for (const m of text.matchAll(new RegExp(escaped.join('|'), 'gi'))) {
    if (m.index > last) parts.push({ text: text.slice(last, m.index), match: false });
    parts.push({ text: m[0], match: true });
    last = m.index + m[0].length;
  }
  if (last < text.length) parts.push({ text: text.slice(last), match: false });
  return parts.length ? parts : [{ text, match: false }];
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

/** Which songs the list shows: every song, the person's own, covers (`Song.kind`), or songs with no singing (`Song.instrumental`). */
export type KindFilter = 'all' | 'original' | 'cover' | 'instrumental';

export function filterByKind<T extends Pick<SongSummary, 'kind' | 'instrumental'>>(songs: readonly T[], by: KindFilter): T[] {
  if (by === 'all') return [...songs];
  return songs.filter((s) => (by === 'instrumental' ? s.instrumental : s.kind === by));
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
