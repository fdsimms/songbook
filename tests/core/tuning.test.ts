import { describe, expect, it } from 'vitest';
import { STANDARD_TUNING, TUNING_PRESETS, isStandardTuning, noteName, nudgeString, presetOf, storedTuning, tuningLabel, tuningName, tuningNotes, tuningOf, uniformShift } from '../../src/core/tuning';

describe('tuning', () => {
  it('reads anything that is not six notes as standard', () => {
    expect(tuningOf(undefined)).toEqual(STANDARD_TUNING);
    expect(tuningOf([1, 2, 3])).toEqual(STANDARD_TUNING);
    expect(tuningOf('D A D G B E')).toEqual(STANDARD_TUNING);
    expect(tuningOf([2, 9, 2, 7, 11, NaN])).toEqual(STANDARD_TUNING);
    expect(tuningOf([14, 9, 2, 7, 11, -8])).toEqual([2, 9, 2, 7, 11, 4]);
  });

  it('stores nothing for standard', () => {
    expect(storedTuning(undefined)).toBeUndefined();
    expect(storedTuning(STANDARD_TUNING)).toBeUndefined();
    expect(storedTuning([2, 9, 2, 7, 11, 4])).toEqual([2, 9, 2, 7, 11, 4]);
    expect(isStandardTuning([2, 9, 2, 7, 11, 4])).toBe(false);
  });

  it('names the presets and spells out any other tuning', () => {
    expect(tuningName(undefined)).toBe('Standard');
    expect(tuningName([2, 9, 2, 7, 11, 4])).toBe('Drop D');
    expect(tuningNotes([2, 9, 2, 7, 9, 2])).toBe('D A D G A D');
    expect(tuningNotes([3, 8, 1, 6, 10, 3])).toBe('Eb Ab Db Gb Bb Eb');
    expect(presetOf([2, 9, 2, 6, 11, 4])).toBeNull();
    expect(tuningName([2, 9, 2, 6, 11, 4])).toBe('D A D F# B E');
  });

  it('words each tuning for a badge', () => {
    expect(tuningLabel([2, 9, 2, 7, 11, 4])).toBe('Drop D tuning');
    expect(tuningLabel([3, 8, 1, 6, 10, 3])).toBe('Tuned a half step down');
    expect(tuningLabel([2, 9, 2, 6, 11, 4])).toBe('Tuned D A D F# B E');
  });

  it('moves one string a half step and wraps around the octave', () => {
    expect(nudgeString(STANDARD_TUNING, 0, -2)).toEqual([2, 9, 2, 7, 11, 4]);
    expect(nudgeString(STANDARD_TUNING, 4, 1)).toEqual([4, 9, 2, 7, 0, 4]);
    expect(nudgeString(STANDARD_TUNING, 0, -5)).toEqual([11, 9, 2, 7, 11, 4]);
    expect(nudgeString(STANDARD_TUNING, 9, 1)).toEqual(STANDARD_TUNING);
  });

  it('finds the tunings that move every string the same amount', () => {
    expect(uniformShift(STANDARD_TUNING)).toBe(0);
    expect(uniformShift([3, 8, 1, 6, 10, 3])).toBe(-1);
    expect(uniformShift([0, 5, 10, 3, 7, 0])).toBe(-4);
    expect(uniformShift([2, 9, 2, 7, 11, 4])).toBeNull();
  });

  it('names every pitch', () => {
    expect([0, 1, 11, 12, -1].map((n) => noteName(n))).toEqual(['C', 'C#', 'B', 'C', 'B']);
    expect(noteName(1, true)).toBe('Db');
    expect(TUNING_PRESETS.every((p) => p.tuning.length === 6)).toBe(true);
  });
});
