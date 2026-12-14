/**
 * Saturation: the warmth tape and tubes add. Quiet sound passes as it is; the louder a moment, the more
 * it's rounded off, which takes the edge off peaks and adds harmonics, a little more of the even ones
 * (an octave up) than the odd, as a tube does. On a track (an effect in its chain, src/core/effects.ts)
 * and on the whole mix (src/core/wholeMix.ts).
 *
 * How: the sound is turned up by the drive, through a slightly lopsided soft curve (`tanh` with a
 * `SATURATION_BIAS` offset), and turned back down by as much again (the curve's slope at silence is
 * then 1). Rounding off the loud moments leaves the whole track quieter, the more so the higher the
 * drive, and a quieter sound is heard as a worse one. So the result is turned up by `makeUp`: what
 * brings a sound at `MATCHED_LEVEL` out exactly as loud as it went in. Louder moments still come out
 * lower than they went in and quieter ones a little higher, which is the fuller sound saturation is
 * for, and turning Amount up changes the tone without turning the track down. The lopsided curve
 * leaves a small offset, which a gentle high-pass at `DC_CUT` Hz takes away.
 *
 * The curve runs at twice the sample rate (`OVERSAMPLE_TAPS`, a halfband filter up and again down), so
 * the harmonics it adds above the top of hearing are filtered away instead of folding back down as a
 * harsh edge on bright sound. That costs a fixed delay of `SATURATION_DELAY` samples, which the engine
 * reports beside its plugins' (`pluginLatency`) so a track with saturation on starts that much early.
 *
 * modules/song-audio/ios/Saturation.swift (`SaturationKernel.process`) runs `saturate` on every sample.
 * Change one, change the other: nothing compiles or runs the Swift but a device build.
 */

/** Where Amount starts when Saturation is turned on: some warmth, short of sounding driven. */
export const SATURATION_START = 0.4;

/** The drive at no amount and at full, in dB: at the bottom only the loudest peaks are touched. */
const LEAST_DRIVE_DB = -6;
const MOST_DRIVE_DB = 18;

/** How lopsided the curve is, so it adds even harmonics. */
export const SATURATION_BIAS = 0.15;

/** The high-pass that takes away the offset the lopsided curve leaves, in Hz: below anything heard. */
export const DC_CUT = 10;

/** The drive for an amount from 0 to 1, in dB. */
export function saturationDrive(amount: number): number {
  const a = Math.min(1, Math.max(0, amount));
  return Math.round((LEAST_DRIVE_DB + (MOST_DRIVE_DB - LEAST_DRIVE_DB) * a) * 10) / 10;
}

/** A saturation as read from a song file: on only when it says so, and an amount within 0 to 1. */
export function parseSaturation(raw: unknown, fallback: { on: boolean; amount: number }): { on: boolean; amount: number } {
  const r = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  const amount = typeof r.amount === 'number' && Number.isFinite(r.amount) ? Math.min(1, Math.max(0, r.amount)) : fallback.amount;
  return { on: r.on === true, amount };
}

/** The numbers the engine's saturation unit takes (`SaturationUnit.set`). */
export interface NativeSaturation {
  saturationOn: boolean;
  /** The drive in dB (`saturationDrive`). */
  saturationDrive: number;
}

export function nativeSaturation(s: { on: boolean; amount: number }): NativeSaturation {
  return { saturationOn: s.on, saturationDrive: saturationDrive(s.amount) };
}

/**
 * The level that comes out of the saturation as loud as it went in, whatever the drive: -18 dB under
 * full scale, about the average level of a part recorded with room to spare. Matching a louder level
 * would turn a part up as Amount rises, which reads as "better" for the wrong reason.
 */
export const MATCHED_LEVEL = 0.125;

/** The curve alone at `gain` (the drive as a gain): slope 1 at silence, rounded off above. */
function curve(x: number, gain: number): number {
  const b = SATURATION_BIAS;
  const t = Math.tanh(b);
  return (Math.tanh(gain * x + b) - t) / (gain * (1 - t * t));
}

/** How much the saturated sound is turned up at `gain`, as a gain: what brings `MATCHED_LEVEL` back to itself. */
export function makeUp(gain: number): number {
  return MATCHED_LEVEL / curve(MATCHED_LEVEL, gain);
}

/** One sample through the curve at `gain` (the drive as a gain), turned up by `makeUp`. */
export function saturateSample(x: number, gain: number): number {
  return makeUp(gain) * curve(x, gain);
}

/** How many taps the oversampling filter has, and the middle one's index. */
const TAP_COUNT = 63;
const MIDDLE = (TAP_COUNT - 1) / 2;

/**
 * The halfband low-pass used going up to twice the rate and back down: a Blackman-windowed sinc cut at
 * the original rate's top, with every other tap 0, the middle one exactly 0.5, and the rest scaled to add
 * up to 0.5, so each of the two phases going up passes a steady level exactly as it is.
 */
export const OVERSAMPLE_TAPS: readonly number[] = (() => {
  const taps = Array.from({ length: TAP_COUNT }, (_, j) => {
    const k = j - MIDDLE;
    if (k === 0) return 0.5;
    if (k % 2 === 0) return 0;
    const w = 0.42 - 0.5 * Math.cos((2 * Math.PI * j) / (TAP_COUNT - 1)) + 0.08 * Math.cos((4 * Math.PI * j) / (TAP_COUNT - 1));
    return (Math.sin((Math.PI * k) / 2) / (Math.PI * k)) * w;
  });
  const side = taps.reduce((sum, t, j) => (j === MIDDLE ? sum : sum + t), 0);
  return taps.map((t, j) => (j === MIDDLE ? t : (t * 0.5) / side));
})();

/** The delay oversampling adds, in samples at the track's own rate: half the filter's length, twice over, at twice the rate. */
export const SATURATION_DELAY = MIDDLE;

/**
 * Saturates `channels` (each a channel's samples at `rate`) at `driveDb` and returns new ones,
 * `SATURATION_DELAY` samples late. Each sample is taken up to twice the rate (`OVERSAMPLE_TAPS`, the
 * two new samples from the even and odd taps), both go through `saturateSample` (the curve, then `makeUp`), the result comes back
 * down through the same filter, and the offset is taken away by a one-pole high-pass at `DC_CUT`.
 * Mirrored, step for step, by `SaturationKernel.process` in modules/song-audio/ios/Saturation.swift.
 */
export function saturate(channels: readonly Float32Array[], rate: number, driveDb: number): Float32Array[] {
  const gain = Math.pow(10, driveDb / 20);
  const up = makeUp(gain);
  const r = 1 - (2 * Math.PI * DC_CUT) / rate;
  const h = OVERSAMPLE_TAPS;
  const n = h.length;
  const inputs = (n + 1) / 2;
  return channels.map((input) => {
    const out = new Float32Array(input.length);
    // The latest samples in, newest first, and the latest at twice the rate, newest first.
    const ins = new Float64Array(inputs);
    const ups = new Float64Array(n);
    let lastIn = 0;
    let lastOut = 0;
    for (let i = 0; i < input.length; i++) {
      ins.copyWithin(1, 0, inputs - 1);
      ins[0] = input[i];
      let even = 0;
      let odd = 0;
      for (let j = 0; j < n; j += 2) even += h[j] * ins[j / 2];
      for (let j = 1; j < n; j += 2) odd += h[j] * ins[(j - 1) / 2];
      ups.copyWithin(1, 0, n - 1);
      ups[0] = up * curve(2 * even, gain);
      let down = 0;
      for (let j = 0; j < n; j++) down += h[j] * ups[j];
      ups.copyWithin(1, 0, n - 1);
      ups[0] = up * curve(2 * odd, gain);
      const cut = down - lastIn + r * lastOut;
      lastIn = down;
      lastOut = cut;
      out[i] = cut;
    }
    return out;
  });
}
