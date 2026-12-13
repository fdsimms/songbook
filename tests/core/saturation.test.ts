import { describe, expect, it } from 'vitest';
import { nativeSaturation, parseSaturation, saturate, saturateSample, saturationDrive } from '../../src/core/saturation';

const RATE = 44100;

function sine(hz: number, level: number, seconds = 1): Float32Array {
  const out = new Float32Array(Math.round(RATE * seconds));
  for (let i = 0; i < out.length; i++) out[i] = level * Math.sin((2 * Math.PI * hz * i) / RATE);
  return out;
}

/** How loud the `hz` component of `x` is, by correlating with a sine and cosine over whole cycles. */
function partial(x: Float32Array, hz: number, from = RATE / 2): number {
  let s = 0;
  let c = 0;
  const n = x.length - from;
  for (let i = from; i < x.length; i++) {
    s += x[i] * Math.sin((2 * Math.PI * hz * i) / RATE);
    c += x[i] * Math.cos((2 * Math.PI * hz * i) / RATE);
  }
  return (2 * Math.hypot(s, c)) / n;
}

const peak = (x: Float32Array, from = RATE / 2) => x.subarray(from).reduce((m, v) => Math.max(m, Math.abs(v)), 0);

describe('saturationDrive', () => {
  it('goes from -6 dB at no amount to 18 dB at full', () => {
    expect(saturationDrive(0)).toBe(-6);
    expect(saturationDrive(0.5)).toBe(6);
    expect(saturationDrive(1)).toBe(18);
    expect(saturationDrive(2)).toBe(18);
  });
});

describe('nativeSaturation and parseSaturation', () => {
  it('gives the engine its switch and drive', () => {
    expect(nativeSaturation({ on: true, amount: 0.5 })).toEqual({ saturationOn: true, saturationDrive: 6 });
    expect(nativeSaturation({ on: false, amount: 0.5 }).saturationOn).toBe(false);
  });

  it('reads a saved saturation, falling back for what is missing or out of range', () => {
    const fallback = { on: false, amount: 0.4 };
    expect(parseSaturation(undefined, fallback)).toEqual(fallback);
    expect(parseSaturation({ on: true, amount: 3 }, fallback)).toEqual({ on: true, amount: 1 });
    expect(parseSaturation({ on: 'yes', amount: 'x' }, fallback)).toEqual({ on: false, amount: 0.4 });
  });
});

describe('saturateSample', () => {
  it('leaves silence silent and quiet sound as loud as it was', () => {
    for (const gain of [0.5, 2, 8]) {
      expect(saturateSample(0, gain)).toBeCloseTo(0, 12);
      expect(saturateSample(0.0001, gain) / 0.0001).toBeCloseTo(1, 3);
    }
  });

  it('rounds off loud moments, more with more drive', () => {
    const soft = Math.abs(saturateSample(0.5, 1));
    const hard = Math.abs(saturateSample(0.5, 4));
    expect(soft).toBeLessThan(0.5);
    expect(hard).toBeLessThan(soft);
  });

  it('never goes past what the curve can reach, however hot', () => {
    for (const x of [1, 4, 100, -1, -100]) expect(Math.abs(saturateSample(x, 1))).toBeLessThan(2.1);
  });
});

describe('saturate', () => {
  it('keeps a quiet sine as it was', () => {
    const quiet = sine(220, 0.01);
    const [out] = saturate([quiet], RATE, 18);
    expect(partial(out, 220)).toBeCloseTo(0.01, 3);
  });

  it('takes the edge off loud peaks', () => {
    const loud = sine(220, 0.7);
    const [gentle] = saturate([loud], RATE, 0);
    const [hot] = saturate([loud], RATE, 12);
    expect(peak(gentle)).toBeLessThan(0.7);
    expect(peak(hot)).toBeLessThan(peak(gentle));
  });

  it('adds harmonics, the octave above among them', () => {
    const loud = sine(220, 0.5);
    const [out] = saturate([loud], RATE, 12);
    expect(partial(loud, 440)).toBeLessThan(0.001);
    expect(partial(out, 440)).toBeGreaterThan(0.005);
    expect(partial(out, 660)).toBeGreaterThan(0.005);
  });

  it('leaves no offset from the lopsided curve', () => {
    const [out] = saturate([sine(220, 0.8)], RATE, 18);
    const tail = out.subarray(RATE / 2);
    const mean = tail.reduce((s, v) => s + v, 0) / tail.length;
    expect(Math.abs(mean)).toBeLessThan(0.002);
  });

  it('saturates each channel on its own', () => {
    const left = sine(220, 0.6);
    const right = new Float32Array(left.length);
    const [l, r] = saturate([left, right], RATE, 6);
    expect(peak(l)).toBeGreaterThan(0.3);
    expect(peak(r)).toBe(0);
  });
});
