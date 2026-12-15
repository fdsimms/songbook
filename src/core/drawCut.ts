import { gridEvery, splitClip } from './timeline';
import type { Clip } from './types';

/**
 * Cutting an open clip by drawing a line down through it (the Tracks tab). A sideways drag moves the
 * clip; a stroke that goes mostly up or down is read as a cut, at the point where it crosses the
 * middle of the clip, so a slanted line cuts where it goes through the waveform rather than where the
 * finger first landed. While snapping, the cut lands on the nearest grid line the timeline is drawing
 * at this zoom (`gridEvery`): beats when zoomed in, bars when zoomed out.
 */

/** A point of a stroke, in pixels from the clip's top left corner (it may go outside the clip). */
export interface StrokePoint {
  x: number;
  y: number;
}

export interface DrawnCut {
  /** Where the clip would be cut, in seconds from the song's start. */
  at: number;
  /** The stroke has gone far enough through the clip that letting go cuts it. */
  through: boolean;
  /** `at` leaves room on both sides, so `splitClip` would cut there. */
  fits: boolean;
}

/** How far a stroke goes up or down, in pixels, before it's read as a cut. */
export const CUT_STARTS = 8;
/** How much of the clip's height a stroke has to cover, unless it leaves the clip, for letting go to cut. */
export const CUT_THROUGH = 0.6;

/**
 * The cut a stroke drawn over `clip` (`height` pixels tall, at `pps` pixels a second) stands for, or
 * null while it isn't one: too short yet, or more sideways than down (at least twice as far down as
 * across). `snapBpm` is the song's tempo while snapping is on, null otherwise.
 */
export function drawnCut(points: readonly StrokePoint[], clip: Clip, height: number, pps: number, snapBpm: number | null, beatsPerBar: number): DrawnCut | null {
  if (points.length < 2 || pps <= 0 || height <= 0) return null;
  const xs = points.map((p) => p.x);
  const ys = points.map((p) => p.y);
  const across = Math.max(...xs) - Math.min(...xs);
  const down = Math.max(...ys) - Math.min(...ys);
  if (down < CUT_STARTS || down <= 2 * across) return null;
  const x = crossing(points, height / 2) ?? points[points.length - 1].x;
  const t = clip.start + x / pps;
  const at = snapBpm && snapBpm > 0 ? onGrid(t, pps, snapBpm, beatsPerBar) : t;
  return {
    at,
    through: down >= CUT_THROUGH * height || ys.some((y) => y < 0 || y > height),
    fits: splitClip(clip, at, 'x') !== null,
  };
}

/** Where the stroke first crosses the height `y`, between the two points either side of it; null if it hasn't. */
function crossing(points: readonly StrokePoint[], y: number): number | null {
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1];
    const b = points[i];
    if (a.y === b.y) {
      if (a.y === y) return a.x;
      continue;
    }
    if ((a.y - y) * (b.y - y) <= 0) return a.x + ((b.x - a.x) * (y - a.y)) / (b.y - a.y);
  }
  return null;
}

/** `t` on the nearest of the grid lines drawn at `pps`. Never before 0. */
function onGrid(t: number, pps: number, bpm: number, beatsPerBar: number): number {
  const step = (gridEvery(pps, bpm, beatsPerBar) * 60) / bpm;
  return Math.max(0, Math.round(t / step) * step);
}
