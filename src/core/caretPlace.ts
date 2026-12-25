import { letteredSections, parseLine } from './chords';
import { blockSections, lyricBlocks, withoutNumber, type LyricBlock } from './follow';
import type { Section, Song } from './types';
import { lyricWords } from './words';

/**
 * Where in the song the caret is, for the writing tools in Focus writing (src/core/slash.ts `TOOLS`): the section it's
 * in, which of its lines it's on, the line above it, and the part of the timeline that section is sung over.
 */
export interface CaretPlace {
  /** The caret's line, as its index in the lyrics, and as written. */
  index: number;
  raw: string;
  /** Whether that line has words to sing on it. */
  words: boolean;
  /** The section it's under, as its index among `lyricBlocks`, or null above the first heading. */
  block: number | null;
  /** Which line of words of its section it is, 0 first. For an empty line, the one it would become. Null on a heading or a key change. */
  nth: number | null;
  /** The nearest line of words above it in the same section, as written; empty when it's the first. */
  above: string;
}

/** The lines of words in a stretch of the lyrics, by index: no headings, key changes, blanks or lines of only chords. */
export function sungLines(lyrics: string, from = 0, to = Infinity): number[] {
  const lettered = letteredSections(lyrics);
  return lyrics.split('\n').flatMap((raw, i) => (i >= from && i < to && hasWords(raw, lettered) ? [i] : []));
}

function hasWords(raw: string, lettered: boolean): boolean {
  return parseLine(raw, lettered).kind === 'lyric' && lyricWords(raw).length > 0;
}

export function caretPlace(lyrics: string, cursor: number): CaretPlace {
  const at = Math.max(0, Math.min(cursor, lyrics.length));
  const index = lyrics.slice(0, at).split('\n').length - 1;
  const lines = lyrics.split('\n');
  const raw = lines[index];
  const lettered = letteredSections(lyrics);
  const kind = parseLine(raw, lettered).kind;
  const blocks = lyricBlocks(lyrics);
  const found = blocks.findIndex((b) => index >= b.heading && index < b.end);
  const from = found < 0 ? 0 : blocks[found].heading + 1;
  const before = sungLines(lyrics, from, index);
  return {
    index,
    raw,
    words: hasWords(raw, lettered),
    block: found < 0 ? null : found,
    nth: kind === 'section' || kind === 'key' ? null : before.length,
    above: before.length > 0 ? lines[before[before.length - 1]] : '',
  };
}

/** Whether two sections are the same part of the song by name: "Verse 1" and "Verse 2" are, "Verse" and "Chorus" aren't. */
export function samePart(a: LyricBlock, b: LyricBlock): boolean {
  return withoutNumber(a.name) === withoutNumber(b.name);
}

/** The part a section's name is of, as written: "Verse" for "Verse 2". */
export function partName(name: string): string {
  return name.replace(/\s*\d+\s*$/, '') || name;
}

/**
 * The section of the timeline to play while the block of lyrics `block` is written: the one that sings it, or else
 * one that sings another section of the same name, since a second verse is written to the first one's music. Null
 * when the timeline has neither.
 */
export function musicFor(song: Pick<Song, 'sections' | 'lyrics'>, block: number | null): Section | null {
  if (block === null) return null;
  const blocks = lyricBlocks(song.lyrics);
  const linked = blockSections(song, blocks);
  if (!blocks[block]) return null;
  if (linked[block]) return linked[block];
  const like = blocks.findIndex((b, i) => linked[i] !== null && samePart(b, blocks[block]));
  return like < 0 ? null : linked[like];
}
