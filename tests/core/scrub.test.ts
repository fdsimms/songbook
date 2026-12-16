import { describe, expect, it } from 'vitest';
import type { Segment } from '../../src/core/loop';
import { GRAIN, GRAIN_EVERY, GRAIN_FADE, grainDue, grainOf } from '../../src/core/scrub';

const whole: Segment[] = [{ clip: 0, at: 0, offset: 0, length: 10 }];

describe('grainOf', () => {
  it('is the stretch of the song from the playhead, as long as a grain', () => {
    const g = grainOf(whole, 2);
    const total = g.reduce((n, s) => n + s.length, 0);
    expect(total).toBeCloseTo(GRAIN, 6);
    expect(g[0].at).toBeCloseTo(2, 6);
    expect(g[g.length - 1].at + g[g.length - 1].length).toBeCloseTo(2 + GRAIN, 6);
  });
  it('plays each piece from the file where the song has reached', () => {
    const g = grainOf([{ clip: 1, at: 1, offset: 5, length: 4 }], 2);
    expect(g[0].clip).toBe(1);
    expect(g[0].offset).toBeCloseTo(6, 6);
  });
  it('ramps in from silence and out to silence', () => {
    const g = grainOf(whole, 2);
    expect(g[0].gainFrom).toBeCloseTo(0, 6);
    expect(g[g.length - 1].gainTo).toBeCloseTo(0, 6);
    expect(g.some((s) => (s.gainFrom ?? 1) > 0.99)).toBe(true);
  });
  it('keeps the level a fade already gave the song', () => {
    const g = grainOf([{ clip: 0, at: 0, offset: 0, length: 10, gainFrom: 0.5, gainTo: 0.5 }], 2);
    const mid = g.find((s) => (s.gainFrom ?? 0) > 0.4);
    expect(mid?.gainFrom).toBeCloseTo(0.5, 6);
  });
  it('is empty where the song is silent', () => {
    expect(grainOf(whole, 20)).toEqual([]);
    expect(grainOf([], 1)).toEqual([]);
  });
  it('cuts a grain that runs past the end of a clip short', () => {
    const g = grainOf(whole, 9.95);
    expect(g.reduce((n, s) => n + s.length, 0)).toBeCloseTo(0.05, 6);
  });
  it('never starts before the beginning', () => {
    expect(grainOf(whole, -1)[0].at).toBe(0);
  });
  it('plays every clip of a song at once', () => {
    const two: Segment[] = [...whole, { clip: 1, at: 0, offset: 0, length: 10 }];
    expect(new Set(grainOf(two, 1).map((s) => s.clip))).toEqual(new Set([0, 1]));
  });
  it('has a ramp no longer than half the grain', () => {
    expect(GRAIN_FADE * 2).toBeLessThan(GRAIN);
  });
});

describe('grainDue', () => {
  it('is due for the first one', () => {
    expect(grainDue(null, 3, 1000)).toBe(true);
  });
  it('waits out the time between grains', () => {
    expect(grainDue({ at: 3, time: 1000 }, 4, 1000 + GRAIN_EVERY * 1000 - 5)).toBe(false);
    expect(grainDue({ at: 3, time: 1000 }, 4, 1000 + GRAIN_EVERY * 1000)).toBe(true);
  });
  it('is not due again for a spot already played', () => {
    expect(grainDue({ at: 3, time: 1000 }, 3, 2000)).toBe(false);
  });
});
