/**
 * Measuring how loud a mix is, the way streaming services do (ITU-R BS.1770, in LUFS). The engine
 * (modules/song-audio `measure`, `export`) runs the mix through the two K-weighting filters worked out
 * here and hands back the mean square of every 100 ms, summed over the channels; the gating and the
 * figure itself are worked out here.
 */

/** One biquad's coefficients, normalized so a0 is 1. */
export interface Biquad {
  b0: number;
  b1: number;
  b2: number;
  a1: number;
  a2: number;
}

/** Seconds each mean square the engine reports covers. Four of them make one 400 ms gating block. */
export const SUB_BLOCK = 0.1;

/**
 * BS.1770's K-weighting at `rate`: a high shelf (about +4 dB above 1.5 kHz, roughly how the head
 * colors sound) and then a high-pass that ignores the lowest rumble. The standard gives them at 48 kHz;
 * these are the same filters worked out for any rate.
 */
export function kWeighting(rate: number): [Biquad, Biquad] {
  // The shelf.
  const g = 3.999843853973347;
  const q1 = 0.7071752369554196;
  const f1 = 1681.974450955533;
  let k = Math.tan((Math.PI * f1) / rate);
  const vh = Math.pow(10, g / 20);
  const vb = Math.pow(vh, 0.4996667741545416);
  let a0 = 1 + k / q1 + k * k;
  const shelf: Biquad = {
    b0: (vh + (vb * k) / q1 + k * k) / a0,
    b1: (2 * (k * k - vh)) / a0,
    b2: (vh - (vb * k) / q1 + k * k) / a0,
    a1: (2 * (k * k - 1)) / a0,
    a2: (1 - k / q1 + k * k) / a0,
  };
  // The high-pass.
  const q2 = 0.5003270373238773;
  const f2 = 38.13547087602444;
  k = Math.tan((Math.PI * f2) / rate);
  a0 = 1 + k / q2 + k * k;
  const highPass: Biquad = { b0: 1, b1: -2, b2: 1, a1: (2 * (k * k - 1)) / a0, a2: (1 - k / q2 + k * k) / a0 };
  return [shelf, highPass];
}

/** The two filters as the engine takes them: b0, b1, b2, a1, a2 of the shelf, then of the high-pass. */
export function kWeightingList(rate: number): number[] {
  return kWeighting(rate).flatMap((f) => [f.b0, f.b1, f.b2, f.a1, f.a2]);
}

/** Blocks quieter than this are silence and don't count at all. */
const ABSOLUTE_GATE = -70;
/** Blocks this far under the average of the rest don't count either, so quiet stretches don't pull it down. */
const RELATIVE_GATE = 10;

const lufsOf = (meanSquare: number) => -0.691 + 10 * Math.log10(meanSquare);

/**
 * A mix's integrated loudness in LUFS from its 100 ms mean squares (`subBlocks`, summed over channels):
 * 400 ms blocks every 100 ms, gated at -70 LUFS and then 10 LU under the average. -Infinity when it's
 * silent or shorter than one block.
 */
export function integratedLoudness(subBlocks: readonly number[]): number {
  const blocks: number[] = [];
  for (let i = 0; i + 4 <= subBlocks.length; i++) {
    blocks.push((subBlocks[i] + subBlocks[i + 1] + subBlocks[i + 2] + subBlocks[i + 3]) / 4);
  }
  const loud = blocks.filter((z) => z > 0 && lufsOf(z) > ABSOLUTE_GATE);
  if (loud.length === 0) return -Infinity;
  const gate = lufsOf(loud.reduce((a, b) => a + b, 0) / loud.length) - RELATIVE_GATE;
  const kept = loud.filter((z) => lufsOf(z) > gate);
  return lufsOf(kept.reduce((a, b) => a + b, 0) / kept.length);
}

/** A level as decibels: 1 is 0 dB. -Infinity for silence. */
export function toDb(linear: number): number {
  return linear > 0 ? 20 * Math.log10(linear) : -Infinity;
}

export function fromDb(db: number): number {
  return Math.pow(10, db / 20);
}

// ==== True peak ====

/** How many times over the engine resamples a mix to find the peaks between its samples (BS.1770's 4x). */
export const OVERSAMPLE = 4;
/** Taps in each of the filter's four phases. */
export const TAPS_PER_PHASE = 12;

/** The zeroth-order modified Bessel function, for the Kaiser window. */
function bessel0(x: number): number {
  let sum = 1;
  let term = 1;
  for (let k = 1; k < 30; k++) {
    term *= (x / (2 * k)) * (x / (2 * k));
    sum += term;
  }
  return sum;
}

/**
 * The filter that finds the peaks between samples: a Kaiser-windowed sinc low-pass at the original
 * rate's Nyquist, split into `OVERSAMPLE` phases of `TAPS_PER_PHASE` taps, phase by phase (phase p's
 * taps run from the newest sample back). Running each phase over the samples gives the signal at p/4 of
 * the way between two of them; the loudest of all of those is the true peak. Each phase is scaled to
 * pass a steady level unchanged.
 */
export function truePeakFilter(): number[] {
  const n = OVERSAMPLE * TAPS_PER_PHASE;
  const beta = 6;
  const middle = (n - 1) / 2;
  const h: number[] = [];
  for (let i = 0; i < n; i++) {
    const t = (i - middle) / OVERSAMPLE;
    const sinc = t === 0 ? 1 : Math.sin(Math.PI * t) / (Math.PI * t);
    const r = (i - middle) / middle;
    h.push(sinc * (bessel0(beta * Math.sqrt(Math.max(0, 1 - r * r))) / bessel0(beta)));
  }
  const out: number[] = [];
  for (let p = 0; p < OVERSAMPLE; p++) {
    const taps: number[] = [];
    for (let k = 0; k < TAPS_PER_PHASE; k++) taps.push(h[p + OVERSAMPLE * k]);
    const sum = taps.reduce((a, b) => a + b, 0);
    out.push(...taps.map((v) => v / sum));
  }
  return out;
}

/** A level in dB as the screens show it, to one decimal with a real minus sign ("−14.0"). */
export function dbLabel(db: number): string {
  const v = Math.round(db * 10) / 10;
  return (v < 0 ? '−' : '') + Math.abs(v).toFixed(1);
}
