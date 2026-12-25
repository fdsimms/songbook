import { caretPlace, sungLines } from './caretPlace';
import { stripChords } from './chords';

/**
 * Cut up, one of the writing tools (src/core/slash.ts): two lines taken apart into their words, to put back together another way
 * (src/ui/song/CutUpPanel.tsx). What's made is kept as another version of the line it started from
 * (src/core/alternates.ts), so the line itself never changes. Every word is one the writer wrote.
 */

export interface CutPiece {
  id: number;
  text: string;
  /** Which line it was cut from, 0 first, which colors it. */
  line: number;
}

/** The lines to cut: `base`, the caret's own or else the nearest above it, which a version is filed under, and the one above that (below, for the first line of all). Both as written. */
export function linesToCut(lyrics: string, cursor: number): { base: string; other: string } {
  const lines = lyrics.split('\n');
  const place = caretPlace(lyrics, cursor);
  const sung = sungLines(lyrics);
  const upTo = sung.filter((i) => i <= place.index);
  const base = upTo.pop() ?? sung[0];
  if (base === undefined) return { base: '', other: '' };
  const other = upTo.pop() ?? sung.find((i) => i > base);
  return { base: lines[base], other: other === undefined ? '' : lines[other] };
}

/** The words of a line as pieces, chords and the punctuation around them off. The word that started the line loses its capital, unless it's an "I". */
export function cut(raw: string, line: number, firstId: number): CutPiece[] {
  return stripChords(raw)
    .split(/\s+/)
    .map((w) => w.replace(/^[^\p{L}\p{N}'’]+|[^\p{L}\p{N}'’]+$/gu, ''))
    .filter(Boolean)
    .map((w, i) => ({ id: firstId + i, line, text: i === 0 && !/^I(?!\p{L})/u.test(w) ? w[0].toLowerCase() + w.slice(1) : w }));
}

/** The pieces as a line, starting with a capital when `base` does. */
export function joined(pieces: readonly CutPiece[], base: string): string {
  const line = pieces.map((p) => p.text).join(' ');
  const first = /\p{L}/u.exec(stripChords(base))?.[0] ?? '';
  return first && first !== first.toLowerCase() ? line.charAt(0).toUpperCase() + line.slice(1) : line;
}
