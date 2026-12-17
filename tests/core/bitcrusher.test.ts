import { describe, expect, it } from 'vitest';
import { BITCRUSHER_START, BITS_LEAST_CRUSH, BITS_MOST_CRUSH, HOLD_LONGEST, bitDepth, bitsLabel, crush, crushSample, holdSamples, nativeBitcrusher, parseBitcrusher, rateLabel } from '../../src/core/bitcrusher';
import { DEFAULT_EFFECTS, nativeEffects, parseEffects } from '../../src/core/effects';

const off = { on: false, ...BITCRUSHER_START };

describe('the settings', () => {
  it('runs from 16 bits to 3 as Crush goes up', () => {
    expect(bitDepth(0)).toBe(BITS_LEAST_CRUSH);
    expect(bitDepth(1)).toBe(BITS_MOST_CRUSH);
    expect(bitDepth(0.5)).toBeLessThan(bitDepth(0.2));
    expect(bitDepth(-3)).toBe(16);
    expect(bitDepth(9)).toBe(3);
  });

  it('holds every sample at 0 and a lot of them at 1', () => {
    expect(holdSamples(0)).toBe(1);
    expect(holdSamples(1)).toBe(HOLD_LONGEST);
    expect(holdSamples(0.5)).toBeGreaterThan(holdSamples(0.1));
  });

  it('says what each setting comes to on its slider', () => {
    expect(bitsLabel(1)).toBe('3 bits');
    expect(bitsLabel(0)).toBe('16 bits');
    expect(rateLabel(0)).toBe('As recorded');
    expect(rateLabel(1)).toBe('1/24 of the original');
  });

  it('is read from a song file as off unless it says on, within 0 to 1', () => {
    expect(parseBitcrusher(undefined, off)).toEqual(off);
    expect(parseBitcrusher({ on: 'yes', crush: 5, rate: -1, amount: 'x' }, off)).toEqual({ on: false, crush: 1, rate: 0, amount: off.amount });
    expect(parseBitcrusher({ on: true, crush: 0.2, rate: 0.3, amount: 0.4 }, off)).toEqual({ on: true, crush: 0.2, rate: 0.3, amount: 0.4 });
  });

  it('gives the engine whole bits and samples', () => {
    expect(nativeBitcrusher({ on: true, crush: 1, rate: 1, amount: 0.5 })).toEqual({ bitcrusherOn: true, bitcrusherBits: 3, bitcrusherHold: 24, bitcrusherMix: 0.5 });
  });

  it('is in a track as off, and its numbers reach the engine', () => {
    expect(DEFAULT_EFFECTS.bitcrusher.on).toBe(false);
    expect(parseEffects({}).bitcrusher).toEqual(DEFAULT_EFFECTS.bitcrusher);
    const e = { ...DEFAULT_EFFECTS, bitcrusher: { on: true, crush: 1, rate: 0, amount: 1 } };
    expect(nativeEffects(e, 120, 4, 0)).toMatchObject({ bitcrusherOn: true, bitcrusherBits: 3, bitcrusherHold: 1, bitcrusherMix: 1 });
  });
});

describe('crushSample', () => {
  it('rounds to the levels the bits allow', () => {
    // 3 bits: four levels each side of silence, steps of 0.25.
    expect(crushSample(0.3, 3)).toBe(0.25);
    expect(crushSample(0.4, 3)).toBe(0.5);
    expect(crushSample(-0.3, 3)).toBe(-0.25);
    expect(crushSample(0, 3)).toBe(0);
  });

  it('rounds exactly half a step away from silence on both sides', () => {
    expect(crushSample(0.125, 3)).toBe(0.25);
    expect(crushSample(-0.125, 3)).toBe(-0.25);
  });

  it('holds a sample past full scale at full scale', () => {
    expect(crushSample(3, 8)).toBe(1);
    expect(crushSample(-3, 8)).toBe(-1);
  });

  it('is nearly the original at 16 bits', () => {
    expect(Math.abs(crushSample(0.123456, 16) - 0.123456)).toBeLessThan(1 / 32768);
  });
});

describe('crush', () => {
  const ramp = Float32Array.from({ length: 12 }, (_, i) => i / 12);

  it('keeps the length and adds no delay', () => {
    const [out] = crush([ramp], 8, 1, 1);
    expect(out.length).toBe(ramp.length);
    expect(out[0]).toBe(0);
  });

  it('holds each reading for `hold` samples', () => {
    const [out] = crush([ramp], 16, 4, 1);
    expect(out[0]).toBeCloseTo(out[3], 6);
    expect(out[4]).toBeCloseTo(out[7], 6);
    expect(out[4]).not.toBeCloseTo(out[3], 3);
    expect(out[4]).toBeCloseTo(ramp[4], 3);
  });

  it('passes the sound as it was with Amount at 0', () => {
    const [out] = crush([ramp], 3, 8, 0);
    expect(Array.from(out)).toEqual(Array.from(ramp));
  });

  it('blends the crushed and the original by Amount', () => {
    const [wet] = crush([ramp], 3, 1, 1);
    const [half] = crush([ramp], 3, 1, 0.5);
    for (let i = 0; i < ramp.length; i++) expect(half[i]).toBeCloseTo((ramp[i] + wet[i]) / 2, 6);
  });

  it('treats each channel on its own', () => {
    const [a, b] = crush([ramp, ramp.map((x) => -x)], 4, 3, 1);
    for (let i = 0; i < ramp.length; i++) expect(b[i]).toBeCloseTo(-a[i], 6);
  });

  it('leaves the input alone', () => {
    const copy = Float32Array.from(ramp);
    crush([ramp], 3, 5, 1);
    expect(Array.from(ramp)).toEqual(Array.from(copy));
  });

  it('puts steps in a smooth sine, fewer the lower the bits', () => {
    const sine = Float32Array.from({ length: 480 }, (_, i) => 0.8 * Math.sin((2 * Math.PI * 440 * i) / 48000));
    const distinct = (bits: number) => new Set(Array.from(crush([sine], bits, 1, 1)[0], (v) => v.toFixed(6))).size;
    expect(distinct(3)).toBeLessThan(distinct(6));
    expect(distinct(6)).toBeLessThan(distinct(12));
  });
});
