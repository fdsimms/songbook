import { letteredSections, parseLine } from './chords';
import { rhymeScheme } from './rhymeScheme';
import type { RhymeOverride, SongSummary } from './types';
import { lastWord, lineSyllables, lyricWords } from './words';

/**
 * Slash commands in Focus writing (src/ui/song/FocusWriting.tsx): a "/" at the start of an empty line opens
 * a short list, and the command runs on the last word of the line above, or on a word typed after it
 * ("/rhymes down"). Every command looks something up or measures something, except /note, which adds what you
 * typed after it to the song's Notes. None writes a lyric, and the "/command" text is taken back out of the
 * lyrics when it runs. The writing tools (`TOOLS`) are commands too, so typing one opens it. The Tools button
 * shows them all without typing (src/ui/song/ToolsBar.tsx).
 */

/** The commands that show something in place of the bar. */
export type LookUpName = 'rhymes' | 'count' | 'scheme' | 'stress' | 'used' | 'note';

/** The writing tools: Shape shows the line to match as blocks (lineShape.ts), Sounds colors the words that sound alike (soundMarks.ts), and Deal offers lines from Scraps (scrapDeal.ts). */
export const TOOLS = ['shape', 'sounds', 'deal', 'cut', 'timer'] as const;
export type ToolName = (typeof TOOLS)[number];

export type SlashName = LookUpName | ToolName;

export function isTool(name: SlashName): name is ToolName {
  return (TOOLS as readonly string[]).includes(name);
}

export const SLASH_COMMANDS: readonly { name: SlashName; hint: string }[] = [
  { name: 'rhymes', hint: 'Rhymes for the last word, or one you type' },
  { name: 'count', hint: 'Syllables for every line' },
  { name: 'scheme', hint: 'Rhyme letters down the margin' },
  { name: 'stress', hint: 'Stress pattern of the line above' },
  { name: 'used', hint: 'Where a word shows up in your other songs' },
  { name: 'note', hint: "Add a note to this song's Notes, not the lyrics" },
  { name: 'shape', hint: 'The syllables of the line to match' },
  { name: 'sounds', hint: 'Colors the words that sound alike' },
  { name: 'deal', hint: 'Lines from Scraps that could go here' },
  { name: 'cut', hint: 'Two lines as words to put together another way' },
  { name: 'timer', hint: 'Write for a few minutes without stopping' },
];

export interface Slash {
  /** The line's span in the lyrics: where "/rhymes down" starts and ends. */
  start: number;
  end: number;
  /** What was typed after the slash, before any space: "rh". */
  query: string;
  /** The word typed after the command, as written; empty when there's none. */
  arg: string;
  /** The commands `query` could be the start of, in list order; never empty. */
  matches: typeof SLASH_COMMANDS;
}

/**
 * The slash command being typed on the caret's line, or null. Only a line that starts with "/" counts, so
 * "and/or" in a lyric never opens the list, and so does not a line with nothing that could follow the
 * slash ("/ I love you"), which stays an ordinary line.
 */
export function slashAt(lyrics: string, cursor: number): Slash | null {
  const at = Math.max(0, Math.min(cursor, lyrics.length));
  const start = lyrics.lastIndexOf('\n', at - 1) + 1;
  const brk = lyrics.indexOf('\n', start);
  const end = brk < 0 ? lyrics.length : brk;
  const m = /^\/([a-z]*)(?:[ \t]+(.*))?$/i.exec(lyrics.slice(start, end));
  // "/ I love you" is a lyric: a command's name comes right after the slash.
  if (!m || (m[1] === '' && m[2] !== undefined)) return null;
  const query = m[1].toLowerCase();
  const matches = SLASH_COMMANDS.filter((c) => c.name.startsWith(query));
  if (matches.length === 0) return null;
  return { start, end, query, arg: (m[2] ?? '').trim(), matches };
}

/** The lyrics with the "/command" text taken out of its line, and where the caret goes. */
export function withoutSlash(lyrics: string, slash: Slash): { lyrics: string; cursor: number } {
  return { lyrics: lyrics.slice(0, slash.start) + lyrics.slice(slash.end), cursor: slash.start };
}

/**
 * The slash command Return was just pressed on: `next` is `previous` with a line break typed at the end of
 * the command, which is how a multiline input reports Return. Null for any other edit.
 */
export function slashSubmitted(previous: string, next: string, cursor: number): Slash | null {
  const slash = slashAt(previous, cursor);
  if (!slash || cursor !== slash.end) return null;
  return next === `${previous.slice(0, slash.end)}\n${previous.slice(slash.end)}` ? slash : null;
}

/** The nearest line of words above `lineStart`, chords still in it; empty when there's none. */
export function lineAbove(lyrics: string, lineStart: number): string {
  const lettered = letteredSections(lyrics);
  const lines = lyrics.slice(0, lineStart).split('\n');
  // The last entry is the (empty) text before the caret's own line start.
  for (let i = lines.length - 1; i >= 0; i--) {
    const parsed = parseLine(lines[i], lettered);
    if (parsed.kind === 'lyric' && lyricWords(lines[i]).length > 0) return lines[i];
  }
  return '';
}

/** The word a command works on: the one typed after it, else the last word of the line above. Empty when there's neither. */
export function commandWord(lyrics: string, slash: Slash): string {
  const typed = lyricWords(slash.arg);
  if (typed.length > 0) return typed[typed.length - 1];
  return lastWord(lineAbove(lyrics, slash.start));
}

/** The lyrics with `word` put in at `cursor`, a space before it unless it starts a line or follows one. */
export function insertWord(lyrics: string, cursor: number, word: string): { lyrics: string; cursor: number } {
  const at = Math.max(0, Math.min(cursor, lyrics.length));
  const before = at > 0 && !/\s/.test(lyrics[at - 1]) ? ' ' : '';
  const put = before + word;
  return { lyrics: lyrics.slice(0, at) + put + lyrics.slice(at), cursor: at + put.length };
}

export interface Gutter {
  /** Syllables, for a line of words; null for a heading, a blank line, or a line with none. */
  count: number | null;
  /** The line's rhyme letter (`rhymeScheme`); null when it rhymes with nothing. */
  letter: string | null;
}

/** What each line of the lyrics shows in the margin of Focus writing for /count and /scheme, one entry per line. */
export function gutters(lyrics: string, overrides: readonly RhymeOverride[], show: { count: boolean; scheme: boolean }): Gutter[] {
  const lettered = letteredSections(lyrics);
  const letters = show.scheme ? rhymeScheme(lyrics, overrides) : [];
  return lyrics.split('\n').map((raw, i) => {
    const isLyric = parseLine(raw, lettered).kind === 'lyric';
    const n = show.count && isLyric ? lineSyllables(raw) : 0;
    return { count: n > 0 ? n : null, letter: letters[i] ?? null };
  });
}

export interface UsedHit {
  songId: string;
  title: string;
  /** The line the words are in, chords taken out. */
  line: string;
}

export const USED_LIMIT = 6;

/**
 * Lines of your other songs that have `words` in them, as whole words and in that order. `more` counts the
 * matches past `limit`, so the screen can say so rather than cut them off.
 */
export function usedIn(songs: readonly SongSummary[], words: string, exceptId: string, limit = USED_LIMIT): { hits: UsedHit[]; more: number } {
  const needle = lyricWords(words).join(' ');
  if (!needle) return { hits: [], more: 0 };
  const hits: UsedHit[] = [];
  let total = 0;
  for (const song of songs) {
    if (song.id === exceptId) continue;
    for (const line of song.lyricLines) {
      if (!` ${lyricWords(line).join(' ')} `.includes(` ${needle} `)) continue;
      total++;
      if (hits.length < limit) hits.push({ songId: song.id, title: song.title, line });
    }
  }
  return { hits, more: total - hits.length };
}

/** The song's Notes with `text` added as a line of its own; unchanged when `text` is blank. */
export function withNote(notes: string, text: string): string {
  const note = text.trim();
  if (!note) return notes;
  const kept = notes.replace(/\s+$/, '');
  return kept ? `${kept}\n${note}` : note;
}

/**
 * A command run from Tools: none is typed, so no text is taken out of the lyrics, and it works on the line
 * above the caret's own line.
 */
export function untypedSlash(lyrics: string, cursor: number): Slash {
  const at = Math.max(0, Math.min(cursor, lyrics.length));
  const start = lyrics.lastIndexOf('\n', at - 1) + 1;
  return { start, end: start, query: '', arg: '', matches: SLASH_COMMANDS };
}

/** The last few words of a line, once each, for choosing which one /rhymes or /used works on. */
export function wordChoices(line: string, limit = 4): string[] {
  const out: string[] = [];
  for (const w of lyricWords(line).reverse()) {
    if (!out.includes(w)) out.push(w);
    if (out.length === limit) break;
  }
  return out.reverse();
}

/**
 * `word` put in at `cursor` in place of `previous` when that is what ends just before the caret (the rhyme
 * tapped a moment ago), so trying several rhymes leaves one word on the line, not all of them.
 */
export function replaceWord(lyrics: string, cursor: number, previous: string, word: string): { lyrics: string; cursor: number } {
  const at = Math.max(0, Math.min(cursor, lyrics.length));
  if (previous && lyrics.slice(at - previous.length, at) === previous) {
    const from = at - previous.length;
    return { lyrics: lyrics.slice(0, from) + word + lyrics.slice(at), cursor: from + word.length };
  }
  return insertWord(lyrics, at, word);
}
