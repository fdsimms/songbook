import { describe, expect, it } from 'vitest';
import { heardPosition, outputLag } from '../../src/core/heard';

describe('outputLag', () => {
  const report = { output: 'other' as const, outputLatency: 2 };
  it('is what iOS reports', () => {
    expect(outputLag(report, { extraDelay: {} as never })).toBe(2);
  });
  it('adds the extra set for this output', () => {
    expect(outputLag(report, { extraDelay: { other: 0.25 } as never })).toBe(2.25);
  });
  it('is never negative or NaN', () => {
    expect(outputLag(report, { extraDelay: { other: -5 } as never })).toBe(0);
    expect(outputLag({ ...report, outputLatency: NaN }, { extraDelay: {} as never })).toBe(0);
  });
});

describe('heardPosition', () => {
  it('trails the engine by the lag', () => {
    expect(heardPosition(10, 4, 2, 1)).toBe(8);
  });
  it('waits where playback started until the lag is up', () => {
    expect(heardPosition(5, 4, 2, 1)).toBe(4);
  });
  it('trails by less of the song when playing slower', () => {
    expect(heardPosition(10, 4, 2, 0.5)).toBe(9);
  });
  it('follows the engine through a count-in', () => {
    expect(heardPosition(-1, 0, 2, 1)).toBe(-1);
  });
  it('is the engine position with no lag', () => {
    expect(heardPosition(10, 4, 0, 1)).toBe(10);
  });
});
