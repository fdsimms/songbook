import { describe, expect, it } from 'vitest';
import { faderAfterDrag, faderAfterSlide, isFaderDrag, KNOB_TRAVEL, knobAfterDrag, knobAngle, knobArc, mayTick, TICK_GAP_MS } from '../../src/core/faderTouch';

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

describe('faderAfterSlide', () => {
  it('goes up as the finger moves right, by the fader width', () => {
    expect(faderAfterSlide(0.5, 100, 125, 100)).toBeCloseTo(0.75);
    expect(faderAfterSlide(0.5, 100, 0, 100)).toBe(0);
  });
});

describe('a knob', () => {
  it('turns up for a drag up or to the right, and down for the other two', () => {
    expect(knobAfterDrag(0.5, 0, -KNOB_TRAVEL / 4)).toBeCloseTo(0.75);
    expect(knobAfterDrag(0.5, KNOB_TRAVEL / 4, 0)).toBeCloseTo(0.75);
    expect(knobAfterDrag(0.5, 0, KNOB_TRAVEL)).toBe(0);
    expect(knobAfterDrag(0.5, -KNOB_TRAVEL, 0)).toBe(0);
  });
  it('points straight up in the middle', () => {
    expect(knobAngle(0)).toBe(-135);
    expect(knobAngle(0.5)).toBe(0);
    expect(knobAngle(1)).toBe(135);
  });
  it('draws the arc from the first to the second, whichever is lower, and nothing between two the same', () => {
    expect(knobArc(0.5, 0.75, 10, 12)).toBe('M12.00 2.00 A10 10 0 0 1 21.24 8.17');
    expect(knobArc(0.75, 0.5, 10, 12)).toBe(knobArc(0.5, 0.75, 10, 12));
    expect(knobArc(0, 1, 10, 12)).toContain('0 1 1');
    expect(knobArc(0.5, 0.5, 10, 12)).toBe('');
  });
});
