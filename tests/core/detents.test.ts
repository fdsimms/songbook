import { describe, expect, it } from 'vitest';
import { crossedDetent, steppedOn } from '../../src/core/detents';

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

describe('steppedOn', () => {
  it('is true when a snapped value moves to another step', () => {
    expect(steppedOn(0, 0.5)).toBe(true);
  });
  it('is false for the same step or float noise', () => {
    expect(steppedOn(0.5, 0.5)).toBe(false);
    expect(steppedOn(0.5, 0.5 + 1e-9)).toBe(false);
  });
});
