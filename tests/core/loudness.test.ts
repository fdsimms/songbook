import { describe, expect, it } from 'vitest';
import { fromDb, integratedLoudness, kWeighting, kWeightingList, SUB_BLOCK, toDb, type Biquad } from '../../src/core/loudness';

const RATE = 48000;

/** Runs `x` through the filters in order, as the engine does. */
function filter(x: Float64Array, filters: Biquad[]): Float64Array {
  let out = x;
  for (const f of filters) {
    const y = new Float64Array(out.length);
    let x1 = 0;
    let x2 = 0;
    let y1 = 0;
    let y2 = 0;
    for (let i = 0; i < out.length; i++) {
      const x0 = out[i];
      const y0 = f.b0 * x0 + f.b1 * x1 + f.b2 * x2 - f.a1 * y1 - f.a2 * y2;
      x2 = x1;
      x1 = x0;
      y2 = y1;
      y1 = y0;
      y[i] = y0;
    }
    out = y;
  }
  return out;
}

/** The 100 ms mean squares of a stereo signal with the same thing in both channels, as the engine reports them. */
function subBlocks(channel: Float64Array): number[] {
  const weighted = filter(channel, kWeighting(RATE));
  const per = Math.round(RATE * SUB_BLOCK);
  const out: number[] = [];
  for (let start = 0; start + per <= weighted.length; start += per) {
    let sum = 0;
    for (let i = start; i < start + per; i++) sum += weighted[i] * weighted[i];
    out.push((2 * sum) / per);
  }
  return out;
}

function sine(hz: number, peakDb: number, seconds: number): Float64Array {
  const a = fromDb(peakDb);
  const x = new Float64Array(Math.round(seconds * RATE));
  for (let i = 0; i < x.length; i++) x[i] = a * Math.sin((2 * Math.PI * hz * i) / RATE);
  return x;
}

/** Sub-blocks of steady sound at `lufs`, `seconds` long. */
const steady = (lufs: number, seconds: number) => Array.from({ length: Math.round(seconds / SUB_BLOCK) }, () => Math.pow(10, (lufs + 0.691) / 10));

describe('kWeighting', () => {
  it('matches the coefficients BS.1770 gives at 48 kHz', () => {
    const [shelf, highPass] = kWeighting(48000);
    expect(shelf.b0).toBeCloseTo(1.53512485958697, 9);
    expect(shelf.b1).toBeCloseTo(-2.69169618940638, 9);
    expect(shelf.b2).toBeCloseTo(1.19839281085285, 9);
    expect(shelf.a1).toBeCloseTo(-1.69065929318241, 9);
    expect(shelf.a2).toBeCloseTo(0.73248077421585, 9);
    expect(highPass.a1).toBeCloseTo(-1.99004745483398, 9);
    expect(highPass.a2).toBeCloseTo(0.99007225036621, 9);
  });

  it('lists them shelf first, as the engine takes them', () => {
    expect(kWeightingList(48000)).toHaveLength(10);
    expect(kWeightingList(48000)[0]).toBeCloseTo(1.535, 3);
    expect(kWeightingList(48000)[5]).toBe(1);
  });
});

describe('integratedLoudness', () => {
  it('reads a stereo 1 kHz sine at -23 dBFS as -23 LUFS (EBU Tech 3341, case 1)', () => {
    expect(integratedLoudness(subBlocks(sine(1000, -23, 5)))).toBeCloseTo(-23, 1);
  });

  it('reads a sine 10 dB louder as 10 LU louder', () => {
    expect(integratedLoudness(subBlocks(sine(1000, -13, 5)))).toBeCloseTo(-13, 1);
  });

  it('leaves out stretches far quieter than the rest (the relative gate, Tech 3341 case 3)', () => {
    expect(integratedLoudness([...steady(-36, 10), ...steady(-23, 60), ...steady(-36, 10)])).toBeCloseTo(-23, 1);
  });

  it('leaves out silence (the absolute gate)', () => {
    // Only the three blocks that straddle the change pull it down at all.
    expect(Math.abs(integratedLoudness([...steady(-80, 10), ...steady(-20, 10)]) + 20)).toBeLessThan(0.1);
  });

  it('is -Infinity for silence, or less than one 400 ms block', () => {
    expect(integratedLoudness([])).toBe(-Infinity);
    expect(integratedLoudness([0, 0, 0, 0, 0])).toBe(-Infinity);
    expect(integratedLoudness(steady(-20, 0.3))).toBe(-Infinity);
  });
});

describe('toDb and fromDb', () => {
  it('turn levels into decibels and back', () => {
    expect(toDb(1)).toBe(0);
    expect(toDb(0.5)).toBeCloseTo(-6.02, 2);
    expect(toDb(0)).toBe(-Infinity);
    expect(fromDb(-6.0206)).toBeCloseTo(0.5, 4);
  });
});
