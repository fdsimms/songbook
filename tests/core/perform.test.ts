import { describe, expect, it } from 'vitest';
import { carriedScroll, fitScroll, nudgeScroll, nudgeSize, PERFORM_SIZES, SCROLL_SPEEDS, scrollLabel } from '../../src/core/perform';

describe('nudgeSize', () => {
  it('steps through the sizes and stops at either end', () => {
    expect(nudgeSize(1.4, 1)).toBe(1.7);
    expect(nudgeSize(1.4, -1)).toBe(1.2);
    expect(nudgeSize(PERFORM_SIZES[0], -1)).toBe(PERFORM_SIZES[0]);
    expect(nudgeSize(9, 1)).toBe(PERFORM_SIZES[PERFORM_SIZES.length - 1]);
  });
});

describe('nudgeScroll', () => {
  it('steps from off up to the fastest and back', () => {
    expect(nudgeScroll(0, 1)).toBe(SCROLL_SPEEDS[1]);
    expect(nudgeScroll(SCROLL_SPEEDS[1], -1)).toBe(0);
    expect(nudgeScroll(0, -1)).toBe(0);
    expect(nudgeScroll(60, 1)).toBe(60);
  });

  it('goes to the next step from a fitted speed between two', () => {
    expect(nudgeScroll(12.3, 1)).toBe(15);
    expect(nudgeScroll(12.3, -1)).toBe(10);
  });
});

describe('scrollLabel', () => {
  it('says off, or the nearest step', () => {
    expect(scrollLabel(0)).toBe('Off');
    expect(scrollLabel(6)).toBe('1 of 8');
    expect(scrollLabel(14)).toBe('3 of 8');
  });
});

describe('fitScroll', () => {
  it('gets to the end as the song does', () => {
    expect(fitScroll(2000, 800, 240)).toBe(5);
    expect(fitScroll(2000, 800, 240, 20)).toBeCloseTo(1200 / 220);
  });

  it('is nothing when it all fits or there is no length', () => {
    expect(fitScroll(700, 800, 240)).toBeNull();
    expect(fitScroll(2000, 800, 0)).toBeNull();
    expect(fitScroll(2000, 800, 10, 20)).toBeNull();
  });
});

describe('carriedScroll', () => {
  it('keeps the speed set on the song before, fitted ones too', () => {
    expect(carriedScroll('15')).toBe(15);
    expect(carriedScroll('12.5')).toBe(12.5);
  });
  it('is off for nothing carried or anything that is not a speed', () => {
    for (const raw of [undefined, '', 'fast', '-3', 'NaN', 'Infinity']) expect(carriedScroll(raw), String(raw)).toBe(0);
    expect(carriedScroll('100000')).toBe(SCROLL_SPEEDS[SCROLL_SPEEDS.length - 1] * 4);
  });
});
