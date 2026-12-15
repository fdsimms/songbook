/**
 * Focus writing (src/ui/song/FocusWriting.tsx): the lyrics on a bare page, with every line but the one
 * being written faded back when Spotlight is on. The input draws its own text transparent over a copy
 * of the lyrics, and this says which part of the copy is the line the caret is in.
 */

export type FocusSpan = {
  /** The text of the line, with its line break when it has one, so the copy wraps exactly as the input does. */
  text: string;
  /** The line the caret is in. */
  current: boolean;
};

/** The lyrics split by line, marking the one `cursor` (a character offset) is in. A caret at a line's end belongs to that line. */
export function focusSpans(lyrics: string, cursor: number): FocusSpan[] {
  const at = Math.max(0, Math.min(cursor, lyrics.length));
  const spans: FocusSpan[] = [];
  let start = 0;
  for (;;) {
    const brk = lyrics.indexOf('\n', start);
    const end = brk < 0 ? lyrics.length : brk;
    spans.push({ text: brk < 0 ? lyrics.slice(start) : lyrics.slice(start, brk + 1), current: at >= start && at <= end });
    if (brk < 0) return spans;
    start = brk + 1;
  }
}

/** How many lines have words on them: the count the page shows. */
export function writtenLines(lyrics: string): number {
  return lyrics.split('\n').filter((l) => l.trim()).length;
}
