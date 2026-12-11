/**
 * Writing down a sung idea: the words speech recognition heard in a take (on the device, never sent
 * anywhere; modules/song-audio `transcribe`) laid out as lyric lines, to add to the song's lyrics as
 * a draft. Recognition gives words with times, not lines, so lines are guessed from the pauses.
 */

/** A word heard, `at` seconds into the take, lasting `length`. */
export interface HeardWord {
  text: string;
  at: number;
  length: number;
}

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
