import type { SongSummary } from './types';

/**
 * Searching the song list: the title, tags and every line of the lyrics (`SongSummary.lyricLines`).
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
    const all = [plain(song.title), ...song.tags.map(plain), ...lines].join('\n');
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
