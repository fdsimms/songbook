/**
 * The tuner: finding the pitch in a window of microphone samples (the engine's `onSamples`, about
 * 12 kHz) and naming the note it's nearest. The engine only sends samples; everything here is tested.
 *
 * Pitch is found with YIN (de Cheveigné and Kawahara, 2002): the period is the shortest lag at which
 * the signal most nearly repeats, which, unlike picking the loudest frequency, doesn't jump an octave
 * on a voice or a guitar string whose overtones are louder than the note itself.
 */

/** Lowest and highest pitch looked for: below a guitar's low E dropped to C, to well up a soprano's range. */
export const LOWEST_PITCH = 60;
export const HIGHEST_PITCH = 1100;
/** Quieter than this (the window's RMS) is taken as no note at all. */
export const QUIET = 0.008;
/** How unlike itself a period may be and still count as one (YIN's threshold). */
const THRESHOLD = 0.15;

export interface Pitch {
  /** Hz. */
  frequency: number;
  /** 0 to 1: how cleanly the window repeats at that period. */
  clarity: number;
}

/** The pitch in `samples` taken at `rate` Hz, or null when it's too quiet or doesn't repeat. */
export function detectPitch(samples: ArrayLike<number>, rate: number): Pitch | null {
  const n = samples.length;
  let power = 0;
  for (let i = 0; i < n; i++) power += samples[i] * samples[i];
  if (n === 0 || Math.sqrt(power / n) < QUIET) return null;

  const minLag = Math.max(2, Math.floor(rate / HIGHEST_PITCH));
  const maxLag = Math.min(Math.floor(n / 2), Math.ceil(rate / LOWEST_PITCH));
  if (maxLag <= minLag) return null;
  const width = n - maxLag;

  // The difference function and its cumulative mean normalized form, up to `maxLag`.
  const d = new Float64Array(maxLag + 2);
  for (let lag = 1; lag <= maxLag + 1; lag++) {
    let sum = 0;
    for (let i = 0; i < width; i++) {
      const diff = samples[i] - samples[i + lag];
      sum += diff * diff;
    }
    d[lag] = sum;
  }
  const cmnd = new Float64Array(maxLag + 2);
  cmnd[0] = 1;
  let running = 0;
  for (let lag = 1; lag <= maxLag + 1; lag++) {
    running += d[lag];
    cmnd[lag] = running > 0 ? (d[lag] * lag) / running : 1;
  }

  // The first dip under the threshold, followed to its bottom; failing that, the lowest point.
  let best = -1;
  for (let lag = minLag; lag <= maxLag; lag++) {
    if (cmnd[lag] < THRESHOLD) {
      while (lag + 1 <= maxLag && cmnd[lag + 1] < cmnd[lag]) lag++;
      best = lag;
      break;
    }
  }
  if (best < 0) {
    let lowest = Infinity;
    for (let lag = minLag; lag <= maxLag; lag++) {
      if (cmnd[lag] < lowest) {
        lowest = cmnd[lag];
        best = lag;
      }
    }
    // Not a note: noise, or a chord strummed.
    if (lowest > 0.35) return null;
  }

  // Between samples: the bottom of a parabola through the dip and its neighbors.
  const a = cmnd[best - 1];
  const b = cmnd[best];
  const c = cmnd[best + 1];
  const bend = a + c - 2 * b;
  const lag = bend > 0 ? best + (a - c) / (2 * bend) : best;
  return { frequency: rate / lag, clarity: Math.max(0, Math.min(1, 1 - b)) };
}

const NAMES = ['C', 'C#', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B'];

export interface Note {
  /** "A", "F#", "Bb". */
  name: string;
  octave: number;
  /** How far off the note, -50 to 50 (a hundredth of a semitone each). */
  cents: number;
  /** The note's own pitch, Hz. */
  target: number;
}

/** The note nearest `frequency`, with A4 at `a4` Hz. */
export function noteOf(frequency: number, a4 = 440): Note {
  const semitones = 12 * Math.log2(frequency / a4);
  const nearest = Math.round(semitones);
  const midi = 69 + nearest;
  return {
    name: NAMES[((midi % 12) + 12) % 12],
    octave: Math.floor(midi / 12) - 1,
    cents: Math.round((semitones - nearest) * 100),
    target: a4 * 2 ** (nearest / 12),
  };
}

/** Within this many cents counts as in tune. */
export const IN_TUNE = 5;

/**
 * A steadier reading from the last few: the middle one of those that agree with the newest on the note,
 * so one stray reading (a pluck's first instant, a breath) doesn't make the needle jump. Null when the
 * newest is.
 */
export function steadyPitch(recent: readonly (number | null)[], a4 = 440): number | null {
  const newest = recent[recent.length - 1];
  if (newest == null) return null;
  const note = noteOf(newest, a4);
  const same = recent.filter((f): f is number => f != null && noteOf(f, a4).name === note.name && noteOf(f, a4).octave === note.octave).sort((x, y) => x - y);
  return same[Math.floor(same.length / 2)];
}
