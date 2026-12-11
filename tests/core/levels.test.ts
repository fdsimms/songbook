import { describe, expect, it } from 'vitest';
import { loudPlaces, tooLoud } from '../../src/core/levels';

describe('tooLoud', () => {
  it('is a level at or just under full scale', () => {
    expect(tooLoud(1)).toBe(true);
    expect(tooLoud(0.995)).toBe(true);
    expect(tooLoud(0.9)).toBe(false);
  });
});

describe('loudPlaces', () => {
  it('finds each run of loud buckets once, joining runs close together', () => {
    const peaks = [0.2, 1, 1, 0.3, 0.99, 0.2, 0.2, 0.2, 0.2, 0.2, 0.2, 0.2, 0.2, 0.2, 0.2, 0.2, 0.2, 0.2, 0.2, 0.2, 0.2, 0.2, 0.2, 0.2, 0.2, 0.2, 1];
    expect(loudPlaces(peaks, 0.05)).toEqual([0.05, 1.3]);
    expect(loudPlaces([0.5, 0.4], 0.05)).toEqual([]);
  });
});
