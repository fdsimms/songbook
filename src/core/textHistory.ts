import type { TextState } from './textEdit';

/**
 * Undo and redo inside a box of text while it's being typed in (⌘Z and ⇧⌘Z there), selections included, so taking
 * back a ⌘D edit puts every caret back too. The field's own undo can't do this: it never saw the edits made at
 * the other selections, nor the lines a shortcut moved. Once the box lets go, ⌘Z is the song's undo again
 * (src/core/history.ts).
 */

export interface TextHistory {
  past: Step[];
  future: TextState[];
}

interface Step {
  /** The text and selections before the change. */
  before: TextState;
  /** When it was recorded, in milliseconds. */
  at: number;
  /** Typed (a run of typing is one step) or done by a shortcut (each its own step). */
  typing: boolean;
  /** The typing ended a word (a space or a line break), so the next key starts a new step. */
  closed: boolean;
}

/** Typing within this long of the last key, without a space or line break between, is taken back as one step. */
export const TYPING_RUN_MS = 1000;
/** How many steps are kept. */
export const HISTORY_LIMIT = 200;

export const emptyHistory = (): TextHistory => ({ past: [], future: [] });

/** Records a change from `before` to `after`. `typing` joins it to the run of typing it follows. */
export function record(h: TextHistory, before: TextState, after: TextState, typing: boolean, now: number): TextHistory {
  if (before.text === after.text) return h;
  const last = h.past[h.past.length - 1];
  const closed = typing && /\s/.test(insertedText(before.text, after.text));
  if (typing && last?.typing && !last.closed && now - last.at < TYPING_RUN_MS) {
    const past = [...h.past.slice(0, -1), { ...last, at: now, closed }];
    return { past, future: [] };
  }
  return { past: [...h.past, { before, at: now, typing, closed }].slice(-HISTORY_LIMIT), future: [] };
}

/** What went in where two texts differ, for telling whether a space or line break was typed. */
function insertedText(a: string, b: string): string {
  let p = 0;
  while (p < a.length && p < b.length && a[p] === b[p]) p++;
  let s = 0;
  while (s < a.length - p && s < b.length - p && a[a.length - 1 - s] === b[b.length - 1 - s]) s++;
  return b.slice(p, b.length - s);
}

/** Takes back the latest step: the state to show, or null when there's nothing to take back. */
export function undo(h: TextHistory, current: TextState): { history: TextHistory; state: TextState } | null {
  const last = h.past[h.past.length - 1];
  if (!last) return null;
  return { history: { past: h.past.slice(0, -1), future: [...h.future, current] }, state: last.before };
}

/** Does again what `undo` took back. */
export function redo(h: TextHistory, current: TextState, now: number): { history: TextHistory; state: TextState } | null {
  const next = h.future[h.future.length - 1];
  if (!next) return null;
  return { history: { past: [...h.past, { before: current, at: now, typing: false, closed: true }], future: h.future.slice(0, -1) }, state: next };
}
