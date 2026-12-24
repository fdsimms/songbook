import { describe, expect, it } from 'vitest';
import { levelBars, type LevelBar, LOUD_GRACE, LOUD_HOLD, heardLevel, loudPlaces, startLoudWatch, tooLoud } from '../../src/core/levels';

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

describe('heardLevel', () => {
  it('ignores a loud level in the first moments, the thump of tapping Record', () => {
    const w = startLoudWatch(100);
    expect(heardLevel(w, 1, 100.7).warn).toBe(false);
  });

  it('shows the warning after a loud level, and clears it once things have been quiet for a while', () => {
    let w = startLoudWatch(100);
    const loud = heardLevel(w, 1, 100 + LOUD_GRACE + 1);
    expect(loud.warn).toBe(true);
    w = loud.watch;
    expect(heardLevel(w, 0.2, 100 + LOUD_GRACE + 1 + LOUD_HOLD - 0.1).warn).toBe(true);
    expect(heardLevel(w, 0.2, 100 + LOUD_GRACE + 1 + LOUD_HOLD + 0.1).warn).toBe(false);
  });

  it('keeps the warning up while the loud levels keep coming', () => {
    let w = startLoudWatch(0);
    for (let t = 5; t < 20; t += 1) {
      const r = heardLevel(w, 1, t);
      w = r.watch;
      expect(r.warn).toBe(true);
    }
  });
});

describe('levelBars', () => {
  it('has a bar for each tenth of a second, as loud as that tenth got', () => {
    let bars = levelBars([], 0.02, 0.2, 5);
    bars = levelBars(bars, 0.07, 0.5, 5);
    bars = levelBars(bars, 0.09, 0.1, 5);
    bars = levelBars(bars, 0.12, 0.3, 5);
    expect(bars).toEqual([{ tenth: 0, level: 0.5 }, { tenth: 1, level: 0.3 }]);
  });
  it('keeps the newest that fit', () => {
    const bars = [0.05, 0.15, 0.25, 0.35].reduce((was, at) => levelBars(was, at, at, 3), [] as LevelBar[]);
    expect(bars.map((b) => b.tenth)).toEqual([1, 2, 3]);
  });
  it('starts over when another recording starts', () => {
    expect(levelBars([{ tenth: 40, level: 0.5 }], 0, 0.1, 5)).toEqual([{ tenth: 0, level: 0.1 }]);
  });
});
