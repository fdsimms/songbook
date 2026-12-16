/**
 * Bitcrusher: the grainy, old-sampler sound of fewer bits and a lower sample rate. On a track, an effect
 * in its chain (src/core/effects.ts).
 *
 * How: every `hold` samples the input is read and rounded to the nearest of the levels that `bits` bits
 * allow (fewer bits, coarser steps, more fizz), and that value is held until the next read (a longer
 * hold, a lower sample rate, more of the aliased, metallic edge). `mix` blends the result with the
 * untouched sound. Nothing is smoothed or filtered on purpose: the harshness is the effect. It adds no
 * delay, so a track with it on starts no earlier than one without.
 *
 * modules/song-audio/ios/Bitcrusher.swift (`BitcrusherKernel.process`) runs `crush` on every sample.
 * Change one, change the other: nothing compiles or runs the Swift but a device build.
 */

/** The bit depth with Crush at 0 (clean enough to be barely heard) and at 1 (coarse). */
export const BITS_LEAST_CRUSH = 16;
export const BITS_MOST_CRUSH = 3;

/** The longest hold, in samples, with Sample rate at its lowest: 2 kHz at 48 kHz. */
export const HOLD_LONGEST = 24;

/** Where the three settings start when Bitcrusher is turned on: clearly crunchy, with some of the clean sound left. */
export const BITCRUSHER_START = { crush: 0.5, rate: 0.25, amount: 0.6 };

export interface Bitcrusher {
  on: boolean;
  /** 0 (16 bits) to 1 (3 bits): how coarsely the level is rounded. */
  crush: number;
  /** 0 (every sample) to 1 (every `HOLD_LONGEST`th): how much the sample rate is lowered. */
  rate: number;
  /** 0 to 1: how much of the crushed sound is heard against the original. */
  amount: number;
}

const unit = (v: unknown, fallback: number) => (typeof v === 'number' && Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : fallback);

/** A bitcrusher as read from a song file: on only when it says so, each setting within 0 to 1. */
export function parseBitcrusher(raw: unknown, fallback: Bitcrusher): Bitcrusher {
  const r = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  return { on: r.on === true, crush: unit(r.crush, fallback.crush), rate: unit(r.rate, fallback.rate), amount: unit(r.amount, fallback.amount) };
}

/** The bit depth for a Crush setting, a whole number from `BITS_LEAST_CRUSH` down to `BITS_MOST_CRUSH`. */
export function bitDepth(crush: number): number {
  const c = Math.min(1, Math.max(0, crush));
  return Math.round(BITS_LEAST_CRUSH - (BITS_LEAST_CRUSH - BITS_MOST_CRUSH) * c);
}

/** How many samples each reading is held for, at a Sample rate setting: 1 (none) up to `HOLD_LONGEST`. */
export function holdSamples(rate: number): number {
  const r = Math.min(1, Math.max(0, rate));
  return 1 + Math.round((HOLD_LONGEST - 1) * r);
}

/** What a Crush setting reads as on its slider: "10 bits". */
export function bitsLabel(crush: number): string {
  return `${bitDepth(crush)} bits`;
}

/** What a Sample rate setting reads as on its slider: "As recorded", or "1/4 of the original" when each reading is held for 4 samples. */
export function rateLabel(rate: number): string {
  const hold = holdSamples(rate);
  return hold === 1 ? 'As recorded' : `1/${hold} of the original`;
}

/** The numbers the engine's bitcrusher unit takes (`BitcrusherUnit.set`). */
export interface NativeBitcrusher {
  bitcrusherOn: boolean;
  bitcrusherBits: number;
  bitcrusherHold: number;
  bitcrusherMix: number;
}

export function nativeBitcrusher(b: Bitcrusher): NativeBitcrusher {
  return { bitcrusherOn: b.on, bitcrusherBits: bitDepth(b.crush), bitcrusherHold: holdSamples(b.rate), bitcrusherMix: Math.round(b.amount * 1000) / 1000 };
}

/** Rounds half away from zero, as Swift's `rounded()` does, so a sample at exactly half a step goes the same way in both. */
function roundAway(v: number): number {
  return Math.sign(v) * Math.round(Math.abs(v));
}

/** One sample rounded to the levels `bits` bits allow (a sample past full scale is held there first). */
export function crushSample(x: number, bits: number): number {
  const levels = Math.pow(2, bits - 1);
  return roundAway(Math.min(1, Math.max(-1, x)) * levels) / levels;
}

/**
 * Crushes `channels` (each a channel's samples) and returns new ones, the same length and not late. Each
 * channel reads its first sample, then every `hold`th after it, rounds it with `crushSample`, and holds
 * it; the result is blended in by `mix`. Mirrored, step for step, by `BitcrusherKernel.process` in
 * modules/song-audio/ios/Bitcrusher.swift.
 */
export function crush(channels: readonly Float32Array[], bits: number, hold: number, mix: number): Float32Array[] {
  return channels.map((input) => {
    const out = new Float32Array(input.length);
    let held = 0;
    let count = 0;
    for (let i = 0; i < input.length; i++) {
      if (count === 0) held = crushSample(input[i], bits);
      count += 1;
      if (count >= hold) count = 0;
      out[i] = input[i] * (1 - mix) + held * mix;
    }
    return out;
  });
}
