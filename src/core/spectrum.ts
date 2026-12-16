import { heardBands, roundPitch } from './eq';
import type { Eq } from './types';

/**
 * The spectrum behind the EQ's curve: how loud each pitch is, on a log scale of `SPECTRUM_POINTS`
 * points from 20 Hz to 20 kHz, a twelfth of an octave apart. While the song plays it's what the engine
 * hears from the track (or the whole mix) after its effects, a block at a time (`blockSpectrum`,
 * smoothed by `blendSpectra`). When it's stopped it's the track's recordings, read in pieces spread
 * through the song (`spectrumReads`) and averaged (`addToSpectrum`, `spectrumDb`). From that average
 * `ringingPitch` finds a pitch that rings out above those around it, for the EQ to offer to cut.
 */

export const SPECTRUM_LOWEST = 20;
export const SPECTRUM_POINTS = 121;
/** Points a twelfth of an octave apart: 20 Hz to 20.5 kHz. */
export const SPECTRUM_FREQS: readonly number[] = Array.from({ length: SPECTRUM_POINTS }, (_, i) => SPECTRUM_LOWEST * Math.pow(2, i / 12));

/** dB at each of `SPECTRUM_FREQS`; null above what the samples' rate can hold. */
export type Spectrum = (number | null)[];

/** Samples per block: at 48 kHz, 85 ms, and 12 Hz between the pitches it tells apart. */
export const FFT_SIZE = 4096;
/** The quietest a block can be and still count toward an average, so the gaps between phrases don't. */
const QUIET_DB = -60;
/** Where a spectrum's dB starts: nothing is drawn quieter than this. */
export const SPECTRUM_FLOOR = -100;

/** In place: `re` and `im` become their transform. Their length is a power of two. Also how a beatbox hit is told apart (src/core/beatbox.ts). */
export function fft(re: Float64Array, im: Float64Array): void {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) {
      [re[i], re[j]] = [re[j], re[i]];
      [im[i], im[j]] = [im[j], im[i]];
    }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const ang = (-2 * Math.PI) / len;
    const wr = Math.cos(ang), wi = Math.sin(ang);
    for (let i = 0; i < n; i += len) {
      let cr = 1, ci = 0;
      for (let k = 0; k < len / 2; k++) {
        const a = i + k, b = a + len / 2;
        const tr = re[b] * cr - im[b] * ci;
        const ti = re[b] * ci + im[b] * cr;
        re[b] = re[a] - tr;
        im[b] = im[a] - ti;
        re[a] += tr;
        im[a] += ti;
        const nr = cr * wr - ci * wi;
        ci = cr * wi + ci * wr;
        cr = nr;
      }
    }
  }
}

const hann = Array.from({ length: FFT_SIZE }, (_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (FFT_SIZE - 1)));
/** The window's own loss, so a full-scale sine reads about 0 dB. */
const WINDOW_GAIN = FFT_SIZE / 4;

/** The power at each of `SPECTRUM_FREQS` in one block of `FFT_SIZE` samples (from `start`), or null when it's quieter than `QUIET_DB`. */
function blockPower(samples: ArrayLike<number>, start: number, rate: number): number[] | null {
  let sum = 0;
  for (let i = 0; i < FFT_SIZE; i++) sum += samples[start + i] * samples[start + i];
  if (10 * Math.log10(sum / FFT_SIZE + 1e-20) < QUIET_DB) return null;
  const re = new Float64Array(FFT_SIZE);
  const im = new Float64Array(FFT_SIZE);
  for (let i = 0; i < FFT_SIZE; i++) re[i] = samples[start + i] * hann[i];
  fft(re, im);
  const binHz = rate / FFT_SIZE;
  const top = FFT_SIZE / 2;
  return SPECTRUM_FREQS.map((f) => {
    if (f >= rate / 2) return 0;
    // A twelfth of an octave around the point, or the nearest bin where that's narrower than one.
    const lo = Math.max(1, Math.round((f * Math.pow(2, -1 / 24)) / binHz));
    const hi = Math.min(top - 1, Math.max(lo, Math.round((f * Math.pow(2, 1 / 24)) / binHz)));
    let p = 0;
    for (let k = lo; k <= hi; k++) p += (re[k] * re[k] + im[k] * im[k]) / (WINDOW_GAIN * WINDOW_GAIN);
    return p / (hi - lo + 1);
  });
}

function toDb(power: readonly number[], rate: number): Spectrum {
  return SPECTRUM_FREQS.map((f, i) => (f >= rate / 2 ? null : Math.max(SPECTRUM_FLOOR, 10 * Math.log10(power[i] + 1e-20))));
}

/** One block's spectrum (the latest `FFT_SIZE` samples), or null when there aren't enough or it's near silent. */
export function blockSpectrum(samples: ArrayLike<number>, rate: number): Spectrum | null {
  if (samples.length < FFT_SIZE) return null;
  const p = blockPower(samples, samples.length - FFT_SIZE, rate);
  return p ? toDb(p, rate) : null;
}

/** What's shown while playing: most of the last picture and some of the new, so it moves smoothly. */
export function blendSpectra(last: Spectrum | null, next: Spectrum, keep = 0.6): Spectrum {
  if (!last) return next;
  return next.map((v, i) => {
    const l = last[i];
    return v === null || l === null ? v : l * keep + v * (1 - keep);
  });
}

/**
 * Power summed over many blocks, for an average, and at each pitch the number of those blocks it stood
 * out in on its own (`standsOutBy`, without being part of a note: `partOfANote`), which is what tells a
 * pitch that rings from a note that's sung or held a lot.
 */
export interface SpectrumSum {
  power: number[];
  stood: number[];
  blocks: number;
  rate: number;
}

export function emptySpectrumSum(rate: number): SpectrumSum {
  return { power: SPECTRUM_FREQS.map(() => 0), stood: SPECTRUM_FREQS.map(() => 0), blocks: 0, rate };
}

/** Adds every whole block of `samples` (half overlapping) that isn't near silent. */
export function addToSpectrum(sum: SpectrumSum, samples: ArrayLike<number>): SpectrumSum {
  const power = [...sum.power];
  const stood = [...sum.stood];
  let blocks = sum.blocks;
  for (let start = 0; start + FFT_SIZE <= samples.length; start += FFT_SIZE / 2) {
    const p = blockPower(samples, start, sum.rate);
    if (!p) continue;
    const db = toDb(p, sum.rate);
    for (let i = 0; i < p.length; i++) {
      power[i] += p[i];
      if ((standsOutBy(db, i) ?? 0) >= RINGS_BY && !partOfANote(db, i)) stood[i]++;
    }
    blocks++;
  }
  return { power, stood, blocks, rate: sum.rate };
}

/** Two sums as one: everything heard in either. */
export function mergedSpectrum(a: SpectrumSum, b: SpectrumSum): SpectrumSum {
  return { power: a.power.map((p, i) => p + b.power[i]), stood: a.stood.map((n, i) => n + b.stood[i]), blocks: a.blocks + b.blocks, rate: a.rate };
}

/**
 * The sum with what came before counting for less: each block already in it weighs `keep` of what it
 * did. Called before each `addToSpectrum`, the average follows the latest few seconds of a live
 * sound instead of everything since it started.
 */
export function fadedSpectrum(sum: SpectrumSum, keep: number): SpectrumSum {
  return { power: sum.power.map((p) => p * keep), stood: sum.stood.map((n) => n * keep), blocks: sum.blocks * keep, rate: sum.rate };
}

/** The average, or null with nothing loud enough heard. */
export function spectrumDb(sum: SpectrumSum): Spectrum | null {
  if (sum.blocks === 0) return null;
  return toDb(sum.power.map((p) => p / sum.blocks), sum.rate);
}

/** The rate recordings are read at for their spectrum, and how much is read from each place. */
export const READ_RATE = 44100;
export const READ_PIECE = 0.5;
/** How many places are read: enough to hear the whole song, few enough to be quick. */
export const READ_PIECES = 40;

/** Where to read a track's recordings: `count` pieces of `piece` seconds, spread evenly through its clips. */
export function spectrumReads(
  clips: readonly { takeId: string; offset: number; length: number }[],
  count = READ_PIECES,
  piece = READ_PIECE,
): { takeId: string; from: number; length: number }[] {
  const total = clips.reduce((s, c) => s + Math.max(0, c.length), 0);
  if (total <= 0) return [];
  const n = Math.max(1, Math.min(count, Math.floor(total / piece)));
  const step = total / n;
  const reads: { takeId: string; from: number; length: number }[] = [];
  for (let k = 0; k < n; k++) {
    let at = k * step + (step - Math.min(piece, step)) / 2;
    for (const c of clips) {
      if (at < c.length) {
        reads.push({ takeId: c.takeId, from: c.offset + at, length: Math.min(piece, c.length - at) });
        break;
      }
      at -= Math.max(0, c.length);
    }
  }
  return reads;
}

/** A pitch that rings out above the rest: where, and by how many dB over the pitches around it. */
export interface Ringing {
  at: number;
  by: number;
}

/** How far above the pitches around it a peak has to stand to be pointed out. */
const RINGS_BY = 6;
/** Where a ringing note is looked for: below this is the low cut's and bass's, above it the de-esser's. */
const RINGING_LOWEST = 100;
const RINGING_HIGHEST = 8000;

/**
 * The share of the moments a track plays that a pitch has to stand out in to be ringing. A note that's
 * sung or played a lot (the song's key note) stands out over the whole song too, but only while it
 * sounds, and cutting it would thin the part. A pitch that rings (a room, a guitar's body, a hum) is
 * there whatever is played.
 */
const RINGS_IN_SHARE = 0.5;

/** How far an overtone has to stand out to count as one: more than a ring does, so noise that bumps up there doesn't. */
const OVERTONE_BY = 12;
/** Steps of `SPECTRUM_FREQS` from a pitch to twice and three times it. */
const OVERTONES = [12, 19];
/** The highest multiple of a note still looked for, and how far one may stand above the note itself (a vowel lifts some). Louder than that is a ring. */
const HIGHEST_OVERTONE = 16;
const OVERTONE_LOUDER_BY = 6;

/**
 * Whether the peak at `i` is a note or one of its overtones in this block: another peak stands out at
 * twice or three times its pitch, or at a half or a third of it. A voice or a string brings those with
 * it, however long it holds the note; a room or a body ringing is one pitch by itself.
 */
function partOfANote(spectrum: Spectrum, i: number): boolean {
  const peakNear = (at: number) => [at - 1, at, at + 1].find((j) => j >= 0 && j < spectrum.length && peakOver(spectrum, j) >= OVERTONE_BY);
  if (OVERTONES.some((steps) => peakNear(i + steps) !== undefined || peakNear(i - steps) !== undefined)) return true;
  // A higher overtone, which may have nothing at twice its pitch: a note below, with its own octave above it, that this is a multiple of.
  for (let k = 4; k <= HIGHEST_OVERTONE; k++) {
    const root = peakNear(i - Math.round(12 * Math.log2(k)));
    if (root !== undefined && peakNear(root + 12) !== undefined && spectrum[i]! <= spectrum[root]! + OVERTONE_LOUDER_BY) return true;
  }
  return false;
}

/** How far a peak at `j` stands above the pitches around it, wherever in the range it is; 0 when it isn't one. */
function peakOver(spectrum: Spectrum, j: number): number {
  const v = spectrum[j];
  if (v === null) return 0;
  if ((spectrum[j - 1] ?? -Infinity)! > v || (spectrum[j + 1] ?? -Infinity)! > v) return 0;
  const around: number[] = [];
  for (let k = j - 12; k <= j + 12; k++) {
    const w = spectrum[k];
    if (Math.abs(k - j) > 2 && w !== null && w !== undefined) around.push(w);
  }
  if (around.length < 12) return 0;
  around.sort((a, b) => a - b);
  return v - around[Math.floor(around.length / 2)];
}

/**
 * How far the pitch at `i` stands above the ones around it (the middle of those within an octave either
 * side, not counting the sixth of an octave next to it); null where it isn't a peak, is outside where
 * ringing is looked for, or has too little around it to compare with.
 */
function standsOutBy(spectrum: Spectrum, i: number): number | null {
  const f = SPECTRUM_FREQS[i];
  const v = spectrum[i];
  if (v === null || f < RINGING_LOWEST || f > RINGING_HIGHEST) return null;
  if ((spectrum[i - 1] ?? -Infinity)! > v || (spectrum[i + 1] ?? -Infinity)! > v) return null;
  const around: number[] = [];
  for (let j = i - 12; j <= i + 12; j++) {
    if (Math.abs(j - i) <= 2) continue;
    const w = spectrum[j];
    if (w !== null && w !== undefined) around.push(w);
  }
  if (around.length < 12) return null;
  around.sort((a, b) => a - b);
  return v - around[Math.floor(around.length / 2)];
}

/**
 * The pitch that rings in what was heard: the one standing furthest above the ones around it over the
 * whole of it, if that's `RINGS_BY` dB or more and it also stood out, there or a twelfth of an octave
 * to either side, in `RINGS_IN_SHARE` of the moments heard. Null when no pitch does both.
 */
export function ringingPitch(sum: SpectrumSum): Ringing | null {
  const spectrum = spectrumDb(sum);
  if (!spectrum) return null;
  let best: Ringing | null = null;
  for (let i = 0; i < spectrum.length; i++) {
    const by = standsOutBy(spectrum, i);
    if (by === null || by < RINGS_BY || (best && by <= best.by)) continue;
    const stood = (sum.stood[i - 1] ?? 0) + sum.stood[i] + (sum.stood[i + 1] ?? 0);
    if (stood < sum.blocks * RINGS_IN_SHARE) continue;
    best = { at: Math.round(SPECTRUM_FREQS[i]), by: Math.round(by * 10) / 10 };
  }
  return best;
}

/** The deepest cut offered for a ringing pitch, and the shallowest. A pitch standing out by more than the deepest keeps some of it. */
export const CUT_DEEPEST = 9;
const CUT_SHALLOWEST = 3;

/** The cut the EQ offers for a ringing pitch: a narrow bell down by what it stands out, within 3 to 9 dB. */
export function cutFor(ring: Ringing): { kind: 'bell'; on: true; at: number; db: number; width: number } {
  return { kind: 'bell', on: true, at: roundPitch(ring.at), db: -Math.min(CUT_DEEPEST, Math.max(CUT_SHALLOWEST, Math.round(ring.by))), width: 0.25 };
}

/** Whether the cut offered for this ring takes off less than the pitch stands out. */
export function cutFallsShort(ring: Ringing): boolean {
  return Math.round(ring.by) > CUT_DEEPEST;
}

/**
 * How many narrow cuts a track's EQ can hold before no more are offered for ringing. Each cut takes a
 * thin slice out of the sound, and a part with several of them reads as hollow, so past this the ring is
 * left to the person to deal with (a wider cut, or recording it again) instead of one more notch.
 */
export const RINGING_MOST_CUTS = 3;

/** The cuts in the EQ that are as narrow as the ones offered for ringing, while it is on. */
export function narrowCuts(eq: Eq): number {
  return eq.on ? heardBands(eq).filter((b) => b.kind === 'bell' && b.db < 0 && b.width <= 0.25).length : 0;
}

/** Whether to offer a cut for a ring: the EQ doesn't cut there already and holds fewer than `RINGING_MOST_CUTS` narrow cuts. */
export function cutOffered(eq: Eq, ring: Ringing): boolean {
  return !alreadyCut(eq, ring) && narrowCuts(eq) < RINGING_MOST_CUTS;
}

/**
 * Whether the EQ already cuts near the ringing pitch (a bell turned down within a third of an octave),
 * so it needn't be offered again. A ring is measured after the EQ, so the shoulders of a ring that was
 * cut read as new peaks a few steps from the cut, and offering each one is a cut after cut with no end.
 */
export function alreadyCut(eq: Eq, ring: Ringing): boolean {
  return eq.on && heardBands(eq).some((b) => b.kind === 'bell' && b.db < 0 && Math.abs(Math.log2(b.at / ring.at)) <= 1 / 3);
}
