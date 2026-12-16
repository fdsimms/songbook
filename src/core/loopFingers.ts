import { SLOP } from './tapGesture';

/**
 * Making a loop range with two fingers on the Tracks timeline: put both down and keep them still for `HOLD_MS`,
 * then spread them, and the range follows them (`dragRange` in src/core/loopRange.ts, snapped to bars by
 * `snapToBar`). Two fingers that move at once are the timeline's pinch to zoom, so the hold is what tells the
 * two apart: `phase` is 'waiting' while the fingers are still, 'zoom' once one has moved before the hold was up
 * (this gesture then stays out of the way until they lift), and 'armed' once the hold is up.
 */
export const HOLD_MS = 350;

export type HoldPhase = 'idle' | 'waiting' | 'zoom' | 'armed';

export interface HoldState {
  phase: HoldPhase;
  startedAt: number;
  from: { x: number; y: number }[];
}

export function createHold(): HoldState {
  return { phase: 'idle', startedAt: 0, from: [] };
}

/** A finger went down; `touches` is every finger on the screen now. */
export function holdStart(s: HoldState, touches: readonly { x: number; y: number }[], now: number): HoldPhase {
  if (touches.length > 2) {
    // A third finger is not this gesture.
    if (s.phase !== 'armed') s.phase = 'zoom';
  } else if (touches.length === 2 && s.phase === 'idle') {
    s.phase = 'waiting';
    s.startedAt = now;
    s.from = touches.map((t) => ({ x: t.x, y: t.y }));
  }
  return s.phase;
}

/** Fingers moved. Moving before the hold is up is a pinch. */
export function holdMove(s: HoldState, touches: readonly { x: number; y: number }[], now: number): HoldPhase {
  if (s.phase !== 'waiting') return s.phase;
  if (touches.length !== 2 || touches.some((t, i) => !s.from[i] || Math.hypot(t.x - s.from[i].x, t.y - s.from[i].y) > SLOP)) {
    s.phase = 'zoom';
    return s.phase;
  }
  return holdTick(s, now);
}

/** The hold's time may be up with nothing having moved, which no touch event reports: ask again when it is. */
export function holdTick(s: HoldState, now: number): HoldPhase {
  if (s.phase === 'waiting' && now - s.startedAt >= HOLD_MS) s.phase = 'armed';
  return s.phase;
}

/** A finger came up; `count` is how many are still down. Returns the phase it was in, and starts over once fewer than two are left. */
export function holdEnd(s: HoldState, count: number): HoldPhase {
  const was = s.phase;
  if (count < 2) {
    s.phase = 'idle';
    s.from = [];
  }
  return was;
}

/** `t` moved to the nearest bar line, or to the nearest `fallback` seconds when the song has no tempo. */
export function snapToBar(t: number, bpm: number | null, beatsPerBar: number, fallback: (t: number) => number): number {
  if (!bpm || bpm <= 0 || beatsPerBar <= 0) return fallback(t);
  const bar = (60 / bpm) * beatsPerBar;
  return Math.max(0, Math.round(t / bar) * bar);
}
