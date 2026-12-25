import { hash } from './drums';
import { mixChannels } from './pcm';
import { isPlayed } from './stretchedTakes';
import { fft, hann } from './synth';
import { LONGEST_HELD, clipTooLong, clipTooLongText, madeCopyFile, parseMadeCopies, partsKeyPart, playedParts } from './takeParts';
import type { CleanSettings, HumAt, MadeCopy, Song, Take, TakePart, Track, TrackClean } from './types';

/**
 * Clean up: a recording's steady background hiss and mains hum taken out, for a whole track (made
 * again in the background whenever its settings or its recordings change, src/state/useClean.ts) or
 * as a cleaned version of one take (src/state/clean.ts). On a track it comes before pitch correction,
 * which tunes the cleaned copy.
 *
 * Hum is a mains buzz at 50 or 60 Hz and the notes above it (its harmonics), so it's taken out with a
 * narrow notch at each (`humNotches`), a few hertz wide, which leaves a voice or a guitar alone.
 *
 * Hiss is learned from the recording's quiet moments, where there's only the noise (`quietMoments`
 * finds them, `noiseProfile` learns how loud the noise is at each pitch). A recording played or sung
 * all the way through has none, and its hiss is left as it is: the ends of its notes are not noise.
 * Then every moment is split into its pitches (an FFT),
 * each pitch is turned down by as much as it's no louder than the noise (`hissGain`), and the pieces
 * are put back together. Strength sets how far above the noise counts as noise and how far down it's
 * turned. Gains rise at once and fall over a few frames, so a fading note isn't chopped into chirps.
 * The two channels of a stereo recording are turned down together, from their mix, so left and right
 * stay where they were.
 *
 * The engine only reads the take's samples and writes the cleaned file; everything here is tested.
 */

// ==== Settings ====

export const HISS_LABELS = ['Off', 'Light', 'Medium', 'Strong'];
export const HISS_HINTS = [
  '',
  'Takes out a little.',
  'Takes out most hiss. Start here.',
  'Takes out nearly all. Quiet parts can sound watery.',
];
/** The notes a hum is at: 60 Hz in North America, 50 Hz in most other places. */
export const HUM_CHOICES: readonly HumAt[] = [50, 60];
export const HUM_NOTE = '60 Hz in North America, 50 Hz in most other places.';

const TOP_HISS = HISS_LABELS.length - 1;
const hissStep = (v: number) => Math.min(TOP_HISS, Math.max(0, Math.round(v)));

/** Where a track or a cleaned version starts: Medium hiss, and the hum found in the recording if there is one. */
export function cleanStart(found: HumAt | null): CleanSettings {
  return { hiss: 2, hum: found };
}

/** A track's clean up, or where it would start (off) when it has none yet. */
export function cleanOf(track: Pick<Track, 'clean'>, found: HumAt | null): TrackClean {
  return track.clean ?? { ...cleanStart(found), on: false };
}

/** Whether a track can be cleaned: not a Drums or note track, which have no noise, nor a reference, which is someone else's recording. */
export function canClean(track: Pick<Track, 'drums' | 'notes' | 'reference' | 'isGroup'>): boolean {
  // A group plays no recordings of its own (src/core/groups.ts).
  return !track.drums && !track.notes && !track.reference && !track.isGroup;
}

/** Whether these settings change anything. */
export function cleansAnything(s: CleanSettings): boolean {
  return s.hiss > 0 || s.hum !== null;
}

/** The Hum row's line: the note being taken out, or what listening to the quiet parts found when none is. */
export function humDetailText(hum: HumAt | null, found: HumAt | null | undefined): string {
  if (hum) return hum === found ? `${hum} Hz, found in the quiet parts` : `${hum} Hz`;
  return found === null ? 'No hum found in the quiet parts' : 'Off';
}

// ==== Hum ====

/** The highest note a hum's notches go up to. */
const HUM_TOP = 1000;
/** How wide each notch is, in hertz: mains hum holds its note to a fraction of that. */
const NOTCH_WIDTH = 3;

interface Biquad {
  b0: number;
  b1: number;
  b2: number;
  a1: number;
  a2: number;
}

/** A narrow notch (RBJ's) at `at` Hz, `width` Hz wide. */
function notch(at: number, width: number, rate: number): Biquad {
  const w = (2 * Math.PI * at) / rate;
  const q = at / width;
  const alpha = Math.sin(w) / (2 * q);
  const a0 = 1 + alpha;
  const cos = Math.cos(w);
  return { b0: 1 / a0, b1: (-2 * cos) / a0, b2: 1 / a0, a1: (-2 * cos) / a0, a2: (1 - alpha) / a0 };
}

/** The notches that take out a hum at `hum` Hz: its note and each one above it up to 1 kHz (or what the rate can hold). */
export function humNotches(hum: HumAt, rate: number): Biquad[] {
  const out: Biquad[] = [];
  for (let k = 1; k * hum <= Math.min(HUM_TOP, rate / 2 - NOTCH_WIDTH); k++) out.push(notch(k * hum, NOTCH_WIDTH, rate));
  return out;
}

/**
 * Samples filtered between reports of progress, so the screen can draw: with a hum's sixteen or twenty
 * notches, a piece this long is a few hundredths of a second's work on a phone.
 */
const FILTER_PIECE = 1 << 14;
/**
 * How long a notch takes to settle, in seconds: one this narrow rings for a few tenths of a second
 * after it starts, and until it has stopped the hum comes through.
 */
const NOTCH_SETTLE = 0.3;

/** `out[from..to)` through each of `filters` in turn, in place, forward in time or (`step` -1, from `to - 1` down) backward. */
function runFilters(out: Float32Array, from: number, to: number, step: 1 | -1, filters: readonly Biquad[], state: number[][]): void {
  const first = step > 0 ? from : to - 1;
  const count = to - from;
  for (const [n, f] of filters.entries()) {
    let [x1, x2, y1, y2] = state[n];
    for (let k = 0, i = first; k < count; k++, i += step) {
      const x = out[i];
      const y = f.b0 * x + f.b1 * x1 + f.b2 * x2 - f.a1 * y1 - f.a2 * y2;
      x2 = x1;
      x1 = x;
      y2 = y1;
      y1 = y;
      out[i] = y;
    }
    state[n] = [x1, x2, y1, y2];
  }
}

/**
 * `samples` through each of `filters` in turn, as a new array, a piece at a time. Yields how far along it is.
 *
 * The notches start cold, so run from the first sample they let the hum through for the first 0.3 s
 * of every cleaned take. The start is therefore filtered backward in time as well, from a little
 * further in, where it's those samples the notches settle on, and the take opens with that: the
 * backward pass up to `NOTCH_SETTLE`, crossfaded into the forward one over as long again. A notch
 * takes out the same notes either way round, so the two agree everywhere but within a few hertz of the hum.
 */
function* filtered(samples: Float32Array, filters: readonly Biquad[], rate: number): Generator<number, Float32Array> {
  // `slice`, not `Float32Array.from`, which goes through the samples one at a time: a tenth of a second for a long take.
  const out = samples.slice();
  // A take too short to settle in gets as much of each pass as there is.
  const settle = Math.min(Math.round(NOTCH_SETTLE * rate), Math.floor(out.length / 3));
  const head = out.slice(0, 3 * settle);
  const backward = filters.map(() => [0, 0, 0, 0]);
  for (let to = head.length; to > 0; to -= FILTER_PIECE) {
    runFilters(head, Math.max(0, to - FILTER_PIECE), to, -1, filters, backward);
    yield 0;
  }
  // Each filter's last two inputs and outputs, carried from one piece to the next.
  const state = filters.map(() => [0, 0, 0, 0]);
  for (let from = 0; from < out.length; from += FILTER_PIECE) {
    const to = Math.min(out.length, from + FILTER_PIECE);
    runFilters(out, from, to, 1, filters, state);
    yield to / out.length;
  }
  for (let i = 0; i < 2 * settle; i++) {
    const forward = i < settle ? 0 : (i - settle) / settle;
    out[i] = head[i] * (1 - forward) + out[i] * forward;
  }
  return out;
}

/** The rate a recording is read at to look for hum: plenty for its first six notes. */
export const HUM_READ_RATE = 11025;
/** Samples per frame when looking for hum: at 11 kHz, 2.7 Hz between the pitches it tells apart. */
const HUM_FFT = 4096;
/** How far a hum's note has to stand above the pitches around it, in dB, to count. */
const HUM_STANDS_OUT = 8;
/** How many of a hum's notes have to stand out for it to be a hum and not a sung note. */
const HUM_NOTES_NEEDED = 2;

/**
 * The mains hum in a recording, or null when there's none: in its quietest frames, where there's only
 * the noise, at least two of the hum's first six notes stand out above the pitches around them. When
 * both 50 and 60 Hz do, the one that stands out more.
 */
export function findHum(samples: Float32Array, rate: number): HumAt | null {
  const power = quietSpectrum(samples, HUM_FFT);
  if (!power) return null;
  const binHz = rate / HUM_FFT;
  const db = Array.from(power, (p) => 10 * Math.log10(p + 1e-20));
  let best: { hum: HumAt; score: number } | null = null;
  for (const hum of [50, 60] as const) {
    let notes = 0;
    let score = 0;
    for (let k = 1; k <= 6 && k * hum < rate / 2 - 20 * binHz; k++) {
      const at = Math.round((k * hum) / binHz);
      // Too coarse a frame to tell the hum's note from the pitches around it.
      if (at - 10 < 1) continue;
      const peak = Math.max(db[at - 1], db[at], db[at + 1]);
      const around: number[] = [];
      for (let d = 4; d <= 10; d++) around.push(db[at - d], db[at + d]);
      around.sort((a, b) => a - b);
      const above = peak - around[around.length >> 1];
      if (above >= HUM_STANDS_OUT) {
        notes++;
        score += above;
      }
    }
    if (notes >= HUM_NOTES_NEEDED && (!best || score > best.score)) best = { hum, score };
  }
  return best?.hum ?? null;
}

/** The share of frames, quietest first, taken to be only noise. */
const QUIET_SHARE = 0.1;
/** Frames quieter than this (about -90 dB) are digital silence, which holds no noise to learn. */
const SILENT = 1e-9;

/** Frames measured, and frames split into their pitches, between reports of progress, so the screen can draw. */
const QUIET_MEASURED = 256;
const QUIET_SPLIT = 8;

/** `work` run to its end at once, for where the wait is short enough not to need the screen drawn in between. */
function atOnce<T>(work: Generator<number, T>): T {
  for (;;) {
    const s = work.next();
    if (s.done) return s.value;
  }
}

/** How loud each pitch is, averaged over the quietest tenth of `samples`' frames of `size`; null when there's nothing but silence. */
function quietSpectrum(samples: Float32Array, size: number): Float64Array | null {
  return atOnce(quietSpectrumSteps(samples, size));
}

/**
 * `quietSpectrum` a piece at a time, yielding how far along it is: over a five minute take it's a
 * second or two's work, which done in one piece left the screen still for that long.
 */
function* quietSpectrumSteps(samples: Float32Array, size: number): Generator<number, Float64Array | null> {
  const hop = size >> 1;
  const starts: { at: number; energy: number }[] = [];
  let measured = 0;
  for (let at = 0; at + size <= samples.length; at += hop) {
    let e = 0;
    for (let i = 0; i < size; i++) e += samples[at + i] * samples[at + i];
    if (e / size > SILENT) starts.push({ at, energy: e });
    // Measuring is the first half of the work; splitting the quiet frames into pitches is the second.
    if (++measured % QUIET_MEASURED === 0) yield (0.5 * at) / samples.length;
  }
  if (starts.length === 0) return null;
  starts.sort((a, b) => a.energy - b.energy);
  const quiet = starts.slice(0, Math.max(1, Math.round(starts.length * QUIET_SHARE)));
  const w = hann(size);
  const out = new Float64Array(size / 2 + 1);
  const re = new Float64Array(size);
  const im = new Float64Array(size);
  for (const [n, { at }] of quiet.entries()) {
    for (let i = 0; i < size; i++) {
      re[i] = samples[at + i] * w[i];
      im[i] = 0;
    }
    fft(re, im);
    for (let k = 0; k < out.length; k++) out[k] += (re[k] * re[k] + im[k] * im[k]) / quiet.length;
    if ((n + 1) % QUIET_SPLIT === 0) yield 0.5 + (0.5 * (n + 1)) / quiet.length;
  }
  return out;
}

// ==== Quiet moments ====

/** A stretch of a recording with only its noise in it, in seconds from its start. */
export interface QuietMoment {
  from: number;
  to: number;
}

/** Seconds per frame when looking for quiet moments: long enough that steady noise measures the same from one to the next. */
const MOMENT_FRAME = 0.1;
/** How long the noise has to hold its level, in seconds, to be the recording's noise and not the end of a note. */
const STEADY_FOR = 0.8;
/** How far a stretch's frames may differ, in dB, and still be steady: room noise wanders this much. */
const STEADY_WITHIN = 3;
/**
 * How far a stretch's second half may be under or over its first, in dB. Noise has no direction; a note
 * dying away keeps falling, and one that takes under three seconds or so to fall away shows here.
 */
const NO_TREND_WITHIN = 1;
/** How far under the recording's loud parts its noise has to be, in dB: closer than that and it's part of the playing. */
const WELL_BELOW = 20;
/** How far above the noise's level a frame may be, in dB, and still be taken for noise. */
const AT_FLOOR = 3;
/** The share of frames, loudest first, taken to be the playing. */
const LOUD_SHARE = 0.1;

const ratioOf = (db: number) => 10 ** (db / 10);

/**
 * The moments of a recording that hold only its noise, for the hiss to be learned from: where its
 * level stays put for most of a second, well under the loud parts, and everywhere else that's as
 * quiet as that. Empty when there are none (a take played or sung all the way through, whose
 * quietest moments are the ends of notes, or one that's level all the way through), and then the hiss
 * is left alone (`cleanSamples`), which the screen says (`hissLeftText`).
 *
 * Listened for in the same samples the hum is (src/state/clean.ts), so the screen and the cleaning
 * go by one answer.
 */
export function quietMoments(samples: Float32Array, rate: number): QuietMoment[] {
  const frame = Math.max(2, Math.round(MOMENT_FRAME * rate));
  const hop = frame >> 1;
  const energy: number[] = [];
  for (let at = 0; at + frame <= samples.length; at += hop) {
    let e = 0;
    for (let i = 0; i < frame; i++) e += samples[at + i] * samples[at + i];
    energy.push(e / frame);
  }
  // Frames in a stretch `STEADY_FOR` long.
  const run = Math.max(2, Math.ceil((STEADY_FOR * rate - frame) / hop) + 1);
  const half = run >> 1;
  const steady = ratioOf(STEADY_WITHIN);
  const trend = ratioOf(NO_TREND_WITHIN);
  let floor: number | null = null;
  for (let f = 0; f + run <= energy.length; f++) {
    let low = Infinity;
    let high = 0;
    let sum = 0;
    let first = 0;
    let second = 0;
    for (let i = 0; i < run; i++) {
      const e = energy[f + i];
      low = Math.min(low, e);
      high = Math.max(high, e);
      sum += e;
      if (i < half) first += e;
      if (i >= run - half) second += e;
    }
    // Digital silence holds no noise to learn.
    if (!(low > SILENT) || high > low * steady) continue;
    if (first > second * trend || second > first * trend) continue;
    if (floor === null || sum / run < floor) floor = sum / run;
  }
  if (floor === null) return [];
  const sounding = energy.filter((e) => e > SILENT).sort((a, b) => b - a);
  const loudest = sounding.slice(0, Math.max(1, Math.round(sounding.length * LOUD_SHARE)));
  const loud = loudest.reduce((a, b) => a + b, 0) / loudest.length;
  if (loud < floor * ratioOf(WELL_BELOW)) return [];
  const most = floor * ratioOf(AT_FLOOR);
  const out: QuietMoment[] = [];
  for (let f = 0; f < energy.length; f++) {
    if (!(energy[f] > SILENT && energy[f] <= most)) continue;
    const from = (f * hop) / rate;
    const to = (f * hop + frame) / rate;
    const last = out[out.length - 1];
    if (last && from <= last.to) last.to = to;
    else out.push({ from, to });
  }
  return out;
}

/** What the screen says under Hiss about recordings with no quiet moment, by name; null when there are none. */
export function hissLeftText(names: readonly string[]): string | null {
  if (names.length === 0) return null;
  if (names.length === 1) return `${names[0]} has no quiet moment to learn the hiss from, so its hiss is left as it is.`;
  const listed = `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;
  return `${listed} have no quiet moment to learn the hiss from, so their hiss is left as it is.`;
}

/** Why a cleaned version can't be made of a take whose hiss is left as it is and that has no hum picked. */
export function nothingToCleanText(name: string): string {
  return `${name} has no quiet moment to learn the hiss from, and no hum is picked, so there's nothing to take out.`;
}

/** The settings a recording is really cleaned with: no hiss taken out when it has no quiet moment to learn it from. */
export function cleanedAs(s: CleanSettings, quiet: readonly QuietMoment[]): CleanSettings {
  return quiet.length > 0 ? s : { ...s, hiss: 0 };
}

// ==== Hiss ====

/** Samples per frame: 46 ms at 44.1 kHz, fine enough to follow a voice and to tell hiss's pitches apart. */
export const HISS_FFT = 2048;
const HISS_HOP = HISS_FFT / 4;
/** A Hann window at analysis and again at synthesis, a quarter frame apart, adds up to this everywhere. */
const OVERLAP_SUM = 1.5;

/** For each strength: how far above the noise's level still counts as noise, and the least a pitch is turned down to. */
const HISS_IS: readonly { over: number; floor: number }[] = [
  { over: 0, floor: 1 },
  { over: 1.5, floor: 0.5 },
  { over: 2, floor: 0.25 },
  { over: 3, floor: 0.1 },
];
/** How much of a gain is kept from one frame to the next as it falls: a fading note eases down instead of chirping. */
const FALL = 0.6;
/**
 * FFTs between reports of progress while gating, so the screen can draw. Each is a couple of
 * thousandths of a second on a phone: at 64 frames a piece (two FFTs each in mono, five in stereo) the
 * screen stood still for a third of a second at a time, or most of one.
 */
const HISS_PIECE_FFTS = 16;

/** The most frames the noise is learned from: plenty to average, and a take that's mostly quiet isn't all split into its pitches. */
const MOST_NOISE_FRAMES = 512;

/**
 * How loud the noise is at each of a frame's pitches (as a magnitude), learned from the recording's
 * quiet moments (`quietMoments`); null when it has none.
 */
export function noiseProfile(samples: Float32Array, rate: number, quiet: readonly QuietMoment[]): Float64Array | null {
  return atOnce(noiseProfileSteps(samples, rate, quiet));
}

/** `noiseProfile` a piece at a time, yielding how far along it is. */
function* noiseProfileSteps(samples: Float32Array, rate: number, quiet: readonly QuietMoment[]): Generator<number, Float64Array | null> {
  const size = HISS_FFT;
  const hop = size >> 1;
  let starts: number[] = [];
  for (const m of quiet) {
    const end = Math.min(samples.length, Math.round(m.to * rate));
    for (let at = Math.max(0, Math.round(m.from * rate)); at + size <= end; at += hop) starts.push(at);
  }
  if (starts.length > MOST_NOISE_FRAMES) {
    const every = starts.length / MOST_NOISE_FRAMES;
    starts = Array.from({ length: MOST_NOISE_FRAMES }, (_, i) => starts[Math.floor(i * every)]);
  }
  const w = hann(size);
  const power = new Float64Array(size / 2 + 1);
  const re = new Float64Array(size);
  const im = new Float64Array(size);
  let used = 0;
  for (const [n, at] of starts.entries()) {
    let e = 0;
    for (let i = 0; i < size; i++) {
      e += samples[at + i] * samples[at + i];
      re[i] = samples[at + i] * w[i];
      im[i] = 0;
    }
    if (e / size > SILENT) {
      fft(re, im);
      for (let k = 0; k < power.length; k++) power[k] += re[k] * re[k] + im[k] * im[k];
      used++;
    }
    if ((n + 1) % QUIET_SPLIT === 0) yield (n + 1) / starts.length;
  }
  return used > 0 ? power.map((p) => Math.sqrt(p / used)) : null;
}

/** How far to turn a pitch down: as much as its level is made of noise, by `strength`, never below its floor. */
export function hissGain(level: number, noise: number, strength: number): number {
  const { over, floor } = HISS_IS[hissStep(strength)];
  if (over === 0 || level <= 0) return 1;
  const left = 1 - ((over * noise) / level) ** 2;
  return Math.max(floor, Math.sqrt(Math.max(0, left)));
}

/** Samples mixed between reports of progress, so the screen can draw. */
const MIX_PIECE = 1 << 17;

/** `mixChannels` a piece at a time, yielding how far along it is: a long stereo take is too much to mix in one go. */
function* mixedSteps(channels: readonly Float32Array[]): Generator<number, Float32Array> {
  const n = Math.min(...channels.map((c) => c.length));
  const out = new Float32Array(n);
  for (let from = 0; from < n; from += MIX_PIECE) {
    const to = Math.min(n, from + MIX_PIECE);
    out.set(mixChannels(channels.map((c) => c.subarray(from, to))), from);
    yield to / n;
  }
  return out;
}

/** Runs `work`, reporting its progress as `from`..`to` of the whole. */
function* part<T>(work: Generator<number, T>, from: number, to: number): Generator<number, T> {
  for (;;) {
    const s = work.next();
    if (s.done) return s.value;
    yield from + (to - from) * s.value;
  }
}

/**
 * Each of `channels` with its hiss turned down: the gains for each frame are worked out from `mix`
 * (the channels mixed, or the one channel) against `noise`, and the same gains go on every channel.
 */
function* gateHiss(channels: readonly Float32Array[], mix: Float32Array, noise: Float64Array, strength: number): Generator<number, Float32Array[]> {
  const n = HISS_FFT;
  const bins = n / 2 + 1;
  const length = mix.length;
  const w = hann(n);
  const outs = channels.map(() => new Float32Array(length + 2 * n));
  const re = new Float64Array(n);
  const im = new Float64Array(n);
  const gains = new Float64Array(bins);
  const last = new Float64Array(bins).fill(1);
  const smooth = new Float64Array(bins);
  // As `hissGain` works it out, inlined: it's run for every pitch of every frame.
  const { over, floor } = HISS_IS[hissStep(strength)];
  const frames = Math.ceil((length + n) / HISS_HOP);
  // One FFT for the mix, then one each way for every channel (the mix is the channel when there's one).
  const piece = Math.max(1, Math.round(HISS_PIECE_FFTS / (channels.length === 1 ? 2 : 1 + 2 * channels.length)));
  // Frames start a whole frame before the first sample so every sample is covered by four of them.
  for (let f = 0; f < frames; f++) {
    const at = f * HISS_HOP - n;
    const load = (src: Float32Array) => {
      for (let i = 0; i < n; i++) {
        const j = at + i;
        re[i] = j >= 0 && j < length ? src[j] * w[i] : 0;
        im[i] = 0;
      }
      fft(re, im);
    };
    load(mix);
    for (let k = 0; k < bins; k++) {
      const level = Math.hypot(re[k], im[k]);
      gains[k] = level > 0 ? Math.max(floor, Math.sqrt(Math.max(0, 1 - ((over * noise[k]) / level) ** 2))) : 1;
    }
    // Across neighboring pitches too, so one pitch isn't let through alone.
    for (let k = 0; k < bins; k++) {
      const g = (gains[Math.max(0, k - 1)] + gains[k] + gains[Math.min(bins - 1, k + 1)]) / 3;
      smooth[k] = Math.max(g, last[k] * FALL + g * (1 - FALL));
      last[k] = smooth[k];
    }
    for (const [c, channel] of channels.entries()) {
      if (channel !== mix || c > 0) load(channel);
      for (let k = 0; k < bins; k++) {
        re[k] *= smooth[k];
        im[k] *= smooth[k];
        if (k > 0 && k < n / 2) {
          re[n - k] = re[k];
          im[n - k] = -im[k];
        }
      }
      fft(re, im, true);
      const out = outs[c];
      for (let i = 0; i < n; i++) out[at + n + i] += (re[i] * w[i]) / OVERLAP_SUM;
    }
    if (f % piece === 0) yield f / frames;
  }
  return outs.map((o) => o.slice(n, n + length));
}

// ==== Cleaning ====

/** The longest take, or clip of a longer one, that can be cleaned, in seconds. */
export const MAX_CLEAN_SECONDS = LONGEST_HELD;

/** `channels` with the hum notched out (the same arrays when there is no hum to take out). */
function* humRemoved(channels: readonly Float32Array[], rate: number, hum: HumAt | null): Generator<number, Float32Array[]> {
  if (!hum) return channels.map((c) => c);
  const notches = humNotches(hum, rate);
  const out: Float32Array[] = [];
  const share = 0.3 / channels.length;
  for (const [i, c] of channels.entries()) out.push(yield* part(filtered(c, notches, rate), share * i, share * (i + 1)));
  return out;
}

/** The channels as one, to learn the hiss from and to work out the gains by: the channel itself when there is one. */
function* mixOf(out: readonly Float32Array[]): Generator<number, Float32Array> {
  return out.length === 1 ? out[0] : yield* part(mixedSteps(out), 0.3, 0.3);
}

/**
 * How loud the hiss is at each pitch, learned from `channels` (a whole take) as `cleanSamples` learns it:
 * the hum taken out first, the channels mixed, the noise heard in `quiet`. Null when there is nothing to
 * learn from. Handed to `cleanSamples` as `learned` to clean a stretch of the take by the take's own
 * noise, which is how a few seconds are heard (src/core/cleanPreview.ts).
 */
export function* learnNoise(channels: readonly Float32Array[], rate: number, hum: HumAt | null, quiet: readonly QuietMoment[]): Generator<number, Float64Array | null> {
  const out = yield* humRemoved(channels, rate, hum);
  return yield* part(noiseProfileSteps(yield* mixOf(out), rate, quiet), 0.3, 1);
}

/** Seconds of a long take's quiet its hiss is learned from: what `MOST_NOISE_FRAMES` cover, near enough. */
const NOISE_SECONDS = 12;
/** The longest piece of one quiet moment read, so what's learned from comes from all through the take. */
const NOISE_PIECE = 1;
/** Seconds read before each piece, for the hum's filters to settle in. */
const NOISE_LEAD = 0.5;

/**
 * What to read of a take too long to hold whole (src/core/takeParts.ts), to learn its hiss as
 * `learnNoise` learns a whole take's: short pieces of its quiet moments spread through it (`reads`),
 * and where the quiet is once they're joined in that order (`quiet`).
 */
export function noiseReads(moments: readonly QuietMoment[]): { reads: QuietMoment[]; quiet: QuietMoment[] } {
  const pieces: QuietMoment[] = [];
  for (const m of moments) {
    const count = Math.max(1, Math.ceil((m.to - m.from) / NOISE_PIECE - 1e-6));
    const size = (m.to - m.from) / count;
    for (let i = 0; i < count; i++) pieces.push({ from: m.from + i * size, to: m.from + (i + 1) * size });
  }
  const total = pieces.reduce((sum, p) => sum + p.to - p.from, 0);
  const most = total > NOISE_SECONDS ? Math.max(1, Math.floor((pieces.length * NOISE_SECONDS) / total)) : pieces.length;
  const picked = most < pieces.length ? Array.from({ length: most }, (_, i) => pieces[Math.floor((i * pieces.length) / most)]) : pieces;
  const reads: QuietMoment[] = [];
  const quiet: QuietMoment[] = [];
  let at = 0;
  for (const p of picked) {
    const lead = Math.min(NOISE_LEAD, p.from);
    reads.push({ from: p.from - lead, to: p.to });
    quiet.push({ from: at + lead, to: at + lead + p.to - p.from });
    at += lead + p.to - p.from;
  }
  return { reads, quiet };
}

/**
 * A take cleaned as `s` says, one array per channel at `rate`. The hum comes out first, so the noise
 * learned for the hiss doesn't hold it. The hiss is learned from `quiet`, the take's quiet moments
 * (`quietMoments`), and left as it is when there are none. Yields how far along it is. With `learned`
 * (`learnNoise` on the whole take) the noise isn't learned from `channels`, which are then a stretch
 * of the take.
 */
export function* cleanSamples(
  channels: readonly Float32Array[],
  rate: number,
  s: CleanSettings,
  quiet: readonly QuietMoment[],
  learned?: Float64Array | null,
): Generator<number, Float32Array[]> {
  const out = yield* humRemoved(channels, rate, s.hum);
  const strength = hissStep(cleanedAs(s, quiet).hiss);
  if (strength === 0) return out.map((c) => (channels.includes(c) ? c.slice() : c));
  const mix = yield* mixOf(out);
  const noise = learned !== undefined ? learned : yield* part(noiseProfileSteps(mix, rate, quiet), 0.3, 0.33);
  if (!noise) return out.map((c) => (channels.includes(c) ? c.slice() : c));
  return yield* part(gateHiss(out, mix, noise, strength), 0.33, 1);
}

// ==== A cleaned track ====

/** Raised when what `cleanSamples` makes changes, so every cleaned file is made again. */
const CLEAN_VERSION = 2;

/** What a cleaned copy is made from, as a file name: the same recording cleaned the same way makes the same key. `parts` are the parts of a long take it holds. */
export function cleanKey(take: Pick<Take, 'file'>, s: CleanSettings, parts: readonly TakePart[] | null = null): string {
  const text = `v${CLEAN_VERSION};${take.file};${hissStep(s.hiss)};${s.hum ?? 0}${partsKeyPart(parts)}`;
  return hash(text, 0x811c9dc5) + hash(text, 0x01000193);
}

/** Where a cleaned copy made from `key` goes in the song's folder. */
export function cleanedFile(key: string, ext: string, parts: readonly TakePart[] | null = null): string {
  return madeCopyFile('cleaned', key, ext, parts);
}

/** Why a take can't be cleaned, or null when it can: whole, or on `track` only where its clips play it. */
export function cleanRefusal(take: Pick<Take, 'id' | 'name' | 'duration'>, track?: Pick<Track, 'name' | 'clips'>): string | null {
  if (track) return clipTooLong(take, track.clips) ? clipTooLongText(track.name, take.name, 'the most Clean up can clean') : null;
  return take.duration > MAX_CLEAN_SECONDS ? `${take.name} is longer than ${MAX_CLEAN_SECONDS / 60} minutes, the longest take Clean up can clean.` : null;
}

/** Whether a track's recordings are played cleaned: Clean up is on and set to take something out. */
export function cleanActive(track: Pick<Track, 'clean' | 'drums' | 'reference'>): boolean {
  return !!track.clean?.on && cleansAnything(track.clean) && canClean(track);
}

/**
 * The cleaned copies a track with Clean up on should play: one for each take its clips play, with the
 * key it'd be made from and, for a take too long to clean whole, the parts of it to clean (src/core/takeParts.ts).
 */
export function cleanWork(song: Pick<Song, 'takes'>, track: Track): { take: Take; key: string; parts: TakePart[] | null }[] {
  if (!cleanActive(track)) return [];
  const ids = [...new Set(track.clips.map((c) => c.takeId))];
  return ids.flatMap((id) => {
    const take = song.takes.find((t) => t.id === id);
    if (!take || !isPlayed(take)) return [];
    const parts = playedParts(take, track.clips);
    return [{ take, key: cleanKey(take, track.clean!, parts), parts }];
  });
}

/**
 * The file a track's later steps (pitch correction) start from for a take, and the parts of the take
 * it holds when it isn't the whole of it: the take's own when Clean up is off, its cleaned copy as the
 * track's set now when it's on, or null while that's still being made (a clip too long to clean never
 * will be, so it goes on as recorded).
 */
export function cleanedSource(
  track: Pick<Track, 'name' | 'clips' | 'clean' | 'cleaned' | 'drums' | 'reference'>,
  take: Pick<Take, 'id' | 'file' | 'name' | 'duration'>,
): Pick<MadeCopy, 'file' | 'parts'> | null {
  if (!cleanActive(track) || cleanRefusal(take, track)) return { file: take.file };
  const made = track.cleaned?.[take.id];
  return made && made.key === cleanKey(take, track.clean!, playedParts(take, track.clips)) ? made : null;
}

/**
 * The song with `made` as the cleaned copy of `takeId` on the track, and copies of takes its clips no
 * longer play let go. Unchanged when the track's gone or no longer cleaned.
 */
export function placeCleaned(song: Song, trackId: string, takeId: string, made: MadeCopy, now: Date): Song {
  const track = song.tracks.find((t) => t.id === trackId);
  if (!track || !cleanActive(track)) return song;
  const playing = new Set(track.clips.map((c) => c.takeId));
  const cleaned: NonNullable<Track['cleaned']> = {};
  for (const [id, was] of Object.entries(track.cleaned ?? {})) if (playing.has(id)) cleaned[id] = was;
  if (playing.has(takeId)) cleaned[takeId] = made;
  return { ...song, tracks: song.tracks.map((t) => (t.id === trackId ? { ...t, cleaned } : t)), updatedAt: now.toISOString() };
}

/**
 * Why a mix or a merge of `trackIds` (every track when absent) should wait, or null when it needn't: a
 * track with Clean up on whose takes aren't all cleaned as it's set yet would go out as recorded.
 */
export function stillCleaning(song: Pick<Song, 'takes' | 'tracks'>, trackIds?: readonly string[]): string | null {
  for (const t of song.tracks) {
    if (trackIds && !trackIds.includes(t.id)) continue;
    if (cleanWork(song, t).some(({ take, key }) => t.cleaned?.[take.id]?.key !== key && !cleanRefusal(take, t))) return `${t.name} is still being cleaned. Try again when it's done.`;
  }
  return null;
}

// ==== A cleaned version of a take ====

/** Where a cleaned version of a take starts: as a track it plays on is cleaned, or Medium with the hum found. */
export function cleanedVersionStart(song: Pick<Song, 'tracks'>, take: Pick<Take, 'id'>, found: HumAt | null): CleanSettings {
  const cleaned = song.tracks.find((t) => t.clean && cleansAnything(t.clean) && t.clips.some((c) => c.takeId === take.id));
  if (!cleaned?.clean) return cleanStart(found);
  return { hiss: cleaned.clean.hiss, hum: cleaned.clean.hum };
}

export function cleanedTakeName(source: Pick<Take, 'name'>): string {
  return `${source.name} (cleaned)`;
}

export function cleanedTakeNote(source: Pick<Take, 'name'>, s: CleanSettings): string {
  const what = s.hiss > 0 && s.hum ? `its hiss and ${s.hum} Hz hum` : s.hum ? `its ${s.hum} Hz hum` : 'its hiss';
  return `Made from ${source.name}, with ${what} taken out.`;
}

// ==== Reading a song file ====

const obj = (v: unknown): Record<string, unknown> => (v && typeof v === 'object' ? (v as Record<string, unknown>) : {});

/** A track's clean up as read from a song file: null when there's none, anything missing or out of range its start. */
export function parseClean(raw: unknown): TrackClean | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = obj(raw);
  return {
    on: r.on === true,
    hiss: typeof r.hiss === 'number' && Number.isFinite(r.hiss) ? hissStep(r.hiss) : cleanStart(null).hiss,
    hum: r.hum === 50 || r.hum === 60 ? r.hum : null,
  };
}

/** A track's cleaned copies as read from a song file: only well-formed ones in the cleaned folders; null when none. */
export function parseCleaned(raw: unknown): Track['cleaned'] | null {
  return parseMadeCopies(raw, 'cleaned');
}
