import { letteredSections, parseLine } from './chords';

/**
 * The lyrics edited as text (src/ui/song/LyricsText.tsx): the input draws its own text transparent over a copy of it
 * with the headings as pills (src/ui/song/SectionTokens.tsx), and this says which part of the copy is the line the
 * caret is in, which is shown as written.
 */

export type FocusSpan = {
  /** The text of the line, with its line break when it has one, so the copy wraps exactly as the input does. */
  text: string;
  /** The line the caret is in. */
  current: boolean;
  /** The name when the line is a section heading ("Verse" for "[Verse]"), read the way the chord sheet reads it (`parseLine`), else null. */
  section: string | null;
};

/**
 * The lyrics split by line, marking the one `cursor` (a character offset) is in. A caret at a line's end belongs to that line.
 * A null `cursor` is no caret (the input isn't focused), so no line is the current one.
 */
export function focusSpans(lyrics: string, cursor: number | null): FocusSpan[] {
  const at = cursor === null ? -1 : Math.max(0, Math.min(cursor, lyrics.length));
  const lettered = letteredSections(lyrics);
  const spans: FocusSpan[] = [];
  let start = 0;
  for (;;) {
    const brk = lyrics.indexOf('\n', start);
    const end = brk < 0 ? lyrics.length : brk;
    const line = parseLine(lyrics.slice(start, end), lettered);
    spans.push({
      text: brk < 0 ? lyrics.slice(start) : lyrics.slice(start, brk + 1),
      current: at >= start && at <= end,
      section: line.kind === 'section' ? line.name : null,
    });
    if (brk < 0) return spans;
    start = brk + 1;
  }
}
