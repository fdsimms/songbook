/**
 * Saturation: the warmth tape and tubes add. Quiet sound passes as it is; the louder a moment, the more
 * it's rounded off, which takes the edge off peaks and adds harmonics, a little more of the even ones
 * (an octave up) than the odd, as a tube does. On a track (an effect in its chain, src/core/effects.ts)
 * and on the whole mix (src/core/wholeMix.ts).
 *
 * How: the sound is turned up by the drive, through a slightly lopsided soft curve (`tanh` with a
 * `SATURATION_BIAS` offset), and turned back down by as much again, so a quiet sample comes out exactly
 * as loud as it went in (the curve's slope at silence is 1). The lopsided curve leaves a small offset,
 * which a gentle high-pass at `DC_CUT` Hz takes away.
 *
 * modules/song-audio/ios/Saturation.swift (`SaturationKernel.process`) runs `saturate` on every sample.
 * Change one, change the other: nothing compiles or runs the Swift but a device build. It isn't
 * oversampled, so a very hot drive on bright sound can add a little grit above the harmonics.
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

/** One sample through the curve at `gain` (the drive as a gain): slope 1 at silence, rounded off above. */
export function saturateSample(x: number, gain: number): number {
  const b = SATURATION_BIAS;
  const t = Math.tanh(b);
  return (Math.tanh(gain * x + b) - t) / (gain * (1 - t * t));
}

/**
 * Saturates `channels` (each a channel's samples at `rate`) at `driveDb` and returns new ones: each
 * sample through `saturateSample`, then the offset taken away by a one-pole high-pass at `DC_CUT`.
 * Mirrored, step for step, by `SaturationKernel.process` in modules/song-audio/ios/Saturation.swift.
 */
export function saturate(channels: readonly Float32Array[], rate: number, driveDb: number): Float32Array[] {
  const gain = Math.pow(10, driveDb / 20);
  const r = 1 - (2 * Math.PI * DC_CUT) / rate;
  return channels.map((input) => {
    const out = new Float32Array(input.length);
    let lastIn = 0;
    let lastOut = 0;
    for (let i = 0; i < input.length; i++) {
      const y = saturateSample(input[i], gain);
      const cut = y - lastIn + r * lastOut;
      lastIn = y;
      lastOut = cut;
      out[i] = cut;
    }
    return out;
  });
}
