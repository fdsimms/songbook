import { hash } from './drums';
import { mixChannels } from './pcm';
import { fft, hann } from './synth';
import type { CleanSettings, HumAt, Song, Take, Track, TrackClean } from './types';

/**
 * Clean up: a recording's steady background hiss and mains hum taken out, for a whole track (made
 * again in the background whenever its settings or its recordings change, src/state/useClean.ts) or
 * as a cleaned version of one take (src/state/clean.ts). On a track it comes before pitch correction,
 * which tunes the cleaned copy.
 *
 * Hum is a mains buzz at 50 or 60 Hz and the notes above it (its harmonics), so it's taken out with a
 * narrow notch at each (`humNotches`), a few hertz wide, which leaves a voice or a guitar alone.
 *
 * Hiss is learned from the quietest moments of the recording, where there's only the noise
 * (`noiseProfile`): how loud it is at each pitch. Then every moment is split into its pitches (an FFT),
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
  'Hiss is left as it is.',
  'Takes out a little. Breaths and soft consonants stay natural.',
  'Takes out most hiss. Start here.',
  'Takes out nearly all of it. Very quiet parts can sound a little watery.',
];
export const HUM_OPTIONS: readonly (HumAt | null)[] = [null, 50, 60];
export const humLabel = (hum: HumAt | null) => (hum ? `${hum} Hz` : 'Off');
export const HUM_HINT = "Takes out the hum's note and the ones above it. 60 Hz is the hum in North America, 50 Hz in most other places.";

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

/** Whether a track can be cleaned: not a Drums track, which has no noise, nor a reference, which is someone else's recording. */
export function canClean(track: Pick<Track, 'drums' | 'reference' | 'isGroup'>): boolean {
  // A group plays no recordings of its own (src/core/groups.ts).
  return !track.drums && !track.reference && !track.isGroup;
}

/** Whether these settings change anything. */
export function cleansAnything(s: CleanSettings): boolean {
  return s.hiss > 0 || s.hum !== null;
}

/** What the found line says once the recording's quiet parts have been listened to. */
export function foundHumText(found: HumAt | null): string {
  return found ? `Found a ${found} Hz hum in the quiet parts.` : 'No hum found in the quiet parts.';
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

/** How loud the noise is at each of a frame's pitches (as a magnitude), learned from the recording's quietest frames; null when it's all silence. */
export function noiseProfile(samples: Float32Array): Float64Array | null {
  return atOnce(noiseProfileSteps(samples));
}

/** `noiseProfile` a piece at a time, yielding how far along it is. */
function* noiseProfileSteps(samples: Float32Array): Generator<number, Float64Array | null> {
  const power = yield* quietSpectrumSteps(samples, HISS_FFT);
  return power && power.map(Math.sqrt);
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

/** The longest take that can be cleaned, in seconds: its samples are all held at once. */
export const MAX_CLEAN_SECONDS = 300;

/**
 * A take cleaned as `s` says, one array per channel at `rate`. The hum comes out first, so the noise
 * learned for the hiss doesn't hold it. Yields how far along it is.
 */
export function* cleanSamples(channels: readonly Float32Array[], rate: number, s: CleanSettings): Generator<number, Float32Array[]> {
  let out = channels.map((c) => c);
  if (s.hum) {
    const notches = humNotches(s.hum, rate);
    out = [];
    const share = 0.3 / channels.length;
    for (const [i, c] of channels.entries()) out.push(yield* part(filtered(c, notches, rate), share * i, share * (i + 1)));
  }
  const strength = hissStep(s.hiss);
  if (strength === 0) return out.map((c) => (channels.includes(c) ? c.slice() : c));
  const mix = out.length === 1 ? out[0] : yield* part(mixedSteps(out), 0.3, 0.3);
  const noise = yield* part(noiseProfileSteps(mix), 0.3, 0.33);
  if (!noise) return out.map((c) => (channels.includes(c) ? c.slice() : c));
  return yield* part(gateHiss(out, mix, noise, strength), 0.33, 1);
}

// ==== A cleaned track ====

/** Raised when what `cleanSamples` makes changes, so every cleaned file is made again. */
const CLEAN_VERSION = 2;

/** What a cleaned copy is made from, as a file name: the same recording cleaned the same way makes the same key. */
export function cleanKey(take: Pick<Take, 'file'>, s: CleanSettings): string {
  const text = `v${CLEAN_VERSION};${take.file};${hissStep(s.hiss)};${s.hum ?? 0}`;
  return hash(text, 0x811c9dc5) + hash(text, 0x01000193);
}

/** Where a cleaned copy made from `key` goes in the song's folder. */
export function cleanedFile(key: string, ext: string): string {
  return `cleaned/${key}.${ext}`;
}

/** Why a take can't be cleaned, or null when it can. */
export function cleanRefusal(take: Pick<Take, 'name' | 'duration'>): string | null {
  return take.duration > MAX_CLEAN_SECONDS ? `${take.name} is longer than ${MAX_CLEAN_SECONDS / 60} minutes, the longest take Clean up can clean.` : null;
}

/** Whether a track's recordings are played cleaned: Clean up is on and set to take something out. */
export function cleanActive(track: Pick<Track, 'clean' | 'drums' | 'reference'>): boolean {
  return !!track.clean?.on && cleansAnything(track.clean) && canClean(track);
}

/** The cleaned copies a track with Clean up on should play: one for each take its clips play, with the key it'd be made from. */
export function cleanWork(song: Pick<Song, 'takes'>, track: Track): { take: Take; key: string }[] {
  if (!cleanActive(track)) return [];
  const ids = [...new Set(track.clips.map((c) => c.takeId))];
  return ids.flatMap((id) => {
    const take = song.takes.find((t) => t.id === id);
    return take && !take.drums ? [{ take, key: cleanKey(take, track.clean!) }] : [];
  });
}

/**
 * The file a track's later steps (pitch correction) start from for a take: the take's own when Clean
 * up is off, its cleaned copy as the track's set now when it's on, or null while that's still being made
 * (a take too long to clean never will be, so it goes on as recorded).
 */
export function cleanedSource(track: Pick<Track, 'clean' | 'cleaned' | 'drums' | 'reference'>, take: Pick<Take, 'id' | 'file' | 'name' | 'duration'>): string | null {
  if (!cleanActive(track) || cleanRefusal(take)) return take.file;
  const made = track.cleaned?.[take.id];
  return made && made.key === cleanKey(take, track.clean!) ? made.file : null;
}

/**
 * The song with `file` as the cleaned copy of `takeId` on the track, and copies of takes its clips no
 * longer play let go. Unchanged when the track's gone or no longer cleaned.
 */
export function placeCleaned(song: Song, trackId: string, takeId: string, key: string, file: string, now: Date): Song {
  const track = song.tracks.find((t) => t.id === trackId);
  if (!track || !cleanActive(track)) return song;
  const playing = new Set(track.clips.map((c) => c.takeId));
  const cleaned: NonNullable<Track['cleaned']> = {};
  for (const [id, made] of Object.entries(track.cleaned ?? {})) if (playing.has(id)) cleaned[id] = made;
  if (playing.has(takeId)) cleaned[takeId] = { key, file };
  return { ...song, tracks: song.tracks.map((t) => (t.id === trackId ? { ...t, cleaned } : t)), updatedAt: now.toISOString() };
}

/**
 * Why a mix or a merge of `trackIds` (every track when absent) should wait, or null when it needn't: a
 * track with Clean up on whose takes aren't all cleaned as it's set yet would go out as recorded.
 */
export function stillCleaning(song: Pick<Song, 'takes' | 'tracks'>, trackIds?: readonly string[]): string | null {
  for (const t of song.tracks) {
    if (trackIds && !trackIds.includes(t.id)) continue;
    if (cleanWork(song, t).some(({ take, key }) => t.cleaned?.[take.id]?.key !== key && !cleanRefusal(take))) return `${t.name} is still being cleaned. Try again when it's done.`;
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

/** A track's cleaned copies as read from a song file: only well-formed ones in the cleaned folder; null when none. */
export function parseCleaned(raw: unknown): Track['cleaned'] | null {
  const out: NonNullable<Track['cleaned']> = {};
  for (const [id, v] of Object.entries(obj(raw))) {
    const x = obj(v);
    if (typeof x.key === 'string' && x.key && typeof x.file === 'string' && x.file.startsWith('cleaned/') && !x.file.includes('..')) out[id] = { key: x.key, file: x.file };
  }
  return Object.keys(out).length > 0 ? out : null;
}
