import { describe, expect, it } from 'vitest';
import { edgeScrollStep } from '../../src/core/edgeScroll';

describe('edgeScrollStep', () => {
  it('does not scroll away from the edges', () => {
    expect(edgeScrollStep(300, 100, 500, 60, 12)).toBe(0);
  });

  it('scrolls up near the top and down near the bottom', () => {
    expect(edgeScrollStep(130, 100, 500, 60, 12)).toBeLessThan(0);
    expect(edgeScrollStep(470, 100, 500, 60, 12)).toBeGreaterThan(0);
  });

  it('is faster the nearer the edge, and tops out at the edge', () => {
    expect(Math.abs(edgeScrollStep(110, 100, 500, 60, 12))).toBeGreaterThan(Math.abs(edgeScrollStep(150, 100, 500, 60, 12)));
    expect(edgeScrollStep(100, 100, 500, 60, 12)).toBe(-12);
    expect(edgeScrollStep(40, 100, 500, 60, 12)).toBe(-12);
    expect(edgeScrollStep(900, 100, 500, 60, 12)).toBe(12);
  });

  it('does not scroll a list too short to have two edges', () => {
    expect(edgeScrollStep(110, 100, 150, 60, 12)).toBe(0);
  });
});
