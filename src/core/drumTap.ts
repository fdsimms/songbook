import { barOfBeat, barSeconds, beatFor, clampSwing, drumBars, editBar, rowValues, stepsPerBar, tidySteps, velocityOf, withVelocity, type DrumBar } from './drums';
import { HIT_VELOCITY } from './drumRows';
import { barIndexAt } from './grid';
import type { DrumBeat, DrumSound, DrumSteps, Drums, Song } from './types';

/**
 * Tapping a beat in on pads while the song plays. A tap lands on the step nearest the playhead, as a
 * beatboxed hit does (`beatboxPasses`), so one a little late for the next bar's first step still counts
 * for it. Steps are where `drumHits` plays them, a swung one a little late.
 */

/** The step of a bar a tap lands on. */
export interface PadTarget {
  bar: DrumBar;
  step: number;
}

type Timed = Pick<Song, 'bpm' | 'beatsPerBar' | 'beatUnit' | 'barOne' | 'tracks' | 'sections'>;

/** The step nearest `position` (song seconds): in the bar it is in, or the first step of the next. Null outside the song's bars. */
export function padTarget(song: Timed, drums: Drums, position: number): PadTarget | null {
  const len = barSeconds(song);
  if (!(len > 0) || !(position >= 0)) return null;
  const bars = drumBars(song);
  const i = barIndexAt(song, position);
  const bar = bars[i];
  if (!bar) return null;
  const n = stepsPerBar(song);
  const step = len / n;
  const at = (b: DrumBar, s: number) => b.start + s * step + (s % 2 === 1 ? clampSwing(beatFor(drums, b.beat).swing) * step : 0);
  let best: PadTarget = { bar, step: 0 };
  let distance = Math.abs(position - at(bar, 0));
  for (let s = 1; s < n; s++) {
    const d = Math.abs(position - at(bar, s));
    if (d < distance) {
      best = { bar, step: s };
      distance = d;
    }
  }
  const next = bars[i + 1];
  if (next && Math.abs(position - at(next, 0)) < distance) best = { bar: next, step: 0 };
  return best;
}

/** How hard a tap on a pad hits: the top half of the pad is a louder hit, the rest a plain one. A press with no place reads as plain. */
export function padVelocity(y: number, height: number): number {
  return HIT_VELOCITY[Number.isFinite(y) && height > 0 && y < height / 2 ? 2 : 1];
}

/** `steps` with `sound` hitting on `step` as hard as `velocity`. A step that already hits that hard or harder is left as it is. */
export function hitStep(steps: DrumSteps, sound: DrumSound, step: number, n: number, velocity: number): DrumSteps {
  if (step < 0 || step >= n) return steps;
  // The row as stored, so the rolls on its other steps (and this one's) stay.
  const row = rowValues(steps, sound, n);
  if (velocityOf(row[step]) >= velocity) return steps;
  row[step] = withVelocity(row[step], velocity);
  return tidySteps({ ...steps, [sound]: row }, n);
}

/** The beat with a tap on `sound` put on `target`: in the stretch's fill when that bar plays it, else in the beat's bar that comes round for it. */
export function tapOnBeat(beat: DrumBeat, target: PadTarget, sound: DrumSound, n: number, velocity: number): DrumBeat {
  if (target.bar.last && beat.fill) return { ...beat, fill: hitStep(beat.fill, sound, target.step, n, velocity) };
  return editBar(beat, barOfBeat(beat, target.bar.index), (steps) => hitStep(steps, sound, target.step, n, velocity));
}
