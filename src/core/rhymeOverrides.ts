import { letteredSections, parseLine, stripChords } from './chords';
import type { RhymeOverride, Song } from './types';

/**
 * Rhyme letters corrected by hand. The scheme (src/core/rhymeScheme.ts) is worked out from each line's
 * last word, so a slant rhyme the dictionary misses, or a pair it wrongly links, is fixed here: a line
 * is set to rhyme with another line of its section, or with none.
 *
 * A correction finds its line by the line's words (`rhymeLineKey`), not its place, so it follows the
 * line when lines above it change, survives a transpose, and stops applying when the line is reworded.
 * That text is also its id, so two devices correcting the same line meet in one entry when merged.
 */

/** What a line's correction is filed under: its words without chords, trimmed. */
export function rhymeLineKey(raw: string): string {
  return stripChords(raw).trim();
}

/** The correction for this line, or null when it has none. */
export function overrideFor(song: Pick<Song, 'rhymeOverrides'>, raw: string): RhymeOverride | null {
  const key = rhymeLineKey(raw);
  return key ? song.rhymeOverrides?.find((o) => o.line === key) ?? null : null;
}

/**
 * The other sung lines of the section a line is in, as their line numbers: what it can be set to
 * rhyme with. Empty for a line that isn't a sung line.
 */
export function rhymeCandidates(lyrics: string, lineIndex: number): number[] {
  const lines = lyrics.split('\n');
  const lettered = letteredSections(lyrics);
  const kinds = lines.map((raw) => parseLine(raw, lettered).kind);
  if (kinds[lineIndex] !== 'lyric') return [];
  let from = lineIndex;
  while (from > 0 && kinds[from - 1] === 'lyric') from--;
  let to = lineIndex;
  while (to + 1 < lines.length && kinds[to + 1] === 'lyric') to++;
  const out: number[] = [];
  for (let i = from; i <= to; i++) if (i !== lineIndex && rhymeLineKey(lines[i])) out.push(i);
  return out;
}

/**
 * Sets what line `lineIndex` rhymes with: another line's number, null for no rhyme, or undefined to
 * go back to what the words say. Anything else (a line outside its section, a blank line) changes
 * nothing. Corrections for lines that are no longer in the lyrics are dropped on the way.
 */
export function setRhymeOverride(song: Song, lineIndex: number, rhymesWith: number | null | undefined, now: Date): Song {
  const lines = song.lyrics.split('\n');
  const key = rhymeLineKey(lines[lineIndex] ?? '');
  if (!key || parseLine(lines[lineIndex], letteredSections(song.lyrics)).kind !== 'lyric') return song;
  let target: string | null | undefined = undefined;
  if (typeof rhymesWith === 'number') {
    if (!rhymeCandidates(song.lyrics, lineIndex).includes(rhymesWith)) return song;
    target = rhymeLineKey(lines[rhymesWith]);
  } else if (rhymesWith === null) {
    target = null;
  }
  const present = new Set(lines.map(rhymeLineKey));
  const kept = (song.rhymeOverrides ?? []).filter((o) => o.line !== key && present.has(o.line));
  const next = target === undefined ? kept : [...kept, { id: key, line: key, with: target }];
  const { rhymeOverrides: _old, ...rest } = song;
  return { ...rest, ...(next.length > 0 ? { rhymeOverrides: next } : {}), updatedAt: now.toISOString() };
}
