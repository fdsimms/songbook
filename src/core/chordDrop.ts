import { brackets, isChordMark } from './chords';

/**
 * Puts a chord on the text at `offset` in a line's words (the line with its chords left out), which is where a
 * chord dragged onto a word lands: just before that word. A chord already standing there is replaced, so
 * dropping another on the same word changes it rather than stacking two. Returns the lyrics, unchanged when the
 * line or offset isn't there.
 */
export function placeChordAt(lyrics: string, line: number, offset: number, chord: string): string {
  const lines = lyrics.split('\n');
  const raw = lines[line];
  if (raw === undefined || offset < 0) return lyrics;
  const mark = `[${chord.trim()}]`;
  // Each chord in the line, and how many characters of plain text come before it.
  const found: { start: number; end: number; plain: number }[] = [];
  let taken = 0;
  let last = 0;
  const re = brackets();
  for (let m = re.exec(raw); m; m = re.exec(raw)) {
    if (!isChordMark(m[1])) continue;
    taken += m.index - last;
    found.push({ start: m.index, end: m.index + m[0].length, plain: taken });
    last = m.index + m[0].length;
  }
  const total = taken + (raw.length - last);
  if (offset > total) return lyrics;
  // The raw position that has `offset` characters of plain text before it, just after any chords standing there.
  const here = found.filter((f) => f.plain === offset);
  let at: number;
  if (here.length > 0) at = here[0].start;
  else {
    const before = found.filter((f) => f.plain < offset);
    const shift = before.reduce((n, f) => n + (f.end - f.start), 0);
    at = offset + shift;
  }
  const end = here.length > 0 ? here[here.length - 1].end : at;
  lines[line] = raw.slice(0, at) + mark + raw.slice(end);
  return lines.join('\n');
}

/**
 * Whether a finger that went down on a chord in the strip and has moved by (`dx`, `dy`) is lifting the chord
 * (up, toward the lyrics) rather than swiping the strip sideways to see more chords. Until it is, the strip scrolls.
 */
export function liftsChord(dx: number, dy: number): boolean {
  return dy <= -LIFT_DISTANCE && -dy > Math.abs(dx);
}

/** How far up, in points, a chord has to be dragged before it comes off the strip. */
const LIFT_DISTANCE = 10;
