/**
 * Working out a take's tempo and key from its samples, for "Work out key" and "Work out tempo" in Song details.
 * Both are guesses that are offered, never written: the person taps Use. The engine only reads the
 * samples (src/state/samples.ts `readMono`); everything here is plain TypeScript and tested.
 *
 * Tempo: the onsets (where the sound gets suddenly louder) are laid out as a signal over time, and the
 * tempo is the spacing at which that signal most nearly repeats (autocorrelation), with a bonus when the
 * double spacing repeats too, so a half-time pulse is not taken for the tempo. Key: how much of each of
 * the twelve notes is heard (Goertzel, which measures one frequency at a time), compared with the
 * Krumhansl-Kessler profiles of how a major and a minor key use them.
 */

import { FASTEST_BPM, SLOWEST_BPM, type Song, type Take } from './types';

/** The rate the samples are read at: enough for the notes below 5 kHz, which is where the key is. */
export const DETECT_RATE = 22050;
/** The most of a take that is listened to, in seconds, so a long take doesn't take long. */
export const DETECT_SECONDS = 60;
/** Less than this much sound can't show a tempo or a key. */
export const SHORTEST_SECONDS = 5;

export type Sure = 'sure' | 'maybe';

export interface TempoGuess {
  bpm: number;
  sure: Sure;
  /**
   * Seconds into what was listened to where the first strong beat falls, the beats being where the onsets
   * line up at `bpm` (`firstStrongBeat`), to start bar 1 there. A guess like the tempo: absent when the
   * beats can't be told apart from the rest.
   */
  firstBeat?: number;
}

export interface KeyGuess {
  /** As the Key field writes it: "G", "Bb", "Am", "F#m". */
  key: string;
  sure: Sure;
  /** The key a note or two off that it could also be, when the two are close: a relative major or minor. */
  alsoCouldBe: string | null;
}

/** Why nothing could be worked out, written for the person. */
export const TOO_SHORT = 'That take is too short. Record at least 5 seconds of playing.';
export const TOO_QUIET = 'That take is too quiet to work anything out from.';
export const NO_TEMPO = "Couldn't tell the tempo. The playing is too loose. Try Tap tempo.";
export const NO_KEY = "Couldn't tell the key. It may be one note or mostly speech. Try the Tuner.";

// ---- Tempo ----

const HOP = 256;
const FRAME = 512;
/** The range of tempos looked for. A tempo outside it is found as its double or half. */
const TEMPO_LOW = 60;
const TEMPO_HIGH = 180;

/** How suddenly the sound gets louder at each hop: the rise in loudness (log scale) across the whole sound and across its brightness. */
export function onsetStrength(samples: ArrayLike<number>): number[] {
  const frames = Math.max(0, Math.floor((samples.length - FRAME) / HOP) + 1);
  const loud: number[] = [];
  const bright: number[] = [];
  for (let f = 0; f < frames; f++) {
    let all = 0;
    let edges = 0;
    const start = f * HOP;
    let prev = samples[start];
    for (let i = 1; i < FRAME; i++) {
      const s = samples[start + i];
      all += s * s;
      const d = s - prev;
      edges += d * d;
      prev = s;
    }
    loud.push(Math.log(1e-6 + all / FRAME));
    bright.push(Math.log(1e-6 + edges / FRAME));
  }
  const out: number[] = [];
  for (let f = 0; f < frames; f++) {
    if (f === 0) {
      out.push(0);
      continue;
    }
    out.push(Math.max(0, loud[f] - loud[f - 1]) + Math.max(0, bright[f] - bright[f - 1]));
  }
  return out;
}

/** The tempo in `samples` (taken at `rate` Hz), or a reason there isn't one to be found. */
export function detectTempo(samples: ArrayLike<number>, rate: number): TempoGuess | { reason: string } {
  if (samples.length / rate < SHORTEST_SECONDS) return { reason: TOO_SHORT };
  if (rms(samples) < 0.002) return { reason: TOO_QUIET };
  const env = onsetStrength(samples);
  // A held note or a hum never gets suddenly louder, so whatever pulse is found in it is only rounding.
  if (env.reduce((m, v) => Math.max(m, v), 0) < 1) return { reason: NO_TEMPO };
  const n = env.length;
  const mean = env.reduce((a, b) => a + b, 0) / n;
  const x = env.map((v) => v - mean);
  const framesPerSecond = rate / HOP;

  const acAt = (lag: number): number => {
    const whole = Math.floor(lag);
    const part = lag - whole;
    return (at(x, whole) * (1 - part) + at(x, whole + 1) * part) / Math.max(1, n - whole);
  };
  const zero = x.reduce((a, b) => a + b * b, 0) / n;
  if (zero <= 1e-9) return { reason: NO_TEMPO };

  // Score each whole tempo from low to high: it repeats at one beat, and at two.
  let best = { bpm: 0, score: -Infinity };
  let total = 0;
  let count = 0;
  for (let bpm = TEMPO_LOW; bpm <= TEMPO_HIGH; bpm += 0.5) {
    const lag = (60 / bpm) * framesPerSecond;
    if (lag * 2 >= n) continue;
    const score = acAt(lag) + 0.5 * acAt(lag * 2) + 0.25 * acAt(lag * 4);
    // A mild pull toward the middle, where songs are, so a slow pulse isn't taken for a half-time one.
    const pulled = score * (1 - 0.1 * Math.abs(Math.log2(bpm / 110)));
    total += Math.max(0, pulled);
    count++;
    if (pulled > best.score) best = { bpm, score: pulled };
  }
  if (count === 0 || best.score <= 0) return { reason: NO_TEMPO };
  const average = total / count;
  const ratio = best.score / Math.max(1e-9, average);
  const strength = best.score / zero;
  // Fewer than eight beats is too few to call steady.
  if ((samples.length / rate) * (best.bpm / 60) < 8 || strength < 0.05 || ratio < 2) return { reason: NO_TEMPO };
  const bpm = clampBpm(Math.round(best.bpm));
  const firstBeat = firstStrongBeat(env, framesPerSecond, best.bpm);
  return { bpm, sure: strength > 0.2 && ratio > 3.5 ? 'sure' : 'maybe', ...(firstBeat !== null ? { firstBeat } : {}) };
}

/** Seconds from the start of the samples to where an onset found at frame `f` of `onsetStrength` happened: the frame's last hop, where the new sound came in. */
function onsetSeconds(f: number, framesPerSecond: number): number {
  return (f + (FRAME - HOP / 2) / HOP) / framesPerSecond;
}

/**
 * Where the first strong beat is, in seconds into the samples, given the onset strength `env` (`onsetStrength`)
 * at `framesPerSecond` and the tempo heard. The beats are the points one beat apart that land on the most onset
 * (every phase within a beat tried, each point allowed a frame or two either side, as a played note never
 * lands exactly); the first strong one is the first of those points whose onset is at least half as strong as
 * the beats usually are, so a quiet breath or a count-off tap before the playing isn't taken for it. Null when
 * the beats don't stand out from what's between them.
 */
export function firstStrongBeat(env: readonly number[], framesPerSecond: number, bpm: number): number | null {
  const period = (60 / bpm) * framesPerSecond;
  const n = env.length;
  if (!(period >= 2) || n < period * 4) return null;
  // The strongest onset within a frame or two of `f`, and where it is.
  const near = (f: number): { at: number; value: number } => {
    let at = Math.round(f);
    let value = -Infinity;
    for (let i = Math.max(0, Math.round(f) - 2); i <= Math.min(n - 1, Math.round(f) + 2); i++) {
      if (env[i] > value) {
        value = env[i];
        at = i;
      }
    }
    return { at, value: Math.max(0, value) };
  };
  let best = { phase: 0, score: -Infinity };
  let total = 0;
  let tries = 0;
  for (let phase = 0; phase < period; phase += 0.5) {
    let score = 0;
    let count = 0;
    for (let f = phase; f < n; f += period, count++) score += near(f).value;
    score /= Math.max(1, count);
    total += score;
    tries++;
    if (score > best.score) best = { phase, score };
  }
  // Points between the beats picked up as much: the playing has no beat to line up with.
  if (!(best.score > 0) || best.score < 1.5 * (total / tries)) return null;
  const points: { at: number; value: number }[] = [];
  for (let f = best.phase; f < n; f += period) points.push(near(f));
  const values = points.map((p) => p.value).sort((a, b) => a - b);
  const usual = values[Math.floor(values.length / 2)];
  const first = points.find((p) => p.value >= usual * 0.5 && p.value > 0);
  return first ? Math.round(onsetSeconds(first.at, framesPerSecond) * 1000) / 1000 : null;
}

/**
 * Where in the song a moment `at` seconds into `take` plays: on the first clip of it that plays that moment,
 * for starting bar 1 there (Work out tempo's first strong beat). Null when no clip plays it, so there's nowhere
 * in the song to put bar 1.
 */
export function songTimeOfTake(song: Pick<Song, 'tracks'>, takeId: string, at: number): number | null {
  let out: number | null = null;
  for (const t of song.tracks) {
    if (t.reference) continue;
    for (const c of t.clips) {
      if (c.takeId !== takeId || at < c.offset - 1e-6 || at >= c.offset + c.length) continue;
      const songTime = c.start + (at - c.offset);
      if (out === null || songTime < out) out = songTime;
    }
  }
  return out;
}

/**
 * The tempos a heard one could as well be: half time and double time, the beat counted at half or twice
 * the rate, which listening alone can't tell apart. Each only when it's a tempo a song can have.
 */
export function otherTempos(bpm: number): { bpm: number; label: 'Half time' | 'Double time' }[] {
  const out: { bpm: number; label: 'Half time' | 'Double time' }[] = [];
  const half = Math.round(bpm / 2);
  const double = Math.round(bpm * 2);
  if (half >= SLOWEST_BPM) out.push({ bpm: half, label: 'Half time' });
  if (double <= FASTEST_BPM) out.push({ bpm: double, label: 'Double time' });
  return out;
}

function clampBpm(bpm: number): number {
  return Math.min(FASTEST_BPM, Math.max(SLOWEST_BPM, bpm));
}

function at(x: readonly number[], lag: number): number {
  let sum = 0;
  for (let i = 0; i + lag < x.length; i++) sum += x[i] * x[i + lag];
  return sum;
}

function rms(samples: ArrayLike<number>): number {
  let sum = 0;
  for (let i = 0; i < samples.length; i++) sum += samples[i] * samples[i];
  return samples.length ? Math.sqrt(sum / samples.length) : 0;
}

// ---- Key ----

const WINDOW = 8192;
const STEP = 8192;
/** MIDI notes listened to: C2 to B5, where a key's notes and chords are. */
const LOW_NOTE = 36;
const HIGH_NOTE = 83;

/** How much of each note (C is 0, C# is 1, and so on) is heard through the sound, as relative amounts. */
export function chromagram(samples: ArrayLike<number>, rate: number): number[] {
  const chroma = new Array<number>(12).fill(0);
  const window = new Float64Array(WINDOW);
  for (let i = 0; i < WINDOW; i++) window[i] = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (WINDOW - 1));
  const buffer = new Float64Array(WINDOW);
  const hearing = (note: number, cents: number) => 2 * Math.cos((2 * Math.PI * midiHz(note + cents)) / rate);
  const on: number[] = [];
  const near: number[][] = [];
  for (let note = LOW_NOTE; note <= HIGH_NOTE; note++) {
    on.push(hearing(note, 0));
    near.push([hearing(note, -0.5), hearing(note, 0.5)]);
  }
  for (let start = 0; start + WINDOW <= samples.length; start += STEP) {
    let power = 0;
    for (let i = 0; i < WINDOW; i++) {
      buffer[i] = samples[start + i] * window[i];
      power += buffer[i] * buffer[i];
    }
    // A pause between notes tells nothing about the key.
    if (power / WINDOW < 1e-6) continue;
    const frame = new Array<number>(12).fill(0);
    for (let note = LOW_NOTE; note <= HIGH_NOTE; note++) {
      const k = note - LOW_NOTE;
      // A played note stands out from the pitches half a step either side of it; noise doesn't.
      const heard = magnitude(buffer, on[k]) - 0.5 * (magnitude(buffer, near[k][0]) + magnitude(buffer, near[k][1]));
      if (heard > 0) frame[note % 12] += heard;
    }
    // Each window counts the same however loud it is, so a loud chord doesn't outvote the rest.
    const top = Math.max(...frame);
    if (top > 0) for (let p = 0; p < 12; p++) chroma[p] += frame[p] / top;
  }
  return chroma;
}

/** How much of the frequency whose coefficient is `coefficient` (2 cos of its angle per sample) is in `buffer`: Goertzel's algorithm. */
function magnitude(buffer: Float64Array, coefficient: number): number {
  let s1 = 0;
  let s2 = 0;
  for (let i = 0; i < buffer.length; i++) {
    const s0 = buffer[i] + coefficient * s1 - s2;
    s2 = s1;
    s1 = s0;
  }
  return Math.sqrt(Math.max(0, s1 * s1 + s2 * s2 - coefficient * s1 * s2));
}

function midiHz(note: number): number {
  return 440 * Math.pow(2, (note - 69) / 12);
}

/** Krumhansl and Kessler's ratings of how well each note fits a major or a minor key, from its own note up. */
const MAJOR = [6.35, 2.23, 3.48, 2.33, 4.38, 4.09, 2.52, 5.19, 2.39, 3.66, 2.29, 2.88];
const MINOR = [6.33, 2.68, 3.52, 5.38, 2.6, 3.53, 2.54, 4.75, 3.98, 2.69, 3.34, 3.17];

const MAJOR_NAMES = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B'];
const MINOR_NAMES = ['Cm', 'C#m', 'Dm', 'Ebm', 'Em', 'Fm', 'F#m', 'Gm', 'G#m', 'Am', 'Bbm', 'Bm'];

function correlation(a: readonly number[], b: readonly number[]): number {
  const ma = a.reduce((x, y) => x + y, 0) / a.length;
  const mb = b.reduce((x, y) => x + y, 0) / b.length;
  let ab = 0;
  let aa = 0;
  let bb = 0;
  for (let i = 0; i < a.length; i++) {
    ab += (a[i] - ma) * (b[i] - mb);
    aa += (a[i] - ma) ** 2;
    bb += (b[i] - mb) ** 2;
  }
  return aa > 0 && bb > 0 ? ab / Math.sqrt(aa * bb) : 0;
}

/** Every key (the twelve majors, then the twelve minors) with how well `chroma` fits it, best first. */
export function rankKeys(chroma: readonly number[]): { key: string; fit: number; root: number; minor: boolean }[] {
  const ranked: { key: string; fit: number; root: number; minor: boolean }[] = [];
  for (let root = 0; root < 12; root++) {
    const major = Array.from({ length: 12 }, (_, p) => MAJOR[(p - root + 12) % 12]);
    const minor = Array.from({ length: 12 }, (_, p) => MINOR[(p - root + 12) % 12]);
    ranked.push({ key: MAJOR_NAMES[root], fit: correlation(chroma, major), root, minor: false });
    ranked.push({ key: MINOR_NAMES[root], fit: correlation(chroma, minor), root, minor: true });
  }
  return ranked.sort((a, b) => b.fit - a.fit);
}

/** The key `samples` (taken at `rate` Hz) are most likely in, or a reason there isn't one to be found. */
export function detectKey(samples: ArrayLike<number>, rate: number): KeyGuess | { reason: string } {
  if (samples.length / rate < SHORTEST_SECONDS) return { reason: TOO_SHORT };
  if (rms(samples) < 0.002) return { reason: TOO_QUIET };
  const chroma = chromagram(samples, rate);
  if (chroma.every((v) => v <= 0)) return { reason: NO_KEY };
  const [first, second, third] = rankKeys(chroma);
  if (first.fit < 0.5) return { reason: NO_KEY };
  // A relative major and minor share every note, so the runner-up is usually one of those.
  const relative = (a: { root: number; minor: boolean }, b: { root: number; minor: boolean }) =>
    a.minor !== b.minor && (a.minor ? (a.root + 3) % 12 === b.root : (b.root + 3) % 12 === a.root);
  const close = [second, third].find((k) => k && first.fit - k.fit < 0.12 && relative(first, k));
  const margin = first.fit - (close ? (second === close ? third : second) : second).fit;
  return {
    key: first.key,
    sure: !close && first.fit > 0.75 && margin > 0.08 ? 'sure' : 'maybe',
    alsoCouldBe: close ? close.key : null,
  };
}

/** Whether a result is a guess rather than a reason. */
export function guessed<T extends object>(result: T | { reason: string }): result is T {
  return !('reason' in result);
}

/** The takes that can be listened to, newest first: the person's own recordings, not a reference and not a drum machine's. */
export function detectableTakes(song: Pick<Song, 'takes'>): Take[] {
  return song.takes.filter((t) => !t.reference && !t.made && t.duration > 0).sort((a, b) => (a.recordedAt < b.recordedAt ? 1 : a.recordedAt > b.recordedAt ? -1 : 0));
}

/** How the card says how sure a guess is. */
export function sureLine(sure: Sure): string {
  return sure === 'sure' ? 'Fairly sure.' : 'Not sure. Check it by ear.';
}
