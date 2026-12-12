/**
 * Stereo width, on a track (an effect in its chain, src/core/effects.ts) and on the whole mix
 * (src/core/wholeMix.ts). The sound is split into the middle, what both sides share, and the sides,
 * what differs between them; the sides are turned up or down and the two put back together. 0 is mono,
 * 1 is as it was, 2 doubles the sides. A recording from one microphone has the same on both sides, so
 * it has no sides to turn: only what an effect made stereo (reverb, echo) changes.
 *
 * modules/song-audio/ios/Width.swift (`WidthKernel.process`) runs `widen` on every sample. Change one,
 * change the other.
 */

/** The widest a track or the whole mix can go: the sides doubled. */
export const WIDTH_MOST = 2;

/** Where width starts when it's turned on: a little wider than recorded, a safe amount on one speaker. */
export const WIDTH_START = 1.3;

/** A width as read from a song file: within 0 to `WIDTH_MOST`, else `fallback`. */
export function parseWidth(v: unknown, fallback: number): number {
  return typeof v === 'number' && Number.isFinite(v) ? Math.min(WIDTH_MOST, Math.max(0, v)) : fallback;
}

/** One left and right sample pair at `sides` (0 to 2): the middle kept, the sides scaled. */
export function widen(left: number, right: number, sides: number): [number, number] {
  const middle = (left + right) * 0.5;
  const side = (left - right) * 0.5 * sides;
  return [middle + side, middle - side];
}

/** What the Width slider shows: "Mono" at 0, "As recorded" at 1, otherwise a percentage. */
export function widthName(width: number): string {
  if (width < 0.03) return 'Mono';
  if (Math.abs(width - 1) < 0.03) return 'As recorded';
  return `${Math.round(width * 100)}%`;
}

/** The numbers the engine's width unit takes (`WidthUnit.set`). */
export interface NativeWidth {
  widthOn: boolean;
  widthSides: number;
}

/** A width setting as the engine takes it. Off leaves the sound as it was, whatever the amount. */
export function nativeWidth(width: { on: boolean; amount: number }): NativeWidth {
  return { widthOn: width.on, widthSides: Math.round(parseWidth(width.amount, 1) * 1000) / 1000 };
}

/**
 * Where the picture over the Width slider puts each side, from 0 (hard left) to 1 (hard right): the
 * track's pan moves the middle, and the width spreads the two sides around it. A width of 1 spans the
 * middle half, so 2 reaches the edges from the center. Each stays on the picture.
 */
export function spreadOf(width: number, pan: number): { left: number; right: number } {
  const middle = 0.5 + Math.min(1, Math.max(-1, pan)) * 0.35;
  const half = Math.min(WIDTH_MOST, Math.max(0, width)) * 0.25;
  const clamp = (v: number) => Math.min(1, Math.max(0, v));
  return { left: clamp(middle - half), right: clamp(middle + half) };
}
