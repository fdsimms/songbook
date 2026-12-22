/**
 * Pure detection of a two-finger tap (undo) and a three-finger tap (redo) from a stream of touches.
 *
 * Kept out of the hook, like shake.ts, so the thresholds can be reasoned about and tested without a
 * device. A tap is fingers that land together, lift soon after, and never move: anything that moves is
 * a pinch or a scroll, which keep their own handling, and anything held is a press. A finger on something
 * that's played (the drum pads, the keyboard) makes it none either: two at once there are two notes.
 */

/** Every finger must land within this long (ms) of the first, or it is not a tap. */
export const LAND_MS = 80;
/** All fingers must be up within this long (ms) of the first landing. */
export const LIFT_MS = 250;
/** A finger that moves farther than this (points) from where it landed makes it a pinch or a scroll. */
export const SLOP = 10;

export type TapKind = 'undo' | 'redo';

export interface Touch {
  id: number | string;
  x: number;
  y: number;
}

export interface TapState {
  startedAt: number | null;
  peak: number;
  valid: boolean;
  from: Map<number | string, Touch>;
}

export function createTapState(): TapState {
  return { startedAt: null, peak: 0, valid: false, from: new Map() };
}

function reset(s: TapState): void {
  s.startedAt = null;
  s.peak = 0;
  s.valid = false;
  s.from.clear();
}

/** A finger went down; `touches` is every finger now on the screen, `playing` whether this one landed on something played. */
export function touchStart(s: TapState, touches: readonly Touch[], now: number, playing: boolean): void {
  if (s.startedAt === null) {
    s.startedAt = now;
    s.valid = true;
  } else if (now - s.startedAt > LAND_MS) {
    s.valid = false;
  }
  for (const t of touches) if (!s.from.has(t.id)) s.from.set(t.id, t);
  s.peak = Math.max(s.peak, touches.length);
  if (s.peak > 3 || playing) s.valid = false;
}

/** Fingers moved. */
export function touchMove(s: TapState, touches: readonly Touch[]): void {
  if (s.startedAt === null || !s.valid) return;
  for (const t of touches) {
    const at = s.from.get(t.id);
    if (!at) {
      s.valid = false;
      return;
    }
    if (Math.hypot(t.x - at.x, t.y - at.y) > SLOP) {
      s.valid = false;
      return;
    }
  }
}

/** A finger came up; `touches` is every finger still down. Returns what the tap means once the last one is up. */
export function touchEnd(s: TapState, touches: readonly Touch[], now: number): TapKind | null {
  if (s.startedAt === null) return null;
  if (now - s.startedAt > LIFT_MS) s.valid = false;
  if (touches.length > 0) return null;
  const kind = s.valid ? (s.peak === 2 ? 'undo' : s.peak === 3 ? 'redo' : null) : null;
  reset(s);
  return kind;
}

/** The system took the touches (a scroll, a call): nothing was a tap. */
export function touchCancel(s: TapState): void {
  reset(s);
}
