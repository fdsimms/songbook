import { describe, expect, it } from 'vitest';
import { faderAfterDrag, isFaderDrag, mayTick, TICK_GAP_MS } from '../../src/core/faderTouch';

describe('faderAfterDrag', () => {
  it('moves up as the finger moves up, by the fader height', () => {
    expect(faderAfterDrag(0.5, 200, 150, 100)).toBeCloseTo(1);
    expect(faderAfterDrag(0.5, 200, 225, 100)).toBeCloseTo(0.25);
  });
  it('stays between 0 and 1', () => {
    expect(faderAfterDrag(0.9, 200, 0, 100)).toBe(1);
    expect(faderAfterDrag(0.1, 200, 900, 100)).toBe(0);
  });
});

describe('isFaderDrag', () => {
  it('ignores a wobble under the slop', () => {
    expect(isFaderDrag(100, 102)).toBe(false);
    expect(isFaderDrag(100, 97)).toBe(true);
  });
});

describe('mayTick', () => {
  it('lets one tick through per gap', () => {
    expect(mayTick(1000, 1000 + TICK_GAP_MS - 1)).toBe(false);
    expect(mayTick(1000, 1000 + TICK_GAP_MS)).toBe(true);
  });
});
