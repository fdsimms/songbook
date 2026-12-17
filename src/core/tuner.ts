/**
 * The tuner: finding the pitch in a window of microphone samples (the engine's `onSamples`, about
 * 12 kHz) and naming the note it's nearest. The engine only sends samples; everything here is tested.
 *
 * Pitch is found with YIN (de Cheveigné and Kawahara, 2002): the period is the shortest lag at which
 * the signal most nearly repeats, which, unlike picking the loudest frequency, doesn't jump an octave
 * on a voice or a guitar string whose overtones are louder than the note itself.
 */

/**
 * Lowest and highest pitch looked for: below the low B of a five-string bass (30.9 Hz), to well up a
 * soprano's range. A note above the highest (a whistle, a piccolo) reads as no note, never as a lower one. The engine's window (2,048 samples at 12 to 14.7 kHz) holds three periods of the
 * lowest, which is as few as a period can be found from.
 */
export const LOWEST_PITCH = 28;
export const HIGHEST_PITCH = 1100;
/**
 * Quieter than this (the window's RMS) is taken as no note at all. Low on purpose: a phone's microphone
 * gives a gently played string or a soft hum an RMS of a few thousandths, and a note that quiet still
 * repeats cleanly. Noise doesn't, and the periodicity checks below (and `MIN_CLARITY`) are what turn it away.
 */
export const QUIET = 0.0015;
/** A reading less clean than this (`Pitch.clarity`) isn't shown. */
export const MIN_CLARITY = 0.7;
/** How unlike itself a period may be and still count as one (YIN's threshold). */
const THRESHOLD = 0.15;
/** How close to the deepest dip a shorter period's has to come to be taken instead, when none is under the threshold. */
const NEAR_LOWEST = 0.05;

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
  // One short of what's left, so the lag past the last one looked at (read below, to tell which way
  // the curve is going there) stays inside the window.
  const width = n - maxLag - 1;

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

  // A note above the highest looked for repeats at a lag shorter than any searched, and again after
  // every two or three of its periods, which is where the search would find it: an octave or more too
  // low, and a different note's name. So it's no note here. A note in range never dips this early:
  // the normalized curve starts at 1 and stays up until a whole period has gone by.
  for (let lag = 2; lag < minLag; lag++) {
    if (cmnd[lag] < THRESHOLD && cmnd[lag] <= cmnd[lag - 1] && cmnd[lag] <= cmnd[lag + 1]) return null;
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
    for (let lag = minLag; lag <= maxLag; lag++) if (cmnd[lag] < lowest) lowest = cmnd[lag];
    // Not a note: noise, or a chord strummed.
    if (lowest > 0.35) return null;
    // The first dip about as deep as the deepest, not the deepest itself: a note in a noisy room
    // repeats as well after two or three of its periods as after one, and which of those dips comes
    // out lowest is chance. The deepest would name it an octave or more too low.
    for (let lag = minLag; lag <= maxLag; lag++) {
      if (cmnd[lag] <= lowest + NEAR_LOWEST && cmnd[lag] <= cmnd[lag - 1] && cmnd[lag] <= cmnd[lag + 1]) {
        best = lag;
        break;
      }
    }
    // No dip at all: the curve only falls (or rises) across everything looked at.
    if (best < 0) return null;
  }

  // A dip still going down where the search ends has its bottom past the end: a note lower (or higher)
  // than any looked for, whose pitch would otherwise be read as the end of the range itself.
  if (best === maxLag && cmnd[best + 1] < cmnd[best]) return null;
  if (best === minLag && cmnd[best - 1] < cmnd[best]) return null;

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

/** How many readings on the same note it takes before the tuner shows it. */
const CONFIRM = 2;

/**
 * A steadier reading from the last few. Only the run of readings since the last silence counts, and the
 * note shown is the newest one that at least `CONFIRM` of them agree on, as the middle of those readings:
 * a pluck's first instant or a breath that reads an octave off, or any note for one window, is held back
 * until a second reading confirms it, and shows the note before it meanwhile. Null when the newest is,
 * and when nothing in the run is confirmed yet.
 */
export function steadyPitch(recent: readonly (number | null)[], a4 = 440): number | null {
  if (recent[recent.length - 1] == null) return null;
  const run: number[] = [];
  for (let i = recent.length - 1; i >= 0; i--) {
    const f = recent[i];
    if (f == null) break;
    run.unshift(f);
  }
  const keyOf = (f: number) => {
    const note = noteOf(f, a4);
    return `${note.name}${note.octave}`;
  };
  for (let i = run.length - 1; i >= 0; i--) {
    const key = keyOf(run[i]);
    const same = run.filter((f) => keyOf(f) === key).sort((x, y) => x - y);
    if (same.length >= CONFIRM) return same[Math.floor(same.length / 2)];
  }
  return null;
}

// ==== Reference pitch and a guitar's strings ====

/** The pitch of A4 the tuner names notes from, by default and at the ends of the range it can be set to, Hz. */
export const DEFAULT_A4 = 440;
export const LOWEST_A4 = 430;
export const HIGHEST_A4 = 450;

/** The reference pitch as Settings keeps it: a whole number of Hz from `LOWEST_A4` to `HIGHEST_A4`, 440 for anything else. */
export function tunerA4(raw: unknown): number {
  return typeof raw === 'number' && Number.isFinite(raw) ? Math.max(LOWEST_A4, Math.min(HIGHEST_A4, Math.round(raw))) : DEFAULT_A4;
}

// Standard tuning's open strings as MIDI notes, lowest first: E2 A2 D3 G3 B3 E4.
const STANDARD_STRINGS = [40, 45, 50, 55, 59, 64];

/** One open string to tune to: its note's name (as `noteOf` writes it), octave and pitch. */
export interface StringTarget {
  name: string;
  octave: number;
  frequency: number;
}

/**
 * The open strings of a tuning (pitch classes, lowest first, src/core/tuning.ts) as notes to tune to,
 * each in the octave nearest the same string in standard tuning: Drop D's lowest is D2, a half step
 * down's highest is Eb4.
 */
export function stringTargets(tuning: readonly number[], a4: number): StringTarget[] {
  return tuning.map((pc, i) => {
    const standard = STANDARD_STRINGS[i] ?? STANDARD_STRINGS[STANDARD_STRINGS.length - 1];
    const shift = ((((pc - standard) % 12) + 12 + 6) % 12) - 6;
    const midi = standard + shift;
    const note = noteOf(a4 * 2 ** ((midi - 69) / 12), a4);
    return { name: note.name, octave: note.octave, frequency: note.target };
  });
}

/** How far a string is from its note before the tuner stops pointing at it, in cents: three half steps. */
const STRING_REACH = 300;

/**
 * The string a heard pitch is nearest, for marking it while a guitar is tuned: its place (lowest is 0)
 * and how far off it is in cents (negative is flat, so the string goes up). Null with no pitch, or when
 * no string is within three half steps.
 */
export function nearestString(frequency: number | null, targets: readonly StringTarget[]): { index: number; cents: number } | null {
  if (!frequency || frequency <= 0) return null;
  let best: { index: number; cents: number } | null = null;
  targets.forEach((t, index) => {
    const cents = Math.round(1200 * Math.log2(frequency / t.frequency));
    if (Math.abs(cents) <= STRING_REACH && (!best || Math.abs(cents) < Math.abs(best.cents))) best = { index, cents };
  });
  return best;
}
