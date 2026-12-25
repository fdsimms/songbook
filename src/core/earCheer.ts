import type { Stairs } from './earStairs';

/**
 * How ear training's staircase moves for a right answer and a finished step: when each bar jumps and lights up, the
 * ball's hop up to the next step, and the small blocks thrown as it lands. The times are seconds since it started.
 * src/ui/ear/ draws it from one clock, which Reduce Motion takes straight to its end, so at the end of its time
 * everything here is at rest: nothing jumps, and what stays lit is lit.
 */

/** Seconds one bar's jump takes, from standing to settled. */
export const JUMP = 0.52;
/** Up, back a little past where it stood, up a touch, and still: how much of its rise, and when. */
const HEIGHTS = [0, 1, -0.25, 0.12, 0];
const TIMES = [0, 0.34, 0.62, 0.82, 1];

/** How far up a jump is `t` seconds into it, as a part of its full rise. */
export function jumpAt(t: number): number {
  'worklet';
  if (!(t > 0) || t >= JUMP) return 0;
  const u = t / JUMP;
  let i = 1;
  while (TIMES[i] < u) i++;
  const f = (u - TIMES[i - 1]) / (TIMES[i] - TIMES[i - 1]);
  return HEIGHTS[i - 1] + ((HEIGHTS[i] - HEIGHTS[i - 1]) * (1 - Math.cos(Math.PI * f))) / 2;
}

/** Seconds a bar stays lit as the ripple passes it, and how much of that it takes to come up and starts to go. */
export const GLOW = 0.56;
const GLOW_UP = 0.12;
const GLOW_DOWN = 0.32;

/** How lit a bar is `t` seconds after the ripple reached it, 0 to 1. */
export function glowAt(t: number): number {
  'worklet';
  if (!(t > 0) || t >= GLOW) return 0;
  return t < GLOW_UP ? t / GLOW_UP : t < GLOW_DOWN ? 1 : 1 - (t - GLOW_DOWN) / (GLOW - GLOW_DOWN);
}

/** How lit a bar that stays lit is, `t` seconds after it came on. */
export function lightAt(t: number): number {
  'worklet';
  return Math.max(0, Math.min(1, t / GLOW_UP));
}

/** When a bar jumps, and how far in points (down when it's under 0). */
export interface Move {
  delay: number;
  rise: number;
}

/** How far the right answer jumps, and the ripple's first bar and its last. */
export const RISE = 16;
const RIPPLE_RISE = 12;
const LEAST_RISE = 5;
/** Seconds the ripple takes from one bar to the next. */
export const RIPPLE_EACH = 0.065;

/** The move of a bar `away` bars from where the ripple starts. */
export function rippleMove(away: number): Move {
  return { delay: away * RIPPLE_EACH, rise: away < 0.01 ? RISE : Math.max(LEAST_RISE, RIPPLE_RISE - 2 * (away - 1)) };
}

/** Each step's move as the ripple runs out both ways from the answer `from` (from both ends of the stairs for 1, which has two bars). */
export function rippleOf(stairs: Stairs, from: string): Move[] {
  const bars = stairs.steps.filter((s) => !s.floating);
  const pitch = bars[1].x - bars[0].x;
  const middle = (s: { x: number; width: number }) => s.x + s.width / 2;
  const starts = stairs.steps.filter((s) => s.label === from).map(middle);
  if (!starts.length || pitch <= 0) return stairs.steps.map(() => ({ delay: 0, rise: 0 }));
  return stairs.steps.map((s) => rippleMove(Math.min(...starts.map((m) => Math.abs(middle(s) - m))) / pitch));
}

/** Seconds until all of `moves` have settled and gone dark. */
export function movesTime(moves: readonly Move[]): number {
  return Math.max(0, ...moves.map((m) => m.delay)) + Math.max(JUMP, GLOW);
}

/** Seconds a right answer that finishes a step is left up before the step's own celebration takes its place. */
export const BEFORE_DONE = 1.05;

// ==== A finished step ====

/** The ball drops onto the finished step, rests, and hops to the next, landing as the run's chord sounds (`doneSound`). */
const DROP = 0.2;
const HOP_AT = 0.24;
export const LAND = 0.58;
const DROP_FROM = 26;
const HOP_RISE = 46;

/** The ball `t` seconds in, going from the top of one bar to the top of the next (or up and down on the last). */
export function hopAt(from: { x: number; y: number }, to: { x: number; y: number }, t: number): { x: number; y: number; opacity: number } {
  'worklet';
  const fall = Math.max(0, Math.min(1, t / DROP));
  const f = Math.max(0, Math.min(1, (t - HOP_AT) / (LAND - HOP_AT)));
  return { x: from.x + (to.x - from.x) * f, y: from.y + (to.y - from.y) * f - DROP_FROM * (1 - fall * fall) - Math.sin(Math.PI * f) * HOP_RISE, opacity: fall };
}

/**
 * Each step's move when step `done` of `count` is finished: it jumps, and the next dips as the ball lands on it. After the
 * last one there's no next, so the whole staircase ripples from where the ball comes down. Null for a step that keeps still.
 */
export function doneMoves(count: number, done: number): (Move | null)[] {
  const last = done === count - 1;
  return Array.from({ length: count }, (_, i) => {
    if (last) {
      const m = rippleMove(done - i);
      return { ...m, delay: LAND + m.delay };
    }
    return i === done ? { delay: 0, rise: RISE } : i === done + 1 ? { delay: LAND, rise: -6 } : null;
  });
}

/** Seconds from the start of a finished step's celebration until everything is still. */
export function doneTime(count: number): number {
  return LAND + Math.max(BURST, (count - 1) * RIPPLE_EACH + GLOW);
}

/** A small block thrown from where the ball lands. */
export interface Piece {
  /** Points a second it starts with, right and down. */
  vx: number;
  vy: number;
  /** Degrees a second. */
  spin: number;
  size: number;
  /** 0 to 6: which of the seven numbers' colors it has. */
  color: number;
  round: boolean;
}

/** Seconds a thrown block is in the air, and how fast it falls. */
export const BURST = 1.05;
const GRAVITY = 760;
/** How wide the blocks fan out around straight up, in radians. */
const FAN = 2.1;
const FADE = 0.3;

/** `count` blocks fanned out evenly, each a little faster or slower than the next. `rand` gives 0 up to 1. */
export function burstPieces(count: number, rand: () => number): Piece[] {
  return Array.from({ length: count }, (_, i) => {
    const angle = -Math.PI / 2 + (count > 1 ? i / (count - 1) - 0.5 : 0) * FAN;
    const speed = 250 + rand() * 210;
    return { vx: Math.cos(angle) * speed * 0.75, vy: Math.sin(angle) * speed, spin: (rand() - 0.5) * 500, size: 7 + rand() * 7, color: i % 7, round: i % 3 === 0 };
  });
}

/** Where a block is `t` seconds after it was thrown, from where that was. */
export function pieceAt(p: Pick<Piece, 'vx' | 'vy' | 'spin'>, t: number): { x: number; y: number; turn: number; opacity: number } {
  'worklet';
  if (!(t > 0) || t >= BURST) return { x: 0, y: 0, turn: 0, opacity: 0 };
  return { x: p.vx * t, y: p.vy * t + (GRAVITY * t * t) / 2, turn: p.spin * t, opacity: Math.min(1, (BURST - t) / FADE) };
}
