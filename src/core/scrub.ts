import type { Segment } from './loop';

/**
 * Scrubbing by ear: while the playhead is dragged along the ruler during playback, a short grain of the
 * song at the finger plays every few hundredths of a second, so what's under the finger is heard. This
 * cuts the grain out of the song's segments and decides when the next one is due; the engine only plays
 * the segments it is given (`scrub` in modules/song-audio).
 */

/** How much of the song one grain plays, in seconds. */
export const GRAIN = 0.14;
/** The least time between one grain and the next, in seconds: a grain is cut off when the next starts. */
export const GRAIN_EVERY = 0.06;
/** The ramp up at a grain's start and down at its end, in seconds, so cutting it off doesn't click. */
export const GRAIN_FADE = 0.012;

/** The level of a segment at timeline time `t`, which its ramp runs across. */
function levelAt(s: Segment, t: number): number {
  const from = s.gainFrom ?? 1;
  const to = s.gainTo ?? 1;
  return s.length <= 0 ? from : from + ((to - from) * (t - s.at)) / s.length;
}

/** The grain's own ramp at `t`: 0 at its edges, 1 once `fade` seconds in. */
function envelope(t: number, start: number, end: number, fade: number): number {
  return Math.max(0, Math.min(1, (t - start) / fade, (end - t) / fade));
}

/**
 * The segments of the song `segments` that play from `at` for `length` seconds, in the same timeline, each
 * piece with the level it already had, ramped in and out at the grain's ends. Empty where the song is silent.
 */
export function grainOf(segments: readonly Segment[], at: number, length = GRAIN, fade = GRAIN_FADE): Segment[] {
  const start = Math.max(0, at);
  const end = start + length;
  const cuts = [start, start + fade, end - fade, end].filter((t) => t >= start && t <= end);
  const out: Segment[] = [];
  for (const s of segments) {
    const lo = Math.max(s.at, start);
    const hi = Math.min(s.at + s.length, end);
    if (hi - lo <= 1e-6) continue;
    const marks = [lo, ...cuts.filter((t) => t > lo && t < hi), hi];
    for (let i = 0; i + 1 < marks.length; i++) {
      const a = marks[i];
      const b = marks[i + 1];
      out.push({
        clip: s.clip,
        at: a,
        offset: s.offset + (a - s.at),
        length: b - a,
        gainFrom: levelAt(s, a) * envelope(a, start, end, fade),
        gainTo: levelAt(s, b) * envelope(b, start, end, fade),
      });
    }
  }
  return out;
}

/** Where the last grain played and when (ms), or nothing yet. */
export interface LastGrain {
  at: number;
  time: number;
}

/**
 * Whether a grain is due for the playhead at `at`: not before `GRAIN_EVERY` has passed since the last,
 * and not for the spot the last one already played, so a finger held still goes quiet after its grain.
 */
export function grainDue(last: LastGrain | null, at: number, now: number): boolean {
  if (!last) return true;
  return now - last.time >= GRAIN_EVERY * 1000 && Math.abs(at - last.at) > 1e-3;
}
