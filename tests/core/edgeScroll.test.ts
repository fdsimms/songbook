import { describe, expect, it } from 'vitest';
import { edgeScrollStep, scrollToShow } from '../../src/core/edgeScroll';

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

describe('scrollToShow', () => {
  it('leaves what is in view alone', () => {
    expect(scrollToShow(150, 175, 100, 500, 20)).toBe(0);
  });
  it('brings up what is under the bottom, and down what is over the top', () => {
    expect(scrollToShow(480, 505, 100, 500, 20)).toBe(25);
    expect(scrollToShow(90, 115, 100, 500, 20)).toBe(-30);
  });
  it('shows the bottom of what is taller than the room there is', () => {
    expect(scrollToShow(90, 200, 100, 180, 20)).toBe(40);
    // Nearly as tall: down only as far as its bottom allows.
    expect(scrollToShow(110, 160, 100, 180, 20)).toBe(0);
  });
});
