import { describe, expect, it } from 'vitest';
import { isAcross, MAX_STEPS, STEP_PX, stepsFor, stepsLabel } from '../../src/core/swipeTranspose';

describe('swipe to transpose', () => {
  it('moves a half step per STEP_PX, toward zero', () => {
    expect(stepsFor(0)).toBe(0);
    expect(stepsFor(STEP_PX - 1)).toBe(0);
    expect(stepsFor(STEP_PX)).toBe(1);
    expect(stepsFor(STEP_PX * 2.9)).toBe(2);
    expect(stepsFor(-STEP_PX * 2.9)).toBe(-2);
  });
  it('is zero again after sliding back', () => {
    expect(stepsFor(STEP_PX * 3)).toBe(3);
    expect(stepsFor(STEP_PX * 3 - STEP_PX * 3)).toBe(0);
    expect(Object.is(stepsFor(-5), 0)).toBe(true);
  });
  it('stops at an octave', () => {
    expect(stepsFor(STEP_PX * 40)).toBe(MAX_STEPS);
    expect(stepsFor(-STEP_PX * 40)).toBe(-MAX_STEPS);
  });
  it('tells a swipe from a scroll', () => {
    expect(isAcross(10, 3)).toBe(true);
    expect(isAcross(3, 10)).toBe(false);
  });
  it('labels the badge', () => {
    expect(stepsLabel(0)).toBe('');
    expect(stepsLabel(2)).toBe('+2');
    expect(stepsLabel(-3)).toBe('\u22123');
  });
});
