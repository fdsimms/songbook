import { describe, expect, it } from 'vitest';
import { crossedDetent, edgeTicks, steppedOn } from '../../src/core/detents';

describe('crossedDetent', () => {
  it('is true when a value passes a mark, either way', () => {
    expect(crossedDetent(0.4, 0.6, [0.5])).toBe(true);
    expect(crossedDetent(0.6, 0.4, [0.5])).toBe(true);
  });
  it('is true when a value lands on a mark from elsewhere, and false while it stays there', () => {
    expect(crossedDetent(0.4, 0.5, [0.5])).toBe(true);
    expect(crossedDetent(0.5, 0.5, [0.5])).toBe(false);
  });
  it('is false on leaving a mark, since the finger has not passed it yet', () => {
    expect(crossedDetent(0.5, 0.6, [0.5])).toBe(false);
  });
  it('is false while a value stays on one side', () => {
    expect(crossedDetent(0.1, 0.3, [0.5])).toBe(false);
    expect(crossedDetent(0.7, 0.9, [0.5])).toBe(false);
  });
  it('checks every mark', () => {
    expect(crossedDetent(-0.2, 0.2, [-1, 0, 1])).toBe(true);
    expect(crossedDetent(0.2, 0.4, [])).toBe(false);
  });
});

describe('edgeTicks', () => {
  it('ticks on each step while Snap is on', () => {
    expect(edgeTicks(4, 4.5, true, [])).toBe(true);
    expect(edgeTicks(4.5, 4.5, true, [4.5])).toBe(false);
  });
  it('ticks only as the edge meets another section without Snap', () => {
    expect(edgeTicks(4, 4.01, false, [8])).toBe(false);
    expect(edgeTicks(7.99, 8.02, false, [2, 8])).toBe(true);
    expect(edgeTicks(8.02, 8.04, false, [2, 8])).toBe(false);
  });
});

describe('steppedOn', () => {
  it('is true when a snapped value moves to another step', () => {
    expect(steppedOn(0, 0.5)).toBe(true);
  });
  it('is false for the same step or float noise', () => {
    expect(steppedOn(0.5, 0.5)).toBe(false);
    expect(steppedOn(0.5, 0.5 + 1e-9)).toBe(false);
  });
});
