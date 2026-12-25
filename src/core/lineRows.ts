/**
 * How the line being typed is laid out on the lyrics page (src/ui/song/LineField.tsx): which of its words are on which
 * row once it wraps, so each chord is drawn over its own, and where in the words a tap lands. A place in a line is a number of characters of its
 * words, as in src/core/lineTyping.ts.
 */

/** A row of a wrapped line: the characters `from` up to `to`, `y` down from the line's top. */
export interface LineRow {
  from: number;
  to: number;
  y: number;
}

/** The rows of a line, given how many characters each one drew. The last one takes whatever is left, since a drawing can be a letter behind. */
export function lineRows(drawn: readonly { length: number; y: number }[], length: number): LineRow[] {
  const rows: LineRow[] = [];
  let from = 0;
  for (const d of drawn) {
    if (rows.length > 0 && from >= length) break;
    rows.push({ from, to: Math.min(from + d.length, length), y: d.y });
    from += d.length;
  }
  if (rows.length === 0) return [{ from: 0, to: length, y: 0 }];
  rows[rows.length - 1].to = length;
  return rows;
}

/** The row a place in the line is on. A place where one row ends and the next starts is on the next. */
export function rowAt(rows: readonly LineRow[], at: number): number {
  let row = 0;
  rows.forEach((r, i) => {
    if (r.from <= at) row = i;
  });
  return row;
}

/** Where a word of the line is on the screen, and where in the line's words it starts. */
export interface WordBox {
  offset: number;
  x: number;
  y: number;
  width: number;
  height: number;
}

/**
 * Where a tap at `x`, `y` puts the caret in `words`, given where each of its words is drawn. A finger's tap goes to the nearer end of the word under it, as
 * a tap in any iOS text does; a pointer's (`fine`) goes between the letters it's nearest to.
 */
export function caretAtTap(words: string, boxes: readonly WordBox[], x: number, y: number, fine: boolean): number {
  const away = (from: number, size: number, p: number) => Math.max(from - p, 0, p - from - size);
  let best: WordBox | null = null;
  for (const b of boxes) {
    if (!best) best = b;
    else {
      const down = away(b.y, b.height, y) - away(best.y, best.height, y);
      if (down < 0 || (down === 0 && away(b.x, b.width, x) < away(best.x, best.width, x))) best = b;
    }
  }
  if (!best) return words.length;
  const word = /^\S*/.exec(words.slice(best.offset))![0];
  const drawn = /^\S*\s*/.exec(words.slice(best.offset))![0];
  const along = best.width > 0 ? Math.max(0, Math.min(1, (x - best.x) / best.width)) * drawn.length : 0;
  return best.offset + (fine ? Math.min(Math.round(along), word.length) : along < word.length / 2 ? 0 : word.length);
}
