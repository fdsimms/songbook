import type { Section } from './types';

/**
 * The loop on the Tracks tab: one range of the timeline that Play and Record go round while `on`, like Logic's
 * cycle. It is its own range, not a section's: a section, a clip or the whole mix only fill it in. Off, it stays
 * (drawn dashed on the ruler) so one tap brings it back.
 */
export interface LoopRange {
  start: number;
  end: number;
  on: boolean;
}

/** The id of the loop `rangeLoop` makes, which is no section of the song's. */
export const RANGE_LOOP_ID = 'range';

/** What the engine goes round: the range while it is on, else nothing. */
export function rangeLoop(range: LoopRange | null): Section | null {
  return range && range.on ? { id: RANGE_LOOP_ID, name: 'the loop', start: range.start, end: range.end } : null;
}

/** A range over `start` to `end`, switched on. */
export function rangeOver(start: number, end: number): LoopRange {
  return { start, end, on: true };
}

/** Whether the range is on and covers exactly `start` to `end`, which is how a clip's or a section's own Loop button knows it is the one looping. */
export function rangeIsOn(range: LoopRange | null, start: number, end: number): boolean {
  return !!range && range.on && Math.abs(range.start - start) < 1e-6 && Math.abs(range.end - end) < 1e-6;
}

/** What a touch on the ruler's loop strip takes hold of. */
export type RangeGrab = 'start' | 'end' | 'move' | 'new';

/**
 * What a touch at time `t` takes hold of: an end of the range (within `reach` points of it, the nearer one when
 * both are), its middle, or nothing, which starts a new range. `pps` is the timeline's points per second.
 */
export function grabRange(range: LoopRange | null, t: number, pps: number, reach: number): RangeGrab {
  if (!range || pps <= 0) return 'new';
  const slop = reach / pps;
  const toStart = Math.abs(t - range.start);
  const toEnd = Math.abs(t - range.end);
  if (toStart <= slop || toEnd <= slop) return toStart <= toEnd ? 'start' : 'end';
  return t > range.start && t < range.end ? 'move' : 'new';
}

/**
 * The range after a drag that took hold of `grab` at `t0` and is now at `t`, each position put on the grid by
 * `snap`. An end never passes the other (the range keeps at least `minLength`), a move keeps its length and
 * stops at 0, and a new range runs from where it began to where it is now, whichever way that goes.
 */
export function dragRange(grab: RangeGrab, range: LoopRange | null, t0: number, t: number, snap: (t: number) => number, minLength: number): LoopRange {
  if (grab === 'new' || !range) {
    const a = snap(Math.max(0, t0));
    const b = snap(Math.max(0, t));
    const start = Math.min(a, b);
    return { start, end: Math.max(Math.max(a, b), start + minLength), on: true };
  }
  if (grab === 'start') return { ...range, start: Math.max(0, Math.min(snap(t), range.end - minLength)) };
  if (grab === 'end') return { ...range, end: Math.max(snap(t), range.start + minLength) };
  const length = range.end - range.start;
  const start = Math.max(0, snap(range.start + (t - t0)));
  return { ...range, start, end: start + length };
}
