/**
 * Atom's text shortcuts, for the lyrics and every other box of text: several selections at once (⌘D adds the
 * next match, ⌃⌘G every match, ⌃⇧↑ a caret on the line above), typing into all of them, and moving,
 * duplicating, deleting and joining lines. A text field on the phone holds one selection, so src/state/textEditing.ts
 * gives the field the newest one (`native`) and draws the others over it; what the field reports typing is
 * worked out here (`typed`) and done at every selection.
 *
 * Positions are UTF-16 offsets, as a TextInput's selection is.
 */

/** A selection: `anchor` stays put while Shift extends it, `head` is where the caret is. Equal is a caret. */
export interface Range {
  anchor: number;
  head: number;
}

export interface TextState {
  text: string;
  /** In the order they were added, so the last is the newest: the field's own selection, and what ⌘D searches from. */
  ranges: Range[];
  /** ⌘D started from a caret, so it matches whole words only ("in" doesn't find "inside"), as Atom does. */
  words: boolean;
}

export const startOf = (r: Range) => Math.min(r.anchor, r.head);
export const endOf = (r: Range) => Math.max(r.anchor, r.head);
const caret = (at: number): Range => ({ anchor: at, head: at });
const isEmpty = (r: Range) => r.anchor === r.head;
const clamp = (n: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, n));

/** A box of text with one caret. */
export function single(text: string, start: number, end = start): TextState {
  const s = clamp(start, 0, text.length);
  return { text, ranges: [{ anchor: s, head: clamp(end, s, text.length) }], words: false };
}

/** The selection the field itself shows. */
export function native(state: TextState): { start: number; end: number } {
  const r = state.ranges[state.ranges.length - 1] ?? caret(0);
  return { start: startOf(r), end: endOf(r) };
}

/** Every selection but the field's own, the ones drawn over it. */
export function others(state: TextState): Range[] {
  return state.ranges.slice(0, -1);
}

// ==== selections ====

function overlap(a: Range, b: Range): boolean {
  const [as, ae, bs, be] = [startOf(a), endOf(a), startOf(b), endOf(b)];
  if (isEmpty(a)) return as >= bs && as <= be;
  if (isEmpty(b)) return bs >= as && bs <= ae;
  return as < be && bs < ae;
}

/**
 * Merges selections that overlap, and a caret inside or at the edge of another selection, into one, which takes
 * the later one's place in the order (and its direction), so the newest stays last.
 */
export function normalize(ranges: readonly Range[], length: number): Range[] {
  let out: Range[] = [];
  for (const raw of ranges) {
    let r = { anchor: clamp(raw.anchor, 0, length), head: clamp(raw.head, 0, length) };
    const kept: Range[] = [];
    for (const had of out) {
      if (!overlap(had, r)) {
        kept.push(had);
        continue;
      }
      const s = Math.min(startOf(had), startOf(r));
      const e = Math.max(endOf(had), endOf(r));
      r = r.head < r.anchor ? { anchor: e, head: s } : { anchor: s, head: e };
    }
    out = [...kept, r];
  }
  return out.length ? out : [caret(0)];
}

function withRanges(state: TextState, ranges: Range[], words = state.words): TextState {
  return { text: state.text, ranges: normalize(ranges, state.text.length), words };
}

/** The field moved its selection (a click, an arrow key, ⌘A): one selection again, unless it's where the newest already is. */
export function selected(state: TextState, start: number, end: number): TextState {
  const n = native(state);
  if (n.start === start && n.end === end) return state;
  return single(state.text, start, end);
}

/** Back to one selection, the newest (Escape). */
export function collapse(state: TextState): TextState {
  return { ...state, ranges: state.ranges.slice(-1) };
}

// ==== words and lines ====

const WORD = /[\p{L}\p{M}\p{N}_]/u;

/** Whether the character at `i` is part of a word. An apostrophe between letters is ("don't"). */
function wordChar(text: string, i: number): boolean {
  const ch = text[i];
  if (ch === undefined) return false;
  if (WORD.test(ch)) return true;
  return (ch === "'" || ch === '’') && WORD.test(text[i - 1] ?? '') && WORD.test(text[i + 1] ?? '');
}

/** The word the caret is in or just after, or null where there's none. */
export function wordAt(text: string, at: number): Range | null {
  let s = at;
  if (!wordChar(text, s)) {
    if (!wordChar(text, s - 1)) return null;
    s -= 1;
  }
  let e = s;
  while (s > 0 && wordChar(text, s - 1)) s--;
  while (e < text.length && wordChar(text, e)) e++;
  return { anchor: s, head: e };
}

function lineStart(text: string, at: number): number {
  return text.lastIndexOf('\n', at - 1) + 1;
}

function lineEnd(text: string, at: number): number {
  const i = text.indexOf('\n', at);
  return i < 0 ? text.length : i;
}

/** Where each line starts. */
function starts(text: string): number[] {
  const out = [0];
  for (let i = text.indexOf('\n'); i >= 0; i = text.indexOf('\n', i + 1)) out.push(i + 1);
  return out;
}

function lineIndex(lineStarts: readonly number[], at: number): number {
  let lo = 0;
  let hi = lineStarts.length - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (lineStarts[mid] <= at) lo = mid;
    else hi = mid - 1;
  }
  return lo;
}

/**
 * The first and last line a selection is on. One that ends at the very start of a line (a whole line picked by ⌘L)
 * doesn't take that line in.
 */
function linesOf(lineStarts: readonly number[], r: Range): [number, number] {
  const first = lineIndex(lineStarts, startOf(r));
  let last = lineIndex(lineStarts, endOf(r));
  if (last > first && lineStarts[last] === endOf(r)) last--;
  return [first, last];
}

/** The lines any selection is on, as runs of neighbors: [[first, last], ...] from the top. */
function lineRuns(lineStarts: readonly number[], ranges: readonly Range[]): [number, number][] {
  const on = new Set<number>();
  for (const r of ranges) {
    const [a, b] = linesOf(lineStarts, r);
    for (let i = a; i <= b; i++) on.add(i);
  }
  const sorted = [...on].sort((x, y) => x - y);
  const runs: [number, number][] = [];
  for (const i of sorted) {
    const last = runs[runs.length - 1];
    if (last && last[1] === i - 1) last[1] = i;
    else runs.push([i, i]);
  }
  return runs;
}

// ==== ⌘D and its family ====

/** The next place `query` is found after `from`, wrapping round, that no selection overlaps; null when there's none. */
function findNext(state: TextState, query: string, from: number, ignore?: Range): Range | null {
  const { text } = state;
  if (!query) return null;
  const taken = state.ranges.filter((r) => r !== ignore);
  for (let pass = 0; pass < 2; pass++) {
    let i = pass === 0 ? text.indexOf(query, from) : text.indexOf(query);
    while (i >= 0 && (pass === 0 || i < from)) {
      const found = { anchor: i, head: i + query.length };
      const whole = !state.words || (!wordChar(text, i - 1) && !wordChar(text, i + query.length));
      if (whole && !taken.some((r) => overlap(r, found))) return found;
      i = text.indexOf(query, i + 1);
    }
  }
  return null;
}

/** Every caret becomes the word it's in, the way ⌘D starts. Null when no caret is on a word. */
function wordsAtCarets(state: TextState): TextState | null {
  let changed = false;
  const ranges = state.ranges.map((r) => {
    if (!isEmpty(r)) return r;
    const w = wordAt(state.text, r.head);
    if (w) changed = true;
    return w ?? r;
  });
  return changed ? withRanges(state, ranges, true) : null;
}

/** ⌘D: the word at the caret, then each press adds the next match of the newest selection. */
export function selectNext(state: TextState): TextState {
  const newest = state.ranges[state.ranges.length - 1];
  if (isEmpty(newest)) return wordsAtCarets(state) ?? state;
  const found = findNext(state, state.text.slice(startOf(newest), endOf(newest)), endOf(newest));
  return found ? withRanges(state, [...state.ranges, found]) : state;
}

/** ⌃⌘G: every match of the newest selection (of the word at the caret, when it's a caret). */
export function selectAll(state: TextState): TextState {
  let s = isEmpty(state.ranges[state.ranges.length - 1]) ? wordsAtCarets(state) : state;
  if (!s) return state;
  for (;;) {
    const next = selectNext(s);
    if (next.ranges.length === s.ranges.length) return s;
    s = next;
  }
}

/** ⌘K ⌘D: skips the newest match for the one after it. */
export function skipNext(state: TextState): TextState {
  const newest = state.ranges[state.ranges.length - 1];
  if (isEmpty(newest)) return selectNext(state);
  const found = findNext(state, state.text.slice(startOf(newest), endOf(newest)), endOf(newest), newest);
  return found ? withRanges(state, [...state.ranges.slice(0, -1), found]) : state;
}

/** ⌘U: takes back the newest selection, while there's more than one. */
export function undoSelect(state: TextState): TextState {
  return state.ranges.length > 1 ? { ...state, ranges: state.ranges.slice(0, -1) } : state;
}

/** ⌘L: each selection becomes its whole lines, line break included; pressed again, it takes the next line too. */
export function selectLine(state: TextState): TextState {
  const ls = starts(state.text);
  const ranges = state.ranges.map((r) => {
    const s = ls[lineIndex(ls, startOf(r))];
    const last = lineIndex(ls, endOf(r));
    const e = last + 1 < ls.length ? ls[last + 1] : state.text.length;
    return { anchor: s, head: e };
  });
  return withRanges(state, ranges, false);
}

/** ⇧⌘L: a selection over several lines becomes one selection on each line. */
export function splitIntoLines(state: TextState): TextState {
  const ls = starts(state.text);
  const ranges: Range[] = [];
  for (const r of state.ranges) {
    const [a, b] = linesOf(ls, r);
    if (a === b) {
      ranges.push(r);
      continue;
    }
    for (let i = a; i <= b; i++) {
      const s = Math.max(ls[i], startOf(r));
      const e = Math.min(lineEnd(state.text, ls[i]), endOf(r));
      ranges.push({ anchor: s, head: Math.max(s, e) });
    }
  }
  return withRanges(state, ranges, false);
}

/** ⌃⇧↑ and ⌃⇧↓: a caret on the line above (or below) each selection, as far along as its caret, or at the line's end. */
export function addCaret(state: TextState, dir: -1 | 1): TextState {
  const ls = starts(state.text);
  const added: Range[] = [];
  for (const r of state.ranges) {
    const line = lineIndex(ls, r.head);
    const to = line + dir;
    if (to < 0 || to >= ls.length) continue;
    const col = r.head - ls[line];
    added.push(caret(Math.min(ls[to] + col, lineEnd(state.text, ls[to]))));
  }
  if (!added.length) return state;
  // The caret furthest in the direction of the press goes last, so the field follows it as it moves away.
  added.sort((x, y) => (x.head - y.head) * dir);
  return withRanges(state, [...state.ranges, ...added], false);
}

// ==== changing the text ====

interface Change {
  from: number;
  to: number;
  insert: string;
  /** Which selection it was made for, where that matters. */
  i?: number;
}

/**
 * Makes `changes` (in the old text's offsets, apart from one another) and gives a way to move an old position
 * into the new text. A position inside a change goes to its start, or with `after` its end; one at the edge of a
 * change stays outside it.
 */
function apply(text: string, changes: Change[]): { text: string; map: (at: number, after?: boolean) => number } {
  const sorted = [...changes].sort((a, b) => a.from - b.from);
  let out = '';
  let at = 0;
  for (const c of sorted) {
    out += text.slice(at, c.from) + c.insert;
    at = c.to;
  }
  out += text.slice(at);
  const map = (p: number, after = false) => {
    let delta = 0;
    for (const c of sorted) {
      if (p < c.from) break;
      if (p === c.from && (c.from < c.to || !after)) break;
      if (p < c.to) return c.from + delta + (after ? c.insert.length : 0);
      delta += c.insert.length - (c.to - c.from);
    }
    return p + delta;
  };
  return { text: out, map };
}

/** Changes that overlap an earlier one in the text are cut to start where it ends. */
function apart(changes: Change[]): Change[] {
  const sorted = [...changes].sort((a, b) => a.from - b.from);
  const out: Change[] = [];
  let end = 0;
  for (const c of sorted) {
    const from = Math.max(c.from, end);
    out.push({ ...c, from, to: Math.max(from, c.to) });
    end = Math.max(end, c.to);
  }
  return out;
}

/**
 * The one stretch of `old` a field changed to make `next`, given where its selection ended. The text both share at the
 * end is counted first, but never past the end of the selection, so a Delete after "aa" takes the "a" before the
 * caret rather than one after it.
 */
export function fieldChange(old: string, next: string, selectionEnd: number): { from: number; to: number; insert: string } {
  let suffix = 0;
  const maxSuffix = Math.min(old.length - selectionEnd, next.length);
  while (suffix < maxSuffix && old[old.length - 1 - suffix] === next[next.length - 1 - suffix]) suffix++;
  let prefix = 0;
  const maxPrefix = Math.min(old.length, next.length) - suffix;
  while (prefix < maxPrefix && old[prefix] === next[prefix]) prefix++;
  return { from: prefix, to: old.length - suffix, insert: next.slice(prefix, next.length - suffix) };
}

/**
 * What the field reported after a key was typed, pasted, deleted or autocorrected at its own selection, done at
 * every selection. The field changed one stretch of text; that stretch is placed relative to the field's
 * selection (a Delete takes the character before a caret, so the same at each caret), and the same is done at the
 * others. A change nowhere near the field's selection (dictation landing elsewhere) leaves only that one.
 */
export function typed(state: TextState, next: string): TextState {
  const old = state.text;
  if (next === old) return state;
  const n = native(state);
  const { from, to, insert } = fieldChange(old, next, n.end);
  const near = from <= n.end && to >= n.start;
  if (!near || state.ranges.length === 1) {
    const at = from + insert.length;
    return single(next, at);
  }
  const before = from - n.start;
  const after = to - n.end;
  const changes = apart(
    state.ranges.map((r, i) => {
      const s = clamp(startOf(r) + before, 0, old.length);
      return { from: s, to: clamp(endOf(r) + after, s, old.length), insert, i };
    }),
  );
  const done = apply(old, changes);
  // Each caret after what went in at its own selection, in the same order as before, so the newest stays the field's.
  const ranges: Range[] = [];
  for (const c of changes) ranges[c.i!] = caret(done.map(c.from) + c.insert.length);
  return { text: done.text, ranges: normalize(ranges, done.text.length), words: false };
}

/** How much of `a` has to change to make `b`: what's left once the start and end they share are taken off both. */
export function distance(a: string, b: string): number {
  let p = 0;
  while (p < a.length && p < b.length && a[p] === b[p]) p++;
  let q = 0;
  while (q < a.length - p && q < b.length - p && a[a.length - 1 - q] === b[b.length - 1 - q]) q++;
  return a.length + b.length - 2 * (p + q);
}

/**
 * `typed`, when the field may not have shown the last edit made at the other selections yet: a key typed fast
 * reaches the field before the text with the edit at every selection does. The change is worked out from
 * whichever state the field was typed into, the one closer to what it reports, newest first on a tie.
 */
export function typedInto(states: readonly TextState[], next: string): { state: TextState; from: number } {
  let from = 0;
  states.forEach((st, i) => {
    if (distance(st.text, next) < distance(states[from].text, next)) from = i;
  });
  return { state: typed(states[from], next), from };
}

/** The lines of the text reordered: `order` holds old line numbers; each selection goes with its line, `target` saying which copy. */
function relined(state: TextState, order: number[], target: (line: number) => number): TextState {
  const ls = starts(state.text);
  const lines = state.text.split('\n');
  const text = order.map((i) => lines[i]).join('\n');
  const newStarts = starts(text);
  const pos = (at: number, isEnd: boolean, nonEmpty: boolean) => {
    let line = lineIndex(ls, at);
    // A selection ending at the start of a line it doesn't take in ends after its last line instead.
    if (isEnd && nonEmpty && line > 0 && ls[line] === at) {
      line--;
      const t = target(line);
      return newStarts[t] + lines[line].length + 1;
    }
    return newStarts[target(line)] + (at - ls[line]);
  };
  const ranges = state.ranges.map((r) => {
    const s = pos(startOf(r), false, !isEmpty(r));
    const e = pos(endOf(r), true, !isEmpty(r));
    return r.head < r.anchor ? { anchor: e, head: s } : { anchor: s, head: e };
  });
  return { text, ranges: normalize(ranges, text.length), words: state.words };
}

/** ⌃⌘↑ and ⌃⌘↓: the lines the selections are on swap with the line above (or below). Nothing moves at the edge. */
export function moveLines(state: TextState, dir: -1 | 1): TextState {
  const ls = starts(state.text);
  const runs = lineRuns(ls, state.ranges);
  if (!runs.length) return state;
  if (dir < 0 && runs[0][0] === 0) return state;
  if (dir > 0 && runs[runs.length - 1][1] === ls.length - 1) return state;
  const order = ls.map((_, i) => i);
  if (dir < 0) {
    for (const [a, b] of runs) {
      const [above] = order.splice(a - 1, 1);
      order.splice(b, 0, above);
    }
  } else {
    for (const [a, b] of [...runs].reverse()) {
      const [below] = order.splice(b + 1, 1);
      order.splice(a, 0, below);
    }
  }
  return relined(state, order, (line) => order.indexOf(line));
}

/** ⇧⌘D: the lines the selections are on, copied below themselves, the selections going with the copy. */
export function duplicateLines(state: TextState): TextState {
  const ls = starts(state.text);
  const runs = lineRuns(ls, state.ranges);
  const order: number[] = [];
  const copyAt = new Map<number, number>();
  for (let i = 0; i < ls.length; i++) {
    order.push(i);
    const run = runs.find(([, b]) => b === i);
    if (run) {
      for (let j = run[0]; j <= run[1]; j++) {
        copyAt.set(j, order.length);
        order.push(j);
      }
    }
  }
  return relined(state, order, (line) => copyAt.get(line) ?? order.indexOf(line));
}

/** ⌃⇧K: deletes the lines the selections are on; each caret goes to the line that takes their place, as far along as it was. */
export function deleteLines(state: TextState): TextState {
  const ls = starts(state.text);
  const runs = lineRuns(ls, state.ranges);
  const gone = new Set<number>();
  for (const [a, b] of runs) for (let i = a; i <= b; i++) gone.add(i);
  const lines = state.text.split('\n');
  const keptLines = lines.map((_, i) => i).filter((i) => !gone.has(i));
  const text = keptLines.map((i) => lines[i]).join('\n');
  const newStarts = starts(text);
  const ranges = state.ranges.map((r) => {
    const line = lineIndex(ls, r.head);
    const col = r.head - ls[line];
    // The first line left below, else the last one above.
    let k = keptLines.findIndex((i) => i > line);
    if (k < 0) k = keptLines.length - 1;
    if (k < 0) return caret(0);
    return caret(newStarts[k] + Math.min(col, lines[keptLines[k]].length));
  });
  return { text, ranges: normalize(ranges, text.length), words: false };
}

/** ⌘↩ and ⇧⌘↩: a new empty line below (or above) each selection's line, the caret on it. */
export function newLine(state: TextState, dir: -1 | 1): TextState {
  const ls = starts(state.text);
  const lines = [...new Set(state.ranges.map((r) => lineIndex(ls, r.head)))];
  const changes = lines.map((l) => {
    const at = dir > 0 ? lineEnd(state.text, ls[l]) : ls[l];
    return { from: at, to: at, insert: '\n' };
  });
  const done = apply(state.text, changes);
  const ranges = changes.map((c) => caret(done.map(c.from) + (dir > 0 ? 1 : 0)));
  return { text: done.text, ranges: normalize(ranges, done.text.length), words: false };
}

/** ⌘J: joins each selection's line with the one below (or the lines a selection is over), with a space between. */
export function joinLines(state: TextState): TextState {
  const { text } = state;
  const ls = starts(text);
  const breaks = new Set<number>();
  for (const r of state.ranges) {
    const [a, b] = linesOf(ls, r);
    if (b > a) for (let i = a; i < b; i++) breaks.add(i);
    else if (a + 1 < ls.length) breaks.add(a);
  }
  if (!breaks.size) return state;
  const changes: Change[] = [...breaks].map((i) => {
    const from = ls[i + 1] - 1;
    let to = ls[i + 1];
    while (to < text.length && (text[to] === ' ' || text[to] === '\t')) to++;
    const line = text.slice(ls[i], from);
    const nextEmpty = to >= text.length || text[to] === '\n';
    const insert = line === '' || /\s$/.test(line) || nextEmpty ? '' : ' ';
    return { from, to, insert };
  });
  const done = apply(text, changes);
  const ranges = state.ranges.map((r) => {
    if (!isEmpty(r)) {
      const s = done.map(startOf(r));
      const e = done.map(endOf(r), true);
      return r.head < r.anchor ? { anchor: e, head: s } : { anchor: s, head: e };
    }
    // A caret goes to where its line was joined.
    const line = lineIndex(ls, r.head);
    const c = changes.find((ch) => ch.from === ls[line + 1] - 1);
    return caret(c ? done.map(c.from) : done.map(r.head));
  });
  return { text: done.text, ranges: normalize(ranges, done.text.length), words: false };
}

/** ⌘K ⌘U and ⌘K ⌘L: each selection, or the word at each caret, in capitals (or small letters). The selections stay. */
export function changeCase(state: TextState, to: 'upper' | 'lower'): TextState {
  const changes: Change[] = [];
  for (const r of state.ranges) {
    const span = isEmpty(r) ? wordAt(state.text, r.head) : r;
    if (!span) continue;
    const piece = state.text.slice(startOf(span), endOf(span));
    changes.push({ from: startOf(span), to: endOf(span), insert: to === 'upper' ? piece.toUpperCase() : piece.toLowerCase() });
  }
  if (!changes.length) return state;
  const unique = changes.filter((c, i) => changes.findIndex((d) => d.from === c.from) === i);
  const done = apply(state.text, apart(unique));
  const ranges = state.ranges.map((r) => {
    if (isEmpty(r)) {
      // A caret keeps its place in the word, which may have grown ("ß" is "SS").
      const c = unique.find((ch) => r.head >= ch.from && r.head <= ch.to);
      if (!c) return caret(done.map(r.head));
      return caret(done.map(c.from) + Math.min(r.head - c.from, c.insert.length));
    }
    const s = done.map(startOf(r));
    const e = done.map(endOf(r), true);
    return r.head < r.anchor ? { anchor: e, head: s } : { anchor: s, head: e };
  });
  return { text: done.text, ranges: normalize(ranges, done.text.length), words: state.words };
}

/** One character before `at`, an emoji's two halves taken together. */
function charBefore(text: string, at: number): number {
  if (at <= 0) return 0;
  const lo = text.charCodeAt(at - 1);
  return lo >= 0xdc00 && lo <= 0xdfff && at >= 2 ? 2 : 1;
}

function charAfter(text: string, at: number): number {
  if (at >= text.length) return 0;
  const hi = text.charCodeAt(at);
  return hi >= 0xd800 && hi <= 0xdbff && at + 1 < text.length ? 2 : 1;
}

/** ⌃T: the characters either side of each caret swap and the caret moves past them; at a line's end, the last two. */
export function transpose(state: TextState): TextState {
  const { text } = state;
  const changes: Change[] = [];
  const moved = new Map<number, number>();
  for (const r of state.ranges) {
    if (!isEmpty(r)) continue;
    let at = r.head;
    const ls = lineStart(text, at);
    if (at === lineEnd(text, at)) at -= charBefore(text, at);
    if (at <= ls) continue;
    const b = charBefore(text, at);
    const a = charAfter(text, at);
    if (!a || !b || text[at] === '\n') continue;
    changes.push({ from: at - b, to: at + a, insert: text.slice(at, at + a) + text.slice(at - b, at) });
    moved.set(r.head, at + a);
  }
  if (!changes.length) return state;
  const done = apply(text, apart(changes));
  const ranges = state.ranges.map((r) => {
    const to = moved.get(r.head);
    return isEmpty(r) && to !== undefined ? caret(to) : r;
  });
  return { text: done.text, ranges: normalize(ranges, done.text.length), words: false };
}

// ==== moving the carets ====

export type Motion = 'left' | 'right' | 'up' | 'down' | 'wordLeft' | 'wordRight' | 'lineStart' | 'lineEnd' | 'top' | 'bottom';

function wordLeft(text: string, at: number): number {
  let i = at;
  while (i > 0 && !wordChar(text, i - 1)) i--;
  while (i > 0 && wordChar(text, i - 1)) i--;
  return i;
}

function wordRight(text: string, at: number): number {
  let i = at;
  while (i < text.length && !wordChar(text, i)) i++;
  while (i < text.length && wordChar(text, i)) i++;
  return i;
}

function vertical(text: string, at: number, dir: -1 | 1): number {
  const ls = starts(text);
  const line = lineIndex(ls, at);
  const to = line + dir;
  if (to < 0) return 0;
  if (to >= ls.length) return text.length;
  return Math.min(ls[to] + (at - ls[line]), lineEnd(text, ls[to]));
}

/**
 * The arrow keys with several selections, which the field can't do itself: every caret moves (with Shift, every
 * selection grows) the way the Mac moves one. ⌥ goes by words, ⌘ to a line's ends, ⌘↑ and ⌘↓ to the top and bottom.
 */
export function move(state: TextState, motion: Motion, extend: boolean): TextState {
  const { text } = state;
  const ranges = state.ranges.map((r) => {
    if (!extend && !isEmpty(r) && (motion === 'left' || motion === 'right')) return caret(motion === 'left' ? startOf(r) : endOf(r));
    const from = extend ? r.head : motion === 'left' || motion === 'up' || motion === 'wordLeft' || motion === 'lineStart' || motion === 'top' ? startOf(r) : endOf(r);
    let to: number;
    switch (motion) {
      case 'left':
        to = from - charBefore(text, from);
        break;
      case 'right':
        to = from + charAfter(text, from);
        break;
      case 'up':
        to = vertical(text, from, -1);
        break;
      case 'down':
        to = vertical(text, from, 1);
        break;
      case 'wordLeft':
        to = wordLeft(text, from);
        break;
      case 'wordRight':
        to = wordRight(text, from);
        break;
      case 'lineStart':
        to = lineStart(text, from);
        break;
      case 'lineEnd':
        to = lineEnd(text, from);
        break;
      case 'top':
        to = 0;
        break;
      case 'bottom':
        to = text.length;
        break;
    }
    return extend ? { anchor: r.anchor, head: to } : caret(to);
  });
  return withRanges(state, ranges, extend ? state.words : false);
}

// ==== drawing ====

export type Piece = { text: string; kind: 'plain' | 'selected' | 'caret' };

/**
 * A stretch of the text (from `offset`) cut where `ranges` start and end, for drawing the selections the field
 * doesn't show: a caret is a piece with no text. A selection running past the stretch is cut at its edge.
 */
export function pieces(text: string, offset: number, ranges: readonly Range[]): Piece[] {
  const end = offset + text.length;
  const inside = ranges
    .filter((r) => (isEmpty(r) ? r.head >= offset && r.head <= end : startOf(r) < end && endOf(r) > offset))
    .map((r) => ({ s: Math.max(startOf(r), offset), e: Math.min(endOf(r), end), caret: isEmpty(r) }))
    .sort((a, b) => a.s - b.s);
  const out: Piece[] = [];
  let at = offset;
  for (const r of inside) {
    if (r.s < at) continue;
    if (r.s > at) out.push({ text: text.slice(at - offset, r.s - offset), kind: 'plain' });
    if (r.caret) out.push({ text: '', kind: 'caret' });
    else out.push({ text: text.slice(r.s - offset, r.e - offset), kind: 'selected' });
    at = r.caret ? r.s : r.e;
  }
  if (at < end || !out.length) out.push({ text: text.slice(at - offset), kind: 'plain' });
  return out;
}
