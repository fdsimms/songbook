import type { DeEssAt } from './types';

/**
 * The de-esser: turns down the sharp "s", "sh" and "t" sounds in a track the moment they happen and
 * leaves the rest alone. What a setting means (`deEssSettings`) and how it sounds (`deEss`) are here;
 * modules/song-audio/ios/DeEsser.swift runs the same steps live in a track's chain, between compression
 * and distortion. Change one, change the other: nothing compiles or runs the Swift but a device build.
 *
 * How: the track's highs above `frequency` are split off (a 12 dB per octave high-pass). Two followers
 * track how loud the whole track and its highs are. When the highs come within `threshold` dB of the
 * whole (an s is nearly all highs; a sung vowel's highs are far below it), the highs are turned down by
 * how far past that they are, softened by `ratio`, and never by more than `range` dB. The result is the
 * track less the part of its highs taken away, so with nothing to turn down it's the track exactly.
 */

/** Where the s sounds can be said to be, in Hz. */
export const DE_ESS_AT: readonly DeEssAt[] = [4000, 6000, 8000];

export const DE_ESS_HINT: Record<DeEssAt, string> = {
  4000: 'Around 4 kHz. For a deep voice, or "sh" sounds.',
  6000: 'Around 6 kHz. Where most voices hiss. Start here.',
  8000: 'Around 8 kHz. For a high voice, or a bright cymbal.',
};

/** The numbers the engine's de-esser takes. */
export interface DeEssSettings {
  /** Where the highs it turns down start, in Hz. */
  frequency: number;
  /** How close, in dB, the highs may come to the whole track before they're turned down. */
  threshold: number;
  /** The most the highs are turned down, in dB. */
  range: number;
  /** How gently: each dB past the threshold turns the highs down by 1 − 1/ratio dB. */
  ratio: number;
  /** Seconds the followers take to rise to a new sound and to fall away after it. */
  attack: number;
  release: number;
}

/** Quieter than this the track is taken to be silent (room hiss), and nothing is turned down, in dB under full scale. */
export const DE_ESS_FLOOR = -60;

/** A gentle amount turns an s down about 3 dB at most; a strong one up to 10. */
export function deEssSettings(amount: number, at: DeEssAt): DeEssSettings {
  const a = Math.min(1, Math.max(0, amount));
  return {
    frequency: at,
    threshold: Math.round((-6 - 9 * a) * 10) / 10,
    range: Math.round((3 + 7 * a) * 10) / 10,
    ratio: 4,
    attack: 0.001,
    release: 0.06,
  };
}

/** One high-pass section's coefficients (RBJ's cookbook, Butterworth), normalized so a0 is 1. */
export function highPass(frequency: number, rate: number): { b0: number; b1: number; b2: number; a1: number; a2: number } {
  const f = Math.min(frequency, rate * 0.45);
  const w = (2 * Math.PI * f) / rate;
  const cos = Math.cos(w);
  const alpha = Math.sin(w) / (2 * Math.SQRT1_2);
  const a0 = 1 + alpha;
  return { b0: (1 + cos) / 2 / a0, b1: -(1 + cos) / a0, b2: (1 + cos) / 2 / a0, a1: (-2 * cos) / a0, a2: (1 - alpha) / a0 };
}

/**
 * De-esses `channels` (each a channel's samples at `rate`, all the same length) and returns new ones.
 * The channels share one detector, so a stereo track's image doesn't move. Mirrored, step for step, by
 * `DeEsserKernel.process` in modules/song-audio/ios/DeEsser.swift.
 */
export function deEss(channels: readonly Float32Array[], rate: number, s: DeEssSettings): Float32Array[] {
  const n = channels[0]?.length ?? 0;
  const out = channels.map(() => new Float32Array(n));
  const c = highPass(s.frequency, rate);
  const state = channels.map(() => ({ x1: 0, x2: 0, y1: 0, y2: 0 }));
  const rise = Math.exp(-1 / (s.attack * rate));
  const fall = Math.exp(-1 / (s.release * rate));
  const floor = Math.pow(10, DE_ESS_FLOOR / 20);
  const slope = 1 - 1 / s.ratio;
  let whole = 0;
  let highs = 0;
  let gain = 1;
  const high = new Float64Array(channels.length);
  for (let i = 0; i < n; i++) {
    let peakWhole = 0;
    let peakHigh = 0;
    for (let ch = 0; ch < channels.length; ch++) {
      const x = channels[ch][i];
      const st = state[ch];
      const y = c.b0 * x + c.b1 * st.x1 + c.b2 * st.x2 - c.a1 * st.y1 - c.a2 * st.y2;
      st.x2 = st.x1;
      st.x1 = x;
      st.y2 = st.y1;
      st.y1 = y;
      high[ch] = y;
      peakWhole = Math.max(peakWhole, Math.abs(x));
      peakHigh = Math.max(peakHigh, Math.abs(y));
    }
    whole = peakWhole > whole ? rise * whole + (1 - rise) * peakWhole : fall * whole + (1 - fall) * peakWhole;
    highs = peakHigh > highs ? rise * highs + (1 - rise) * peakHigh : fall * highs + (1 - fall) * peakHigh;
    let target = 1;
    if (whole > floor && highs > 0) {
      const over = 20 * Math.log10(highs / whole) - s.threshold;
      if (over > 0) target = Math.pow(10, -Math.min(s.range, over * slope) / 20);
    }
    // Down as quickly as the followers rise, back up as slowly as they fall, so it doesn't flutter.
    gain = target < gain ? rise * gain + (1 - rise) * target : fall * gain + (1 - fall) * target;
    for (let ch = 0; ch < channels.length; ch++) out[ch][i] = channels[ch][i] - (1 - gain) * high[ch];
  }
  return out;
}
