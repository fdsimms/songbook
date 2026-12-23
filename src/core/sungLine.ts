import { barNumberAt } from './arrange';
import { letteredSections, parseLine } from './chords';
import { formatTime } from './timeline';
import type { Song, Track } from './types';
import { lyricWords, normalizeWord } from './words';

/**
 * From a lyric line to where it was sung: the line's words matched against the words heard in the
 * takes playing on the tracks (`Take.words`, kept by Write down the words), so the Lyrics tab can play
 * from there or show the clip on the Tracks tab. Recognition mishears singing, so a match only needs
 * most of the line's words in order, not all of them.
 */

/** The share of a line's words that have to be heard in order for it to count as sung there. */
export const SUNG_LEAST_SHARE = 0.6;

export interface SungLine {
  clipId: string;
  takeName: string;
  /** Song time of the first matched word. */
  at: number;
}

/** Whether a track's clips can hold the song being sung: its own recordings, not a reference or a sound the app makes. */
export function maySing(track: Pick<Track, 'reference' | 'drums' | 'notes' | 'isGroup'>): boolean {
  return !track.reference && !track.drums && !track.notes && !track.isGroup;
}

/** The longest run of `a` found in order in `b` (not necessarily side by side), as pairs of where each word is in the two. */
export function inOrder(a: readonly string[], b: readonly string[]): [number, number][] {
  // lengths[i][j]: the longest common subsequence of a[i..] and b[j..].
  const lengths = Array.from({ length: a.length + 1 }, () => new Array<number>(b.length + 1).fill(0));
  for (let i = a.length - 1; i >= 0; i--)
    for (let j = b.length - 1; j >= 0; j--) lengths[i][j] = a[i] === b[j] ? lengths[i + 1][j + 1] + 1 : Math.max(lengths[i + 1][j], lengths[i][j + 1]);
  const pairs: [number, number][] = [];
  let i = 0;
  let j = 0;
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) pairs.push([i++, j++]);
    else if (lengths[i + 1][j] >= lengths[i][j + 1]) i++;
    else j++;
  }
  return pairs;
}

/**
 * Where the lyric line `lineIndex` (of `song.lyrics` split into lines) was sung: the best match among
 * the clips on the tracks whose takes have been written down, the earliest when two match as well.
 * Null for a line of fewer than two words (too likely to be found anywhere) or when no clip sings enough
 * of it.
 */
export function whereSung(song: Pick<Song, 'lyrics' | 'tracks' | 'takes'>, lineIndex: number): SungLine | null {
  const raw = song.lyrics.split('\n')[lineIndex];
  if (raw === undefined || parseLine(raw, letteredSections(song.lyrics)).kind !== 'lyric') return null;
  const line = lyricWords(raw);
  if (line.length < 2) return null;
  let best: (SungLine & { score: number }) | null = null;
  for (const track of song.tracks) {
    if (!maySing(track)) continue;
    for (const clip of track.clips) {
      const take = song.takes.find((t) => t.id === clip.takeId);
      if (!take?.words) continue;
      const heard = take.words.filter((w) => w.at >= clip.offset && w.at < clip.offset + clip.length);
      const said = heard.map((w) => normalizeWord(w.text));
      // A window a little longer than the line, so a misheard extra word doesn't break the match.
      const span = line.length + 2;
      for (let start = 0; start < said.length; start++) {
        if (!line.includes(said[start])) continue;
        const pairs = inOrder(line, said.slice(start, start + span));
        const score = pairs.length / line.length;
        if (score < SUNG_LEAST_SHARE || pairs.length < 2) continue;
        const at = Math.round((clip.start + heard[start + pairs[0][1]].at - clip.offset) * 100) / 100;
        if (!best || score > best.score + 1e-9 || (Math.abs(score - best.score) < 1e-9 && at < best.at)) {
          best = { clipId: clip.id, takeName: take.name, at, score };
        }
      }
    }
  }
  if (!best) return null;
  const { score: _score, ...found } = best;
  return found;
}

/** "Take 3 sang this line at bar 5.", or at a time ("at 0:12") without a tempo. */
export function sungLabel(song: Pick<Song, 'bpm' | 'beatsPerBar' | 'barOne'>, sung: SungLine): string {
  const bar = barNumberAt(song, sung.at);
  return `${sung.takeName} sang this line at ${bar ? `bar ${bar}` : formatTime(sung.at)}.`;
}
