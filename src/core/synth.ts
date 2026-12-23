import type { StruckVoice } from './struck';
import type { SweepVoice } from './sweep';
import { formatTime } from './timeline';
import type { Take } from './types';

/**
 * Turning a recording into a synth, as a new take (src/state/synth.ts reads and writes the audio).
 * Two ways, both pure, worked out here so they're tested:
 *
 * - **A synth version** (`hearTake`, then `playNotes`): the notes heard in the take, frame by frame,
 *   played on a synth with the same timing. Each frame's spectrum is searched for the notes whose
 *   harmonics best explain its peaks, strongest first; a note has to be heard in two frames running to
 *   start and missing from three to stop, so a pick's click or one stray peak doesn't make a note.
 * - **A pad** (`freezePad`): the sound at one moment held for as long as asked. The spectrum of that
 *   moment is played over and over with new random phases each time and overlapped, the way spectral
 *   freeze effects work, so a strummed chord becomes an even, endless wash of that chord.
 *
 * Both are generators that yield how far along they are (0 to 1) every so often, so the caller can
 * let the screen draw between pieces of a long take instead of freezing it.
 */

/** The voices that hold one wave for as long as a note lasts (`voiceWave`); the others are struck and fade (src/core/struck.ts) or are sweeps of noise (src/core/sweep.ts). */
export type HeldVoice = 'bright' | 'hollow' | 'soft' | 'warm' | 'organ';
/** The voices that play a tune: all but the noise sweeps. What a synth version or notes from a take can be played on. */
export type PitchedVoice = HeldVoice | StruckVoice;
export type SynthVoice = PitchedVoice | SweepVoice;

export const PITCHED_VOICES: readonly PitchedVoice[] = ['bright', 'hollow', 'soft', 'warm', 'organ', 'electricPiano', 'piano'];
export const SYNTH_VOICES: readonly SynthVoice[] = [...PITCHED_VOICES, 'noiseUp', 'noiseDown'];

export const SYNTH_VOICE_LABEL: Record<SynthVoice, string> = { bright: 'Bright', hollow: 'Hollow', soft: 'Soft', warm: 'Warm', organ: 'Organ', electricPiano: 'Electric piano', piano: 'Piano', noiseUp: 'Noise sweep up', noiseDown: 'Noise sweep down' };

/**
 * What a synth version listens for: `chords` hears every note sounding at once (a guitar, a piano),
 * `melody` hears one note at a time and holds a slide or vibrato on a single note (a voice, a whistle,
 * a lead line), because a voice's overtones and slides otherwise come out as extra notes.
 */
export type SynthMode = 'chords' | 'melody';
export const SYNTH_MODES: readonly SynthMode[] = ['melody', 'chords'];
export const SYNTH_MODE_LABEL: Record<SynthMode, string> = { melody: 'One note at a time', chords: 'Chords' };

/** The rate a take is listened to at: plenty for finding notes, and a quarter of the work of 44.1 kHz. */
export const ANALYSIS_RATE = 22050;
/** The rate a synth version and a pad are written at. */
export const OUTPUT_RATE = 44100;
/** The longest take a synth version is made of: the whole take is held in memory while it's worked on. */
export const MAX_SYNTH_SECONDS = 300;
/** How much of the take a pad is made from, from the moment chosen. */
export const PAD_SOURCE_SECONDS = 0.6;
/** The longest pad. */
export const MAX_PAD_SECONDS = 60;

/**
 * The lowest and highest notes listened for (MIDI numbers): E1, a bass's low E, to C7. A note below
 * the lowest is heard as its second and third harmonics, the octave above with a fifth over it. No
 * lower than E1: its harmonics are 41 Hz apart, under four of a frame's bins, and any closer they run
 * together.
 */
export const LOWEST_NOTE = 28;
export const HIGHEST_NOTE = 96;
const NOTE_COUNT = HIGHEST_NOTE - LOWEST_NOTE + 1;

/** Samples per analysis frame (93 ms at 22.05 kHz, so bins are 11 Hz apart) and between frames (23 ms). */
export const FRAME = 2048;
export const HOP = 512;

const HARMONICS = 8;
/** Most notes heard at once: a six-string chord. */
const MAX_NOTES = 6;
/** How far a peak can be from a harmonic and still count as it, in semitones. */
const TOLERANCE = 0.4;
/** A further note must be at least this strong next to the strongest in its frame. */
const NEXT_NOTE = 0.25;
/** A harmonic explained by a chosen note keeps this much of its strength for the notes after it. */
const EXPLAINED = 0.25;
/** A frame quieter than this, next to the loudest frame, is treated as silence. */
const QUIET_FRAME = 0.02;
/** A note weaker than this, next to the strongest note anywhere in the take, is left out. */
const FAINT_NOTE = 0.04;
/** In melody mode, a pitch held for fewer frames than this (92 ms) is a slide passing through or a wobble, not a note. */
const MIN_NOTE_FRAMES = 4;

export function noteFrequency(midi: number): number {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

// ==== The FFT ====

const twiddles = new Map<number, { cos: Float64Array; sin: Float64Array }>();
const hanns = new Map<number, Float64Array>();

function twiddle(n: number) {
  let t = twiddles.get(n);
  if (!t) {
    const cos = new Float64Array(n / 2);
    const sin = new Float64Array(n / 2);
    for (let k = 0; k < n / 2; k++) {
      cos[k] = Math.cos((2 * Math.PI * k) / n);
      sin[k] = -Math.sin((2 * Math.PI * k) / n);
    }
    t = { cos, sin };
    twiddles.set(n, t);
  }
  return t;
}

/** A Hann window of `n` samples. */
export function hann(n: number): Float64Array {
  let w = hanns.get(n);
  if (!w) {
    w = new Float64Array(n);
    for (let i = 0; i < n; i++) w[i] = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / n);
    hanns.set(n, w);
  }
  return w;
}

/** In-place radix-2 FFT of `re` + i`im` (length a power of two). The inverse divides by the length. */
export function fft(re: Float64Array, im: Float64Array, inverse = false): void {
  const n = re.length;
  if (n !== im.length || (n & (n - 1)) !== 0) throw new Error('The FFT needs two arrays of the same power-of-two length.');
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) {
      const tr = re[i];
      re[i] = re[j];
      re[j] = tr;
      const ti = im[i];
      im[i] = im[j];
      im[j] = ti;
    }
  }
  const { cos, sin } = twiddle(n);
  const sign = inverse ? -1 : 1;
  for (let len = 2; len <= n; len <<= 1) {
    const half = len >> 1;
    const step = n / len;
    for (let i = 0; i < n; i += len) {
      for (let k = 0; k < half; k++) {
        const wr = cos[k * step];
        const wi = sign * sin[k * step];
        const a = i + k;
        const b = a + half;
        const tr = re[b] * wr - im[b] * wi;
        const ti = re[b] * wi + im[b] * wr;
        re[b] = re[a] - tr;
        im[b] = im[a] - ti;
        re[a] += tr;
        im[a] += ti;
      }
    }
  }
  if (inverse) {
    for (let i = 0; i < n; i++) {
      re[i] /= n;
      im[i] /= n;
    }
  }
}

/** The magnitudes of `samples` from `start`, Hann-windowed, `n` long (zero past the end): n/2 + 1 bins. */
function magnitudes(samples: Float32Array, start: number, n: number, re: Float64Array, im: Float64Array): Float64Array {
  const w = hann(n);
  for (let i = 0; i < n; i++) {
    const s = start + i;
    re[i] = s < samples.length ? samples[s] * w[i] : 0;
    im[i] = 0;
  }
  fft(re, im);
  const out = new Float64Array(n / 2 + 1);
  for (let b = 0; b <= n / 2; b++) out[b] = Math.hypot(re[b], im[b]);
  return out;
}

// ==== Hearing the notes ====

export interface Peak {
  freq: number;
  mag: number;
}

/**
 * The strongest peaks in one frame's magnitudes (`mags[b]` is bin `b` of an FFT at `rate`), at most
 * 60, each placed between bins by fitting a parabola to it and its neighbors. Ones below `floor` are
 * left out.
 */
export function spectrumPeaks(mags: Float64Array, rate: number, floor: number): Peak[] {
  const binHz = rate / ((mags.length - 1) * 2);
  const peaks: Peak[] = [];
  for (let b = 2; b < mags.length - 1; b++) {
    const m = mags[b];
    if (m <= floor || m < mags[b - 1] || m <= mags[b + 1]) continue;
    const a = Math.log(mags[b - 1] + 1e-12);
    const c = Math.log(mags[b + 1] + 1e-12);
    const mid = Math.log(m);
    const denom = a - 2 * mid + c;
    const p = denom === 0 ? 0 : (0.5 * (a - c)) / denom;
    peaks.push({ freq: (b + p) * binHz, mag: Math.exp(mid - 0.25 * (a - c) * p) });
  }
  peaks.sort((x, y) => y.mag - x.mag);
  return peaks.slice(0, 60);
}

/**
 * The notes (MIDI numbers) whose harmonics best explain these peaks, strongest first, each with how
 * strong it is. A note is a candidate only when at least two of its first three harmonics are there,
 * including its first or second; that keeps the octave below a real note (which would have only every
 * other harmonic) from being heard. Once a note is chosen, the peaks it explains are mostly spent, so
 * its own harmonics don't come back as notes of their own.
 */
export function hearNotes(peaks: Peak[]): { midi: number; strength: number }[] {
  // Which peak is each candidate's harmonic: the loudest one within the tolerance.
  const match = new Int16Array(NOTE_COUNT * HARMONICS).fill(-1);
  for (let i = 0; i < peaks.length; i++) {
    const pitch = 69 + 12 * Math.log2(peaks[i].freq / 440);
    for (let h = 1; h <= HARMONICS; h++) {
      const root = pitch - 12 * Math.log2(h);
      const m = Math.round(root);
      if (Math.abs(root - m) > TOLERANCE || m < LOWEST_NOTE || m > HIGHEST_NOTE) continue;
      const slot = (m - LOWEST_NOTE) * HARMONICS + (h - 1);
      const was = match[slot];
      if (was < 0 || peaks[was].mag < peaks[i].mag) match[slot] = i;
    }
  }
  const mags = peaks.map((p) => p.mag);
  const heard: { midi: number; strength: number }[] = [];
  const taken = new Set<number>();
  for (let n = 0; n < MAX_NOTES; n++) {
    let best = -1;
    let bestScore = 0;
    for (let k = 0; k < NOTE_COUNT; k++) {
      if (taken.has(k)) continue;
      let score = 0;
      let early = 0;
      for (let h = 1; h <= HARMONICS; h++) {
        const i = match[k * HARMONICS + h - 1];
        if (i < 0) continue;
        score += mags[i] / Math.sqrt(h);
        if (h <= 3) early++;
      }
      const low = match[k * HARMONICS] >= 0 || match[k * HARMONICS + 1] >= 0;
      if (early < 2 || !low) continue;
      if (score > bestScore) {
        bestScore = score;
        best = k;
      }
    }
    if (best < 0 || bestScore <= 0) break;
    if (heard.length > 0 && bestScore < heard[0].strength * NEXT_NOTE) break;
    heard.push({ midi: LOWEST_NOTE + best, strength: bestScore });
    taken.add(best);
    for (let h = 1; h <= HARMONICS; h++) {
      const i = match[best * HARMONICS + h - 1];
      if (i >= 0) mags[i] *= EXPLAINED;
    }
  }
  return heard;
}

/**
 * The notes heard in a take (mono, at `rate`, normally `ANALYSIS_RATE`), one row per frame (`HOP`
 * samples apart, each centered half a `FRAME` in): how loud each note from `LOWEST_NOTE` up is, from 0
 * to 1 (the strongest note anywhere). A note starts once it's heard in two frames running, and
 * fades out over three frames missing before it stops. In `melody` mode only the strongest note of
 * each frame is kept, and brief pitches are folded into the notes around them (`melodyFrames`).
 */
export function* hearTake(samples: Float32Array, rate: number, mode: SynthMode): Generator<number, Float32Array[]> {
  const count = samples.length <= FRAME ? 1 : Math.floor((samples.length - FRAME) / HOP) + 1;
  const re = new Float64Array(FRAME);
  const im = new Float64Array(FRAME);
  const raw: Float32Array[] = [];
  const loudness = new Float64Array(count);
  for (let j = 0; j < count; j++) {
    let sum = 0;
    for (let i = 0; i < FRAME; i++) {
      const s = samples[j * HOP + i] ?? 0;
      sum += s * s;
    }
    loudness[j] = Math.sqrt(sum / FRAME);
    const mags = magnitudes(samples, j * HOP, FRAME, re, im);
    let top = 0;
    for (let b = 0; b < mags.length; b++) top = Math.max(top, mags[b]);
    const row = new Float32Array(NOTE_COUNT);
    if (top > 0) for (const note of hearNotes(spectrumPeaks(mags, rate, top * 0.01))) row[note.midi - LOWEST_NOTE] = note.strength;
    raw.push(row);
    if (j % 64 === 63) yield (j / count) * 0.9;
  }

  // Silence between notes is left silent, and every note is measured against the strongest.
  let loudest = 0;
  for (const l of loudness) loudest = Math.max(loudest, l);
  let strongest = 0;
  for (let j = 0; j < count; j++) {
    if (loudness[j] < loudest * QUIET_FRAME) raw[j].fill(0);
    for (const v of raw[j]) strongest = Math.max(strongest, v);
  }
  if (strongest > 0) {
    for (const row of raw) {
      for (let k = 0; k < NOTE_COUNT; k++) row[k] = row[k] / strongest < FAINT_NOTE ? 0 : row[k] / strongest;
    }
  }

  const out = trackNotes(mode === 'melody' ? melodyFrames(raw) : raw);
  yield 1;
  return out;
}

/**
 * `raw` (each note's level in each frame, as `hearTake` has it before tracking) reduced to one note at
 * a time. Each frame keeps only its strongest note. A pitch held for fewer than `MIN_NOTE_FRAMES`
 * frames is then folded into the longer of the held pitches touching it, so a slide from one note to
 * another becomes the two notes with no steps between, and a wobble stays on one note. A short pitch
 * with silence on both sides is dropped. Each kept frame keeps the level it was heard at.
 */
export function melodyFrames(raw: Float32Array[]): Float32Array[] {
  // Runs of one pitch (-1 is silence): [pitch, first frame, frames].
  const runs: { k: number; from: number; length: number }[] = [];
  const level = new Float32Array(raw.length);
  raw.forEach((row, j) => {
    let best = -1;
    for (let k = 0; k < NOTE_COUNT; k++) if (row[k] > 0 && (best < 0 || row[k] > row[best])) best = k;
    if (best >= 0) level[j] = row[best];
    const last = runs[runs.length - 1];
    if (last && last.k === best) last.length++;
    else runs.push({ k: best, from: j, length: 1 });
  });
  for (;;) {
    let short = -1;
    for (let i = 0; i < runs.length; i++) {
      if (runs[i].k >= 0 && runs[i].length < MIN_NOTE_FRAMES && (short < 0 || runs[i].length < runs[short].length)) short = i;
    }
    if (short < 0) break;
    const before = short > 0 && runs[short - 1].k >= 0 ? runs[short - 1] : null;
    const after = short + 1 < runs.length && runs[short + 1].k >= 0 ? runs[short + 1] : null;
    const into = before && after ? (after.length >= before.length ? after : before) : (before ?? after);
    runs[short].k = into ? into.k : -1;
    // Neighbors with the same pitch now join into one run.
    for (let i = Math.max(1, short - 1); i < runs.length && i <= short + 1; i++) {
      if (runs[i].k === runs[i - 1].k) {
        runs[i - 1].length += runs[i].length;
        runs.splice(i, 1);
        i--;
      }
    }
  }
  const out = raw.map(() => new Float32Array(NOTE_COUNT));
  for (const run of runs) {
    if (run.k < 0) continue;
    for (let j = run.from; j < run.from + run.length; j++) out[j][run.k] = level[j];
  }
  return out;
}

/**
 * Each note's level frame by frame (`raw`, as heard in each frame alone) with the strays taken out: a
 * note starts once it's heard in two frames running (taking in the first of them), and fades over up
 * to three frames missing before it stops, so a gap of a frame or two doesn't cut it.
 */
export function trackNotes(raw: Float32Array[]): Float32Array[] {
  const count = raw.length;
  const out = raw.map(() => new Float32Array(NOTE_COUNT));
  for (let k = 0; k < NOTE_COUNT; k++) {
    let on = false;
    let run = 0;
    let missing = 0;
    let level = 0;
    for (let j = 0; j < count; j++) {
      const v = raw[j][k];
      if (!on) {
        run = v > 0 ? run + 1 : 0;
        if (run >= 2) {
          on = true;
          missing = 0;
          out[j - 1][k] = raw[j - 1][k];
          out[j][k] = level = v;
        }
      } else if (v > 0) {
        missing = 0;
        out[j][k] = level = v;
      } else {
        missing++;
        level *= 0.6;
        if (missing >= 3) {
          on = false;
          run = 0;
        } else out[j][k] = level;
      }
    }
  }
  return out;
}

/** When frame `j` of `hearTake` is centered in the take, in seconds. */
export function frameTime(j: number, rate = ANALYSIS_RATE): number {
  return (j * HOP + FRAME / 2) / rate;
}

// ==== Playing them on a synth ====

interface VoiceShape {
  /** Seconds a note takes to come up to its level, and to fall away. */
  attack: number;
  release: number;
  /** Where the whole voice is low-passed, in Hz; 0 is not at all. */
  lowPass: number;
}

const VOICE: Record<SynthVoice, VoiceShape> = {
  bright: { attack: 0.005, release: 0.08, lowPass: 7000 },
  hollow: { attack: 0.005, release: 0.08, lowPass: 5000 },
  soft: { attack: 0.015, release: 0.15, lowPass: 0 },
  warm: { attack: 0.25, release: 0.6, lowPass: 2500 },
  organ: { attack: 0.005, release: 0.04, lowPass: 0 },
  electricPiano: { attack: 0.0015, release: 0.18, lowPass: 0 },
  piano: { attack: 0.0015, release: 0.18, lowPass: 0 },
  noiseUp: { attack: 0.02, release: 0.03, lowPass: 0 },
  noiseDown: { attack: 0.005, release: 0.3, lowPass: 0 },
};

/** Warm's three saws, detuned by this many cents either side of the note, so they beat slowly. */
const WARM_DETUNE = 8;

/**
 * How loud Organ's sine harmonics are, the note's own pitch first and then twice, three and four times its
 * frequency, like a drawbar organ's 8', 4', 2 2/3' and 2' pulled out by different amounts. Together they are
 * about as loud as Soft. Mirrored by Synth.swift's `organHarmonics`; a test reads the Swift to keep them equal.
 */
export const ORGAN_HARMONICS: readonly number[] = [0.65, 0.52, 0.36, 0.23];

/** Smooths a saw or square's jump so it doesn't alias (PolyBLEP): `t` is the phase 0 to 1, `dt` the step per sample. */
function blep(t: number, dt: number): number {
  if (t < dt) {
    const x = t / dt;
    return x + x - x * x - 1;
  }
  if (t > 1 - dt) {
    const x = (t - 1) / dt;
    return x * x + x + x + 1;
  }
  return 0;
}

/** The phase steps Warm's second and third saws take for a note whose first steps `dt` per sample (`voiceWave`'s `dtLow` and `dtHigh`). */
export function warmSteps(dt: number): { low: number; high: number } {
  return { low: dt * Math.pow(2, -WARM_DETUNE / 1200), high: dt * Math.pow(2, WARM_DETUNE / 1200) };
}

/**
 * One sample of `voice` at phases `p0` (every voice), `p1` and `p2` (Warm's other two saws), each 0 to 1,
 * `dt` being how far the first advances per sample. The caller advances the phases. Shared by the synth
 * version (`playNotes`) and the note tracks (src/core/noteSound.ts) so the two sound the same.
 */
export function voiceWave(voice: HeldVoice, p0: number, p1: number, p2: number, dt: number, dtLow: number, dtHigh: number): number {
  if (voice === 'bright') return 2 * p0 - 1 - blep(p0, dt);
  if (voice === 'hollow') {
    const half = p0 < 0.5 ? p0 + 0.5 : p0 - 0.5;
    return (p0 < 0.5 ? 1 : -1) + blep(p0, dt) - blep(half, dt);
  }
  if (voice === 'soft') {
    const p = 2 * Math.PI * p0;
    return Math.sin(p) + 0.25 * Math.sin(2 * p) + 0.1 * Math.sin(3 * p);
  }
  if (voice === 'organ') {
    const p = 2 * Math.PI * p0;
    let x = 0;
    // A harmonic at or past half the sample rate would fold back down as a wrong note, so a high note leaves it out.
    for (let h = 1; h <= ORGAN_HARMONICS.length && h * dt < 0.5; h++) x += ORGAN_HARMONICS[h - 1] * Math.sin(h * p);
    return x;
  }
  return (2 * p0 - 1 - blep(p0, dt) + 2 * p1 - 1 - blep(p1, dtLow) + 2 * p2 - 1 - blep(p2, dtHigh)) / 3;
}

/** What a voice's note does at its edges: seconds to come up and to fall away, and where the whole voice is low-passed (0 is not at all). */
export function voiceShape(voice: SynthVoice): { attack: number; release: number; lowPass: number } {
  return VOICE[voice];
}

/** The phases Warm's saws start at: a little apart, but not a third of a cycle apart, which would cancel the note itself until the detuning drifts them. */
export const WARM_PHASES: readonly number[] = [0, 0.12, 0.31];

/** Louder notes are pulled down a little, so a quiet note in a chord is still heard. */
const shape = (v: number) => (v > 0 ? Math.pow(v, 0.6) : 0);

/** Seconds a synth version fades to nothing over at its very end. */
const END_FADE = 0.03;

/**
 * The notes from `hearTake` played on a synth `voice`, as `duration` seconds of mono audio at `rate`,
 * at its loudest at 0.8. Each note's level moves in a straight line from one frame's center to the
 * next, then follows the voice's attack and release. Null when there are no notes at all. A struck voice
 * plays them as notes instead (`playHeard`, src/core/noteSound.ts), since it fades from where each one began.
 */
export function* playNotes(notes: Float32Array[], voice: HeldVoice, duration: number, rate = OUTPUT_RATE): Generator<number, Float32Array | null> {
  const out = new Float32Array(Math.max(0, Math.round(duration * rate)));
  const v = VOICE[voice];
  const up = 1 - Math.exp(-1 / (v.attack * rate));
  const down = 1 - Math.exp(-1 / (v.release * rate));
  const level = new Float64Array(NOTE_COUNT);
  // Warm's three saws start a little apart, but not a third of a cycle apart, which would cancel the note
  // itself until the detuning drifts them.
  const phases = Array.from({ length: NOTE_COUNT }, () => [...WARM_PHASES]);
  const detune = [Math.pow(2, -WARM_DETUNE / 1200), 1, Math.pow(2, WARM_DETUNE / 1200)];
  const frames = notes.length;
  for (let j = 0; j < frames; j++) {
    const s0 = Math.min(out.length, Math.round(frameTime(j) * rate));
    // After the last frame, every note falls to nothing by the end of the take.
    const s1 = j + 1 < frames ? Math.min(out.length, Math.round(frameTime(j + 1) * rate)) : out.length;
    if (s1 <= s0) continue;
    for (let k = 0; k < NOTE_COUNT; k++) {
      const a0 = shape(notes[j][k]);
      const a1 = j + 1 < frames ? shape(notes[j + 1][k]) : 0;
      if (a0 === 0 && a1 === 0 && level[k] < 1e-4) {
        level[k] = 0;
        continue;
      }
      const f = noteFrequency(LOWEST_NOTE + k);
      const ph = phases[k];
      // The phases in locals while the note plays: this loop runs for every sample of every note.
      let p0 = ph[0];
      let p1 = ph[1];
      let p2 = ph[2];
      const dt = f / rate;
      const dtLow = dt * detune[0];
      const dtHigh = dt * detune[2];
      let env = level[k];
      for (let s = s0; s < s1; s++) {
        const target = a0 + ((a1 - a0) * (s - s0)) / (s1 - s0);
        env += (target - env) * (target > env ? up : down);
        const x = voiceWave(voice, p0, p1, p2, dt, dtLow, dtHigh);
        if (voice === 'warm') {
          p1 += dtLow;
          if (p1 >= 1) p1 -= 1;
          p2 += dtHigh;
          if (p2 >= 1) p2 -= 1;
        }
        p0 += dt;
        if (p0 >= 1) p0 -= 1;
        out[s] += x * env;
      }
      ph[0] = p0;
      ph[1] = p1;
      ph[2] = p2;
      level[k] = env;
    }
    // Often enough that a caller drawing between pieces stays responsive on a phone: a piece is about 0.1 s of sound.
    if (j % 8 === 7) yield (j / frames) * 0.95;
  }
  if (v.lowPass > 0) lowPass(out, v.lowPass, rate);
  const ok = finishVersion(out, rate);
  yield 1;
  return ok ? out : null;
}

/** Fades a synth version out at its very end and brings its loudest to 0.8. False when it's silent. */
export function finishVersion(out: Float32Array, rate: number): boolean {
  // A note still held when the take ends hasn't died away by then (a voice's release is longer than
  // the last frame), and stopping mid-wave is a click.
  const fade = Math.min(out.length, Math.round(END_FADE * rate));
  for (let i = 0; i < fade; i++) out[out.length - 1 - i] *= i / fade;
  return normalize(out, 0.8);
}

/** A one-pole low-pass over `samples`, in place. */
export function lowPass(samples: Float32Array, cutoff: number, rate: number): void {
  const a = 1 - Math.exp((-2 * Math.PI * cutoff) / rate);
  let y = 0;
  for (let i = 0; i < samples.length; i++) {
    y += (samples[i] - y) * a;
    samples[i] = y;
  }
}

/** Scales `samples` so the loudest is at `peak`. False when they're all silent. */
function normalize(samples: Float32Array, peak: number): boolean {
  let top = 0;
  for (let i = 0; i < samples.length; i++) top = Math.max(top, Math.abs(samples[i]));
  if (top < 1e-6) return false;
  const g = peak / top;
  for (let i = 0; i < samples.length; i++) samples[i] *= g;
  return true;
}

// ==== A pad from one moment ====

/** Seconds a pad fades in over, and out over, at most. */
const PAD_FADE_IN = 0.3;
const PAD_FADE_OUT = 1.5;
/** Below this the moment is too quiet to make a pad of (about -54 dB). */
const PAD_SILENT = 0.002;
/** Rumble and handling noise below this are left out of a pad, in Hz. */
const PAD_LOW_CUT = 60;

/** A small seeded random number generator (mulberry32), so the same pad comes out the same in tests. */
export function seeded(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * A pad `seconds` long made from the sound in `excerpt` (mono, at `rate`; `PAD_SOURCE_SECONDS` of the
 * take from the moment chosen), at its loudest at 0.7, fading in and out. The excerpt's spectrum is
 * averaged over about a third of a second (a long window, so the notes come out clean rather than
 * noisy) and played back with new random phases every quarter window, overlapped. Null when the
 * excerpt is silent.
 */
export function* freezePad(excerpt: Float32Array, rate: number, seconds: number, seed = 1): Generator<number, Float32Array | null> {
  let rms = 0;
  for (let i = 0; i < excerpt.length; i++) rms += excerpt[i] * excerpt[i];
  rms = Math.sqrt(rms / Math.max(1, excerpt.length));
  if (rms < PAD_SILENT) return null;

  let n = 1;
  while (n < rate * 0.35) n <<= 1;
  const hop = n / 4;
  const re = new Float64Array(n);
  const im = new Float64Array(n);
  const power = new Float64Array(n / 2 + 1);
  let frames = 0;
  for (let start = 0; frames === 0 || start + n <= excerpt.length; start += hop) {
    const m = magnitudes(excerpt, start, n, re, im);
    for (let b = 0; b < m.length; b++) power[b] += m[b] * m[b];
    frames++;
  }
  const mags = new Float64Array(power.length);
  const lowest = Math.ceil(PAD_LOW_CUT / (rate / n));
  for (let b = lowest; b < mags.length; b++) mags[b] = Math.sqrt(power[b] / frames);

  const length = Math.round(Math.min(MAX_PAD_SECONDS, seconds) * rate);
  // Enough windows that every sample kept has four overlapping it, the last one included.
  const count = Math.ceil((length + n) / hop);
  const buffer = new Float32Array(count * hop + n);
  const w = hann(n);
  const random = seeded(seed);
  for (let k = 0; k < count; k++) {
    for (let b = 0; b <= n / 2; b++) {
      const phase = b === 0 || b === n / 2 ? 0 : random() * 2 * Math.PI;
      re[b] = mags[b] * Math.cos(phase);
      im[b] = mags[b] * Math.sin(phase);
    }
    for (let b = 1; b < n / 2; b++) {
      re[n - b] = re[b];
      im[n - b] = -im[b];
    }
    fft(re, im, true);
    const at = k * hop;
    for (let i = 0; i < n; i++) buffer[at + i] += re[i] * w[i];
    if (k % 16 === 15) yield (k / count) * 0.95;
  }
  // The first window has nothing overlapping it yet, so start where the overlap is full.
  const out = buffer.slice(n - hop, n - hop + length);
  const fadeIn = Math.round(Math.min(PAD_FADE_IN, seconds / 4) * rate);
  const fadeOut = Math.round(Math.min(PAD_FADE_OUT, seconds / 3) * rate);
  for (let i = 0; i < fadeIn && i < out.length; i++) out[i] *= i / fadeIn;
  for (let i = 0; i < fadeOut && i < out.length; i++) out[out.length - 1 - i] *= i / fadeOut;
  const ok = normalize(out, 0.7);
  yield 1;
  return ok ? out : null;
}

/**
 * Where a pad should come from by default: the start of the loudest stretch of `PAD_SOURCE_SECONDS`
 * in the take, from its waveform's peaks (`bucket` seconds each). A take often starts with a breath or
 * a count-in, and a pad of silence is nothing.
 */
export function loudestMoment(peaks: number[] | null, bucket: number): number {
  if (!peaks || peaks.length === 0 || bucket <= 0) return 0;
  const span = Math.max(1, Math.round(PAD_SOURCE_SECONDS / bucket));
  let sum = 0;
  for (let i = 0; i < Math.min(span, peaks.length); i++) sum += peaks[i];
  let best = sum;
  let at = 0;
  for (let i = span; i < peaks.length; i++) {
    sum += peaks[i] - peaks[i - span];
    if (sum > best) {
      best = sum;
      at = i - span + 1;
    }
  }
  return at * bucket;
}

/** The lengths a pad can be: whole bars at the song's tempo, or seconds without one. */
export function padLengths(bpm: number | null, beatsPerBar: number): { label: string; seconds: number }[] {
  if (bpm && bpm > 0) {
    const bar = (beatsPerBar * 60) / bpm;
    const fits = [2, 4, 8, 16].filter((bars) => bars * bar <= MAX_PAD_SECONDS).map((bars) => ({ label: `${bars} bars`, seconds: bars * bar }));
    return fits.length > 0 ? fits : [{ label: `${Math.round(MAX_PAD_SECONDS)} s`, seconds: MAX_PAD_SECONDS }];
  }
  return [4, 8, 16, 30].map((s) => ({ label: `${s} s`, seconds: s }));
}

/** What the new take is called, and the note that says where it came from. */
export function synthTakeName(source: Take): string {
  return `Synth of ${source.name}`;
}
export function synthTakeNote(source: Take, voice: SynthVoice, mode: SynthMode): string {
  const made = `Made from ${source.name} with the ${SYNTH_VOICE_LABEL[voice]} sound`;
  return mode === 'melody' ? `${made}, one note at a time.` : `${made}.`;
}
export function padTakeName(source: Take): string {
  return `Pad from ${source.name}`;
}
export function padTakeNote(source: Take, at: number): string {
  return `Made from ${source.name} at ${formatTime(at)}.`;
}
