/**
 * What changed between two versions of the lyrics, line by line, for Compare: each line of either,
 * in order, marked as in both, only in the first (taken out) or only in the second (added). A line
 * changed in place reads as one taken out and one added, which is how a person reads a rewrite.
 *
 * Lines are compared without the spaces they end in. Blank lines are kept, so verses stay apart on the
 * screen, but never count as taken out or added.
 */

export type DiffLine = { kind: 'same' | 'removed' | 'added'; text: string };

function linesOf(text: string): string[] {
  return text === '' ? [] : text.split('\n').map((l) => l.replace(/\s+$/, ''));
}

/** The longest common run of lines, by the usual table: `[i][j]` is its length for `a` from line i and `b` from line j. */
export function longestRuns(a: readonly string[], b: readonly string[]): number[][] {
  const longest: number[][] = Array.from({ length: a.length + 1 }, () => new Array<number>(b.length + 1).fill(0));
  for (let i = a.length - 1; i >= 0; i--) {
    for (let j = b.length - 1; j >= 0; j--) {
      longest[i][j] = a[i] === b[j] ? longest[i + 1][j + 1] + 1 : Math.max(longest[i + 1][j], longest[i][j + 1]);
    }
  }
  return longest;
}

/** The lines of `from` and `to` in order, each marked (the longest run of lines both share stays put). */
export function lineDiff(from: string, to: string): DiffLine[] {
  const a = linesOf(from);
  const b = linesOf(to);
  // Lines both start and end with need no table: a long song with one verse rewritten stays quick.
  let start = 0;
  while (start < a.length && start < b.length && a[start] === b[start]) start++;
  let endA = a.length;
  let endB = b.length;
  while (endA > start && endB > start && a[endA - 1] === b[endB - 1]) {
    endA--;
    endB--;
  }
  const midA = a.slice(start, endA);
  const midB = b.slice(start, endB);
  const longest = longestRuns(midA, midB);
  const out: DiffLine[] = a.slice(0, start).map((text) => ({ kind: 'same', text }));
  let i = 0;
  let j = 0;
  // Within a changed stretch the lines taken out come before the ones that replace them.
  while (i < midA.length || j < midB.length) {
    if (i < midA.length && j < midB.length && midA[i] === midB[j]) {
      out.push({ kind: 'same', text: midA[i] });
      i++;
      j++;
    } else if (j >= midB.length || (i < midA.length && longest[i + 1][j] >= longest[i][j + 1])) {
      out.push({ kind: midA[i].trim() ? 'removed' : 'same', text: midA[i] });
      i++;
    } else {
      out.push({ kind: midB[j].trim() ? 'added' : 'same', text: midB[j] });
      j++;
    }
  }
  return [...out, ...a.slice(endA).map((text): DiffLine => ({ kind: 'same', text }))];
}

/** How many lines a diff takes out and adds. */
export function diffCounts(diff: readonly DiffLine[]): { removed: number; added: number } {
  return { removed: diff.filter((l) => l.kind === 'removed').length, added: diff.filter((l) => l.kind === 'added').length };
}

/** "1 line" or "3 lines". */
function lines(n: number): string {
  return `${n} ${n === 1 ? 'line' : 'lines'}`;
}

/** The diff in a sentence: "2 lines taken out and 2 added.", "1 line added.", "No lines changed." */
export function diffSummary(diff: readonly DiffLine[]): string {
  const { removed, added } = diffCounts(diff);
  if (removed === 0 && added === 0) return 'No lines changed.';
  if (removed === 0) return `${lines(added)} added.`;
  if (added === 0) return `${lines(removed)} taken out.`;
  return `${lines(removed)} taken out and ${added} added.`;
}
