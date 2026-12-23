import { longestRuns } from './lineDiff';

/**
 * Words changed on two devices since `base`, put together a line at a time, so a verse written on the
 * iPhone and a word fixed on the Mac are both kept. Lyrics used to be one value, and whichever device
 * saved last replaced everything the other had written.
 *
 * - Lines changed, added or taken out on one side only are taken from that side.
 * - Lines added at the same place on both sides are both kept, the other device's first.
 * - Lines changed on both sides, in different ways, keep this side's, and `lost` says words of the
 *   other's were left out. `Library.saveSong` then keeps the other's lyrics in History.
 */
export interface MergedText {
  text: string;
  lost: boolean;
}

/** Lines `start` to `end` of the base (none, when they're equal: an addition before `start`) replaced by `lines`. */
interface Hunk {
  start: number;
  end: number;
  lines: string[];
}

/** No words is no lines, so two devices that each started writing in an empty song both add to it. */
function linesOf(text: string): string[] {
  return text === '' ? [] : text.split('\n');
}

/** Which line of `b` each line of `a` is, for the longest run of lines both share. */
function matches(a: readonly string[], b: readonly string[]): [number, number][] {
  const longest = longestRuns(a, b);
  const out: [number, number][] = [];
  let i = 0;
  let j = 0;
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) out.push([i++, j++]);
    else if (longest[i + 1][j] >= longest[i][j + 1]) i++;
    else j++;
  }
  return out;
}

function hunksOf(base: readonly string[], changed: readonly string[]): Hunk[] {
  const out: Hunk[] = [];
  let i = 0;
  let j = 0;
  for (const [mi, mj] of [...matches(base, changed), [base.length, changed.length] as [number, number]]) {
    if (mi > i || mj > j) out.push({ start: i, end: mi, lines: changed.slice(j, mj) });
    i = mi + 1;
    j = mj + 1;
  }
  return out;
}

/** Whether two changes touch the same lines. An addition beside a changed line doesn't; one inside a changed stretch does. */
function overlap(a: Hunk, b: Hunk): boolean {
  return a.start < b.end && b.start < a.end;
}

/** Whether `lines` begin with `start`, whose last line can be one still being typed. */
function begins(lines: readonly string[], start: readonly string[]): boolean {
  const last = start.length - 1;
  return start.length <= lines.length && start.every((l, i) => (i === last ? lines[i].startsWith(l) : lines[i] === l));
}

/**
 * The changes of one side without the additions the other already has at the same place. A save that
 * wrote the file and then failed leaves the words typed here on both sides, one of them further along:
 * those are one addition, not two.
 */
function without(hunks: readonly Hunk[], other: readonly Hunk[]): Hunk[] {
  return hunks.filter((h) => h.start !== h.end || !other.some((o) => (o.start === h.start && begins(o.lines, h.lines)) || (o.end === h.end && o.end > o.start && o.lines.slice(-h.lines.length).join('\n') === h.lines.join('\n'))));
}

/** The base's lines `start` to `end` as one side has them. */
function sideOf(base: readonly string[], hunks: readonly Hunk[], start: number, end: number): string[] {
  const out: string[] = [];
  let at = start;
  for (const h of hunks) {
    out.push(...base.slice(at, h.start), ...h.lines);
    at = h.end;
  }
  return [...out, ...base.slice(at, end)];
}

export function mergeText(base: string, ours: string, theirs: string): MergedText {
  if (ours === base || ours === theirs) return { text: theirs, lost: false };
  if (theirs === base) return { text: ours, lost: false };
  const b = linesOf(base);
  const mineAll = hunksOf(b, linesOf(ours));
  const t = without(hunksOf(b, linesOf(theirs)), mineAll);
  const o = without(mineAll, t);
  const out: string[] = [];
  let lost = false;
  let at = 0;
  while (o.length > 0 || t.length > 0) {
    const start = Math.min(o[0]?.start ?? Infinity, t[0]?.start ?? Infinity);
    // Every change that touches the first one, or touches one that does.
    let stretch: Hunk = { start, end: start, lines: [] };
    const mine: Hunk[] = [];
    const other: Hunk[] = [];
    const take = (from: Hunk[], into: Hunk[]): boolean => {
      const next = from[0];
      if (!next) return false;
      const first = mine.length + other.length === 0;
      // Two additions at one place are one stretch too, so their order is decided below.
      const samePlace = next.start === next.end && stretch.start === stretch.end && next.start === stretch.start;
      if (first ? next.start !== start : !samePlace && !overlap(next, stretch)) return false;
      into.push(from.shift()!);
      stretch = { ...stretch, end: Math.max(stretch.end, next.end) };
      return true;
    };
    // An addition goes in ahead of a change that starts at the same line: it was made before that line.
    const additionFirst = (t[0]?.start === start && t[0].start === t[0].end) || o[0]?.start !== start;
    if (additionFirst) take(t, other);
    else take(o, mine);
    while (take(o, mine) || take(t, other));
    out.push(...b.slice(at, stretch.start));
    at = stretch.end;
    const oursNow = sideOf(b, mine, stretch.start, stretch.end);
    const theirsNow = sideOf(b, other, stretch.start, stretch.end);
    if (mine.length === 0) out.push(...theirsNow);
    else if (other.length === 0 || oursNow.join('\n') === theirsNow.join('\n')) out.push(...oursNow);
    else if (stretch.start === stretch.end) out.push(...theirsNow, ...oursNow);
    else {
      out.push(...oursNow);
      if (theirsNow.some((line) => line.trim() && !oursNow.includes(line) && !b.slice(stretch.start, stretch.end).includes(line))) lost = true;
    }
  }
  return { text: [...out, ...b.slice(at)].join('\n'), lost };
}

/**
 * Where the caret goes when the words under it are replaced by `to` with another device's lines in them:
 * the same place in the same line. iOS would keep it as far from the end as it was, so a verse arriving
 * below the line being typed would move the caret down into it.
 */
export function caretAfter(from: string, to: string, caret: number): number {
  const before = from.slice(0, caret).split('\n');
  const line = before.length - 1;
  const column = before[line].length;
  const now = to.split('\n');
  const startOf = (n: number) => now.slice(0, n).reduce((sum, l) => sum + l.length + 1, 0);
  const pairs = matches(from.split('\n'), now);
  const same = pairs.find(([i]) => i === line);
  if (same) return startOf(same[1]) + column;
  // The caret's own line changed too: the line after the last one before it that's still there.
  const last = pairs.filter(([i]) => i < line).pop();
  const at = Math.min(now.length - 1, last ? last[1] + (line - last[0]) : line);
  return Math.min(to.length, startOf(at) + Math.min(column, now[at].length));
}

/** Changing `a` into `b` in one place: how many characters it takes, and where in `b` it ends. */
function changeOf(a: string, b: string): { size: number; end: number } {
  const most = Math.min(a.length, b.length);
  let start = 0;
  while (start < most && a[start] === b[start]) start++;
  let same = 0;
  while (same < most - start && a[a.length - 1 - same] === b[b.length - 1 - same]) same++;
  return { size: Math.max(a.length, b.length) - start - same, end: b.length - same };
}

/**
 * What the words are after `typed` came from a field that held `before` when another device's lines
 * arrived and made them `after`. A key pressed in that moment reports the field's text as it was, without
 * those lines, and saving that would take them out again. For one of those, `caret` is where the caret goes
 * in `text`, which the field doesn't show yet; otherwise it's null, and the field is right as it is.
 */
export function typedOver(before: string, after: string, typed: string): { text: string; caret: number | null } {
  const change = changeOf(before, typed);
  if (changeOf(after, typed).size <= change.size) return { text: typed, caret: null };
  const { text } = mergeText(before, typed, after);
  return { text, caret: caretAfter(typed, text, change.end) };
}
