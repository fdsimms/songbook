import { letteredSections, parseLine } from './chords';

/**
 * Moving a line of the lyrics, or a whole section, to somewhere else in them (a lyric line lifted by touch and hold
 * and dropped on the reading view). A section heading carries its lines and the blank lines after them; a line
 * on its own moves by itself and may land in another section. Everything is in line numbers of the lyrics'
 * text, and the chords go with their words because they are written into the line.
 */
export interface LineUnit {
  from: number;
  count: number;
}

/** What lifting `line` moves: the line, or for a heading the heading and everything up to the next heading. Null for a blank line or one that isn't there. */
export function unitAt(lyrics: string, line: number): LineUnit | null {
  const lines = lyrics.split('\n');
  if (line < 0 || line >= lines.length) return null;
  const lettered = letteredSections(lyrics);
  const kind = parseLine(lines[line], lettered).kind;
  if (kind === 'blank') return null;
  if (kind !== 'section') return { from: line, count: 1 };
  let end = line + 1;
  while (end < lines.length && parseLine(lines[end], lettered).kind !== 'section') end++;
  return { from: line, count: end - line };
}

/** The line numbers left once the unit is lifted out, which a slot is counted in. */
function restOf(total: number, unit: LineUnit): number[] {
  const rest: number[] = [];
  for (let i = 0; i < total; i++) if (i < unit.from || i >= unit.from + unit.count) rest.push(i);
  return rest;
}

/**
 * The line a finger at `y` points at, and whether it's on that line's lower half. Between two lines (the gap after a
 * section, or its heading's block) it is the nearer one, so a line carried across a gap doesn't jump to the end.
 * Null with no lines, or with the finger above the first or below the last of them.
 */
export function lineUnder(boxes: ReadonlyMap<number, { y: number; h: number }>, y: number): { line: number; after: boolean } | null {
  let above: { line: number; from: number } | null = null;
  let below: { line: number; from: number } | null = null;
  for (const [line, b] of boxes) {
    if (y >= b.y && y < b.y + b.h) return { line, after: y > b.y + b.h / 2 };
    if (y >= b.y + b.h && (!above || y - b.y - b.h < above.from)) above = { line, from: y - b.y - b.h };
    if (y < b.y && (!below || b.y - y < below.from)) below = { line, from: b.y - y };
  }
  if (!above || !below) return null;
  return above.from <= below.from ? { line: above.line, after: true } : { line: below.line, after: false };
}

/**
 * Where a lifted unit lands, as a slot: the place among the other lines it goes in front of (0 is the top, and
 * the number of other lines is the end). `over` is the line the finger is on and `after` whether it is on that
 * line's lower half; with no line under it, `after` says whether it is past the end or before the start. A section
 * only lands between sections, at the nearest of them to where the finger points.
 */
export function slotFor(lyrics: string, unit: LineUnit, over: number | null, after: boolean): number {
  const lines = lyrics.split('\n');
  const rest = restOf(lines.length, unit);
  let want: number;
  if (over === null) want = after ? rest.length : 0;
  else if (over >= unit.from && over < unit.from + unit.count) return unit.from;
  else want = rest.indexOf(over) + (after ? 1 : 0);
  if (lines[unit.from] === undefined) return want;
  const lettered = letteredSections(lyrics);
  const kindAt = (p: number) => parseLine(lines[rest[p]], lettered).kind;
  if (parseLine(lines[unit.from], lettered).kind !== 'section') {
    // The blank lines that end a section are the gap after it, so a line put at its end goes in before them.
    if (want === rest.length || kindAt(want) === 'section') while (want > 0 && kindAt(want - 1) === 'blank') want--;
    return want;
  }
  let best = rest.length;
  for (let p = 0; p < rest.length; p++) {
    if (kindAt(p) === 'section' && Math.abs(p - want) < Math.abs(best - want)) best = p;
  }
  return best;
}

/** The lyrics with the unit moved to the slot (`slotFor`). Unchanged when the unit isn't there. */
export function moveUnit(lyrics: string, unit: LineUnit, slot: number): string {
  const lines = lyrics.split('\n');
  if (unit.from < 0 || unit.count < 1 || unit.from + unit.count > lines.length) return lyrics;
  const lifted = lines.splice(unit.from, unit.count);
  const at = Math.max(0, Math.min(lines.length, slot));
  lines.splice(at, 0, ...lifted);
  return lines.join('\n');
}

/**
 * Where the room is made for a unit held over `slot`: right after or right before one of the lines `shown` (the ones with a
 * place on screen, in any order; a blank line between two sections has none). Null when nothing else is shown.
 */
export function roomFor(total: number, unit: LineUnit, slot: number, shown: Iterable<number>): { line: number; side: 'before' | 'after' } | null {
  const rest = restOf(total, unit);
  const drawn = [...shown].filter((line) => rest.includes(line)).sort((a, b) => a - b);
  if (drawn.length === 0) return null;
  const above = drawn.filter((line) => rest.indexOf(line) < slot);
  return above.length > 0 ? { line: above[above.length - 1], side: 'after' } : { line: drawn[0], side: 'before' };
}
