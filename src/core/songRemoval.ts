import { fft } from './synth';

/**
 * Taking the song out of a recording made over the iPhone's speaker. Without headphones the microphone
 * hears the song as well as the singer, so what plays is recorded from the engine's own mixer beside the
 * microphone (`PlayedTap`, modules/song-audio/ios/SongRemovalFile.swift), and after Stop the part of the
 * recording that comes from it is worked out and subtracted. Nothing else about the voice is changed: it
 * isn't turned down or gated, as it is when Apple's voice processing does this for a call.
 *
 * What the speaker, the room and the microphone do to the song is a long filter, a third of a second of
 * echoes per side of the song. It's learned as the recording goes by, a block at a time, in the
 * frequencies of each block (a partitioned-block frequency-domain Kalman filter: each step weighs how
 * unsure the filter still is against how loud everything that isn't the song is, so singing over the
 * song doesn't throw it off). The room changes when the phone or the singer moves, so two filters run side by
 * side, one that settles closely (`STEADY`) and one that follows a change (`QUICK`), and what's kept is
 * the blend of the two that leaves the least (`blendOf`). The first `LEARN_SECONDS` are gone through
 * `LEARN_PASSES` times before the real pass, so the start is as clean as the rest.
 *
 * It runs in Swift (SongRemoval.swift mirrors `SongRemover` and `findLag` step for step), since three
 * minutes of it is too much for JavaScript on a phone; it's worked out and tested here, and
 * modules/song-audio/check runs the Swift over the same kind of recording.
 */

/** How many samples are worked through at a time. */
export const BLOCK = 1024;
/** How many blocks of echo the filter holds: a third of a second at 48 kHz. */
export const PARTS = 16;
/** How many samples before the song is first heard the filter starts, in case it was found a little late. */
export const LEAD = 128;
/** How much of what the filters know carries over from one block to the next. */
export const STEADY = 0.9999;
export const QUICK = 0.999;
/** How much of the start is learned from before the real pass, and how many times. */
export const LEARN_SECONDS = 15;
export const LEARN_PASSES = 2;

const SIDES = 2;
const SIZE = 2 * BLOCK;
const BINS = BLOCK + 1;
const FLOOR = 1e-6;

/** One filter: a guess at the way from the speaker to the microphone, and how unsure each part of it is. */
class EchoFilter {
  readonly re = new Float64Array(PARTS * SIDES * BINS);
  readonly im = new Float64Array(PARTS * SIDES * BINS);
  readonly unsure = new Float64Array(PARTS * SIDES * BINS);
  /** How loud what isn't the song is at each frequency. */
  readonly rest = new Float64Array(BINS);
  readonly left = new Float64Array(BLOCK);
  started = false;

  constructor(readonly keep: number) {
    // Echoes die away, so a later part starts out surer to be small.
    for (let p = 0; p < PARTS; p++) this.unsure.fill(Math.exp((-6.9 * p) / PARTS), p * SIDES * BINS, (p + 1) * SIDES * BINS);
  }
}

/** Takes the song out of one channel, a block at a time. */
export class SongRemover {
  private readonly filters = [new EchoFilter(STEADY), new EchoFilter(QUICK)];
  /** The spectra of the last `PARTS` blocks played, both sides, the newest at `head`. */
  private readonly playedRe = new Float64Array(PARTS * SIDES * BINS);
  private readonly playedIm = new Float64Array(PARTS * SIDES * BINS);
  private head = 0;
  private readonly before = [new Float64Array(BLOCK), new Float64Array(BLOCK)];
  private turn = 0;
  private share = 1;
  private top = 0;
  private bottom = 0;
  private readonly re = new Float64Array(SIZE);
  private readonly im = new Float64Array(SIZE);
  private readonly power = new Float64Array(BINS);

  /** Back to the start of the recording, keeping what was learned. */
  rewind(): void {
    this.playedRe.fill(0);
    this.playedIm.fill(0);
    for (const b of this.before) b.fill(0);
  }

  /** The next block of what was played, its left and right. */
  play(left: ArrayLike<number>, right: ArrayLike<number>): void {
    const { re, im, before } = this;
    for (let i = 0; i < BLOCK; i++) {
      re[i] = before[0][i];
      im[i] = before[1][i];
      re[BLOCK + i] = before[0][i] = left[i];
      im[BLOCK + i] = before[1][i] = right[i];
    }
    fft(re, im);
    this.head = (this.head + 1) % PARTS;
    const at = this.head * SIDES * BINS;
    apart(re, im, this.playedRe, this.playedIm, at, at + BINS);
  }

  /** The recording's block over the last one played, without the song, into `out`. */
  take(heard: ArrayLike<number>, out: Float32Array | Float64Array, from = 0): void {
    const { filters, re, im, playedRe, playedIm, power } = this;
    // What each filter thinks the song sounds like here, the two worked out in one go.
    re.fill(0);
    im.fill(0);
    const [a, b] = filters;
    for (let p = 0; p < PARTS; p++) {
      const w = p * SIDES * BINS;
      const x = ((this.head - p + PARTS) % PARTS) * SIDES * BINS;
      for (let s = 0; s < SIDES * BINS; s++) {
        const k = s < BINS ? s : s - BINS;
        const xr = playedRe[x + s];
        const xi = playedIm[x + s];
        const ar = xr * a.re[w + s] - xi * a.im[w + s];
        const ai = xr * a.im[w + s] + xi * a.re[w + s];
        const br = xr * b.re[w + s] - xi * b.im[w + s];
        const bi = xr * b.im[w + s] + xi * b.re[w + s];
        re[k] += ar - bi;
        im[k] += ai + br;
        if (k > 0 && k < BLOCK) {
          re[SIZE - k] += ar + bi;
          im[SIZE - k] += br - ai;
        }
      }
    }
    fft(re, im, true);
    let top = 0;
    let bottom = 0;
    for (let i = 0; i < BLOCK; i++) {
      const l = heard[i] - re[BLOCK + i];
      const q = heard[i] - im[BLOCK + i];
      a.left[i] = l;
      b.left[i] = q;
      top += q * (q - l);
      bottom += (l - q) * (l - q);
    }
    // The blend that leaves the least: the singing is in both alike, so whatever is over is song.
    this.top = 0.7 * this.top + 0.3 * top;
    this.bottom = 0.7 * this.bottom + 0.3 * bottom;
    const share = Math.min(1, Math.max(0, this.top / (this.bottom + 1e-12)));
    for (let i = 0; i < BLOCK; i++) {
      const w = this.share + ((share - this.share) * (i + 1)) / BLOCK;
      out[from + i] = w * a.left[i] + (1 - w) * b.left[i];
    }
    this.share = share;

    // Both learn from what they left.
    for (let i = 0; i < BLOCK; i++) {
      re[i] = 0;
      im[i] = 0;
      re[BLOCK + i] = a.left[i];
      im[BLOCK + i] = b.left[i];
    }
    fft(re, im);
    const leftRe = new Float64Array(2 * BINS);
    const leftIm = new Float64Array(2 * BINS);
    apart(re, im, leftRe, leftIm, 0, BINS);
    const tidied = this.turn;
    this.turn = (this.turn + 1) % PARTS;
    for (const [n, f] of filters.entries()) {
      const e = n * BINS;
      power.fill(0);
      for (let p = 0; p < PARTS; p++) {
        const w = p * SIDES * BINS;
        const x = ((this.head - p + PARTS) % PARTS) * SIDES * BINS;
        for (let s = 0; s < SIDES * BINS; s++) power[s < BINS ? s : s - BINS] += (playedRe[x + s] ** 2 + playedIm[x + s] ** 2) * f.unsure[w + s];
      }
      for (let k = 0; k < BINS; k++) {
        const now = leftRe[e + k] ** 2 + leftIm[e + k] ** 2;
        f.rest[k] = f.started ? 0.5 * f.rest[k] + 0.5 * now : now;
        power[k] = 1 / (0.5 * power[k] + f.rest[k] + FLOOR);
      }
      f.started = true;
      const keep = f.keep;
      const gain = keep * keep;
      for (let p = 0; p < PARTS; p++) {
        const w = p * SIDES * BINS;
        const x = ((this.head - p + PARTS) % PARTS) * SIDES * BINS;
        for (let s = 0; s < SIDES * BINS; s++) {
          const k = s < BINS ? s : s - BINS;
          const xr = playedRe[x + s];
          const xi = playedIm[x + s];
          const u = f.unsure[w + s];
          const g = u * power[k];
          const er = leftRe[e + k];
          const ei = leftIm[e + k];
          const wr = keep * (f.re[w + s] + g * (xr * er + xi * ei));
          const wi = keep * (f.im[w + s] + g * (xr * ei - xi * er));
          f.re[w + s] = wr;
          f.im[w + s] = wi;
          f.unsure[w + s] = gain * u * (1 - 0.5 * g * (xr * xr + xi * xi)) + (1 - gain) * (wr * wr + wi * wi);
        }
      }
      // Each part is a block long, which learning in frequencies doesn't hold it to: one part is cut back to that each time round.
      const w = tidied * SIDES * BINS;
      together(f.re, f.im, w, w + BINS, re, im);
      fft(re, im, true);
      re.fill(0, BLOCK);
      im.fill(0, BLOCK);
      fft(re, im);
      apart(re, im, f.re, f.im, w, w + BINS);
    }
  }
}

/** The spectra of two real signals from that of the two transformed as one (`one + i·two`), each into `toRe`, `toIm` from its place. */
function apart(re: Float64Array, im: Float64Array, toRe: Float64Array, toIm: Float64Array, one: number, two: number): void {
  for (let k = 0; k < BINS; k++) {
    const m = (SIZE - k) % SIZE;
    toRe[one + k] = 0.5 * (re[k] + re[m]);
    toIm[one + k] = 0.5 * (im[k] - im[m]);
    toRe[two + k] = 0.5 * (im[k] + im[m]);
    toIm[two + k] = 0.5 * (re[m] - re[k]);
  }
}

/** `apart` undone: the two spectra as one, to transform back in one go. */
function together(fromRe: Float64Array, fromIm: Float64Array, one: number, two: number, re: Float64Array, im: Float64Array): void {
  for (let k = 0; k < BINS; k++) {
    const ar = fromRe[one + k];
    const ai = fromIm[one + k];
    const br = fromRe[two + k];
    const bi = fromIm[two + k];
    re[k] = ar - bi;
    im[k] = ai + br;
    if (k > 0 && k < BLOCK) {
      re[SIZE - k] = ar + bi;
      im[SIZE - k] = br - ai;
    }
  }
}

// ==== Finding the song in the recording ====

/** How much is compared at a time to find the song in the recording, and how many such stretches at most. */
export const LAG_WINDOW = 1 << 16;
export const LAG_WINDOWS = 40;
/** Where the song can turn up in the recording, in seconds after it was played (a little before, since the times iOS gives are not exact). */
export const LAG_EARLIEST = -0.06;
export const LAG_LATEST = 0.3;
/** The pitches compared: below them an iPhone's speaker plays little and a voice is loudest. */
export const LAG_LOW = 300;
export const LAG_HIGH = 10000;
/** How far the moment the song turns up has to stand out for it to be there at all. */
export const LAG_SURE = 6;

export interface Lag {
  /** How many samples after it was played the song is in the recording. */
  lag: number;
  /** How far that moment stands out from the others (`LAG_SURE`). */
  sure: number;
  /** How loud the recording is against what was played, which is turned up or down by this so the filters start out about right. */
  level: number;
}

/**
 * How long after it was played the song is heard in the recording, from stretches of `LAG_WINDOW` samples of
 * each at the same moments (`played` mixed to mono): the way from one to the other, worked out over all of them, is
 * silent until the sound first arrives. Null when nothing was played.
 */
export function findLag(stretches: Iterable<{ heard: ArrayLike<number>; played: ArrayLike<number> }>, rate: number): Lag | null {
  const n = LAG_WINDOW;
  const crossRe = new Float64Array(n / 2 + 1);
  const crossIm = new Float64Array(n / 2 + 1);
  const power = new Float64Array(n / 2 + 1);
  const re = new Float64Array(n);
  const im = new Float64Array(n);
  let heardPower = 0;
  let playedPower = 0;
  for (const { heard, played } of stretches) {
    for (let i = 0; i < n; i++) {
      re[i] = heard[i] ?? 0;
      im[i] = played[i] ?? 0;
      heardPower += re[i] * re[i];
      playedPower += im[i] * im[i];
    }
    fft(re, im);
    for (let k = 0; k <= n / 2; k++) {
      const m = (n - k) % n;
      const hr = 0.5 * (re[k] + re[m]);
      const hi = 0.5 * (im[k] - im[m]);
      const pr = 0.5 * (im[k] + im[m]);
      const pi = 0.5 * (re[m] - re[k]);
      crossRe[k] += hr * pr + hi * pi;
      crossIm[k] += hi * pr - hr * pi;
      power[k] += pr * pr + pi * pi;
    }
  }
  const low = Math.ceil((LAG_LOW * n) / rate);
  const high = Math.min(n / 2 - 1, Math.floor((LAG_HIGH * n) / rate));
  let mean = 0;
  for (let k = low; k <= high; k++) mean += power[k] / (high - low + 1);
  if (!(mean > 1e-9)) return null;
  re.fill(0);
  im.fill(0);
  for (let k = low; k <= high; k++) {
    const by = 1 / (power[k] + 0.05 * mean);
    re[k] = crossRe[k] * by;
    im[k] = crossIm[k] * by;
    re[n - k] = re[k];
    im[n - k] = -im[k];
  }
  fft(re, im, true);
  let lag = 0;
  let peak = 0;
  for (let at = Math.round(LAG_EARLIEST * rate); at <= Math.round(LAG_LATEST * rate); at++) {
    const v = Math.abs(re[(at + n) % n]);
    if (v > peak) {
      peak = v;
      lag = at;
    }
  }
  let sum = 0;
  for (let i = 0; i < n; i++) sum += re[i] * re[i];
  return { lag, sure: peak / Math.sqrt(sum / n + 1e-30), level: Math.min(100, Math.max(0.01, Math.sqrt(heardPower / playedPower))) };
}

/** Where in a recording `frames` long the stretches `findLag` compares start: all of it when it's short, spread evenly through it when it's long. */
export function lagStarts(frames: number): number[] {
  const last = Math.max(0, frames - LAG_WINDOW);
  const count = Math.min(LAG_WINDOWS, Math.floor(last / LAG_WINDOW) + 1);
  return Array.from({ length: count }, (_, i) => (count === 1 ? 0 : Math.round((last * i) / (count - 1))));
}

// ==== The whole recording ====

/** How many blocks a recording `frames` long is worked through in, and how many of them are learned from first. */
export function blocksOf(frames: number, rate: number): { all: number; learn: number } {
  const all = Math.ceil(frames / BLOCK);
  return { all, learn: Math.min(all, Math.ceil((LEARN_SECONDS * rate) / BLOCK)) };
}

export interface Heard {
  /** The recording, one array per channel, at the rate of `left` and `right`. */
  channels: readonly Float32Array[];
  /** What the engine played, from its mixer. */
  left: Float32Array;
  right: Float32Array;
  /** Which sample of what was played was being played as the recording's first was heard, by the engine's clock. */
  from: number;
  rate: number;
}

export type Removed = { found: false } | { found: true; channels: Float32Array[]; lag: number };

/** The recording without the song; not found when the song can't be heard in it. What SongRemovalFile.swift does with files. */
export function removeSong({ channels, left, right, from, rate }: Heard): Removed {
  const frames = channels[0].length;
  const mono = (i: number) => (i >= 0 && i < left.length ? (left[i] + right[i]) / 2 : 0);
  const lag = findLag(
    lagStarts(frames).map((at) => ({ heard: channels[0].subarray(at, at + LAG_WINDOW), played: Float32Array.from({ length: LAG_WINDOW }, (_, i) => mono(at + from + i)) })),
    rate,
  );
  if (!lag || lag.sure < LAG_SURE) return { found: false };
  // The song's sample that belongs under the recording's first, `LEAD` early.
  const under = from - lag.lag + LEAD;
  const block = (side: Float32Array, at: number) => Float32Array.from({ length: BLOCK }, (_, i) => (side[at + i] ?? 0) * lag.level);
  const { all, learn } = blocksOf(frames, rate);
  const out = channels.map((heard) => {
    const remover = new SongRemover();
    const made = new Float32Array(all * BLOCK);
    const padded = new Float32Array(all * BLOCK);
    padded.set(heard);
    const run = (count: number) => {
      remover.rewind();
      // What was already ringing in the room as the recording starts.
      for (let k = -PARTS; k < count; k++) {
        remover.play(block(left, under + k * BLOCK), block(right, under + k * BLOCK));
        if (k >= 0) remover.take(padded.subarray(k * BLOCK, (k + 1) * BLOCK), made, k * BLOCK);
      }
    };
    for (let i = 0; i < LEARN_PASSES; i++) run(learn);
    run(all);
    return made.slice(0, frames);
  });
  return { found: true, channels: out, lag: lag.lag };
}
