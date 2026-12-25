import { withStretchedFollowing } from './stretchedTakes';
import type { Clip, HeardWord, Song, Take } from './types';

/**
 * Writing down a sung idea: the words speech recognition heard in a take (on the device, never sent
 * anywhere; modules/song-audio `transcribe`) laid out as lyric lines, to add to the song's lyrics as
 * a draft. Recognition gives words with times, not lines, so lines are guessed from the pauses.
 *
 * The words and their times are also kept on the take (`Take.words`), so they can be read along its
 * clips on the Tracks tab (`wordsOnClip`): a line is found by reading rather than listening.
 */

export type { HeardWord };

/** A pause at least this long starts a new line. */
export const LINE_PAUSE = 0.6;
/** A pause at least this long leaves a blank line, as between verses. */
export const VERSE_PAUSE = 3;
/** A line this many words long ends at the next word, pause or not. */
export const LONGEST_LINE = 10;

function capitalized(line: string): string {
  return line.charAt(0).toUpperCase() + line.slice(1);
}

/**
 * The words as lines: a new line after a pause, at a full stop or question mark once the line has a
 * few words, or when it gets long. A long pause leaves a blank line. Each line starts with a capital.
 */
export function transcriptLines(words: readonly HeardWord[]): string[] {
  const lines: string[] = [];
  let line: string[] = [];
  let lastEnd = -Infinity;
  const end = () => {
    if (line.length > 0) lines.push(capitalized(line.join(' ')));
    line = [];
  };
  for (const w of words) {
    const text = w.text.trim();
    if (!text) continue;
    const pause = w.at - lastEnd;
    if (line.length > 0 && (pause >= LINE_PAUSE || line.length >= LONGEST_LINE)) end();
    // Also after a line a full stop already ended.
    if (line.length === 0 && pause >= VERSE_PAUSE && lines.length > 0) lines.push('');
    line.push(text);
    lastEnd = w.at + w.length;
    if (/[.?!]$/.test(text) && line.length >= 3) end();
  }
  end();
  return lines;
}

/** The draft as lyrics: a heading naming the take, then its lines. */
export function draftLyrics(takeName: string, text: string): string {
  return `[From ${takeName}]\n${text.trim()}`;
}

/** The lyrics with a draft added at the end, after a blank line. */
export function addDraft(lyrics: string, draft: string): string {
  const before = lyrics.replace(/\s+$/, '');
  return before ? `${before}\n\n${draft}\n` : `${draft}\n`;
}

// ==== The words kept on a take ====

/** The words as read from a song file: one without text or a time is dropped, the rest in time order. Absent when none is left. */
export function parseWords(raw: unknown): HeardWord[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const words: HeardWord[] = [];
  for (const w of raw) {
    const r = w && typeof w === 'object' ? (w as Record<string, unknown>) : {};
    const text = typeof r.text === 'string' ? r.text.trim() : '';
    if (!text || typeof r.at !== 'number' || !Number.isFinite(r.at)) continue;
    const length = typeof r.length === 'number' && Number.isFinite(r.length) ? Math.max(0, r.length) : 0;
    words.push({ text, at: Math.max(0, r.at), length });
  }
  words.sort((a, b) => a.at - b.at);
  return words.length > 0 ? words : undefined;
}

/**
 * The song with the words heard in a take kept on it, replacing any heard before, each time rounded to
 * the hundredth so the file stays readable. Unchanged when the take is gone (deleted while it was being
 * written down) or no word was heard.
 */
export function withTakeWords(song: Song, takeId: string, heard: readonly HeardWord[], now: Date): Song {
  const words = parseWords(heard.map((w) => ({ text: w.text, at: Math.round(w.at * 100) / 100, length: Math.round(w.length * 100) / 100 })));
  if (!words || !song.takes.some((t) => t.id === takeId)) return song;
  return { ...song, takes: withStretchedFollowing(song.takes.map((t) => (t.id === takeId ? { ...t, words } : t)), takeId), updatedAt: now.toISOString() };
}

/** How zoomed in the Tracks tab has to be, in pixels a second, before a clip's words are drawn: below it they'd overlap into a smear. */
export const WORDS_LEAST_PPS = 30;

/** A word drawn on a clip, `x` pixels from the clip's left edge. */
export interface PlacedWord {
  text: string;
  x: number;
}

/**
 * The words of a clip's take that it plays, placed along it at `pps` pixels a second, following its trim
 * (`offset` and `length`). A word that would run into the one before is left out rather than drawn over
 * it, `charWidth` being about how wide a letter is drawn. Empty while zoomed out past `WORDS_LEAST_PPS`.
 */
export function wordsOnClip(take: Pick<Take, 'words'> | undefined, clip: Pick<Clip, 'offset' | 'length'>, pps: number, charWidth: number): PlacedWord[] {
  if (!take?.words || pps < WORDS_LEAST_PPS) return [];
  const placed: PlacedWord[] = [];
  let free = 0;
  for (const w of take.words) {
    if (w.at < clip.offset || w.at >= clip.offset + clip.length) continue;
    const x = Math.round((w.at - clip.offset) * pps);
    if (x < free) continue;
    placed.push({ text: w.text, x });
    free = x + (w.text.length + 1) * charWidth;
  }
  return placed;
}
