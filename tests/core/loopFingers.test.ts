import { describe, expect, it } from 'vitest';
import { createHold, HOLD_MS, holdEnd, holdMove, holdStart, holdTick, snapToBar } from '../../src/core/loopFingers';

const two = (ax = 100, bx = 140) => [
  { x: ax, y: 50 },
  { x: bx, y: 50 },
];

describe('holding two fingers', () => {
  it('arms once both have stayed still for the hold', () => {
    const s = createHold();
    expect(holdStart(s, two(), 0)).toBe('waiting');
    expect(holdMove(s, two(103, 141), 100)).toBe('waiting');
    expect(holdMove(s, two(103, 141), HOLD_MS)).toBe('armed');
  });

  it('arms by the clock when nothing moves', () => {
    const s = createHold();
    holdStart(s, two(), 0);
    expect(holdTick(s, HOLD_MS - 1)).toBe('waiting');
    expect(holdTick(s, HOLD_MS)).toBe('armed');
  });

  it('is a pinch when a finger moves before the hold is up, and stays one', () => {
    const s = createHold();
    holdStart(s, two(), 0);
    expect(holdMove(s, two(100, 190), 100)).toBe('zoom');
    expect(holdMove(s, two(100, 140), HOLD_MS + 100)).toBe('zoom');
    expect(holdTick(s, HOLD_MS + 100)).toBe('zoom');
  });

  it('keeps following the fingers once armed, however far they go', () => {
    const s = createHold();
    holdStart(s, two(), 0);
    holdTick(s, HOLD_MS);
    expect(holdMove(s, two(40, 300), HOLD_MS + 50)).toBe('armed');
  });

  it('ignores a third finger as part of this gesture', () => {
    const s = createHold();
    holdStart(s, two(), 0);
    expect(holdStart(s, [...two(), { x: 200, y: 50 }], 20)).toBe('zoom');
  });

  it('starts over when the fingers lift, and says what it was', () => {
    const s = createHold();
    holdStart(s, two(), 0);
    holdTick(s, HOLD_MS);
    expect(holdEnd(s, 1)).toBe('armed');
    expect(s.phase).toBe('idle');
    expect(holdStart(s, two(), 1000)).toBe('waiting');
  });

  it('does not start from one finger', () => {
    const s = createHold();
    expect(holdStart(s, [{ x: 1, y: 1 }], 0)).toBe('idle');
  });
});

describe('snapToBar', () => {
  it('rounds to the nearest bar line', () => {
    // 120 bpm in 4/4: a bar is 2 seconds.
    expect(snapToBar(2.9, { bpm: 120, beatsPerBar: 4 }, (t) => t)).toBe(2);
    expect(snapToBar(3.1, { bpm: 120, beatsPerBar: 4 }, (t) => t)).toBe(4);
    expect(snapToBar(0.4, { bpm: 120, beatsPerBar: 4 }, (t) => t)).toBe(0);
    // Bar 1 at 0.5 s: the bar lines are at 0.5, 2.5, 4.5...
    expect(snapToBar(2.9, { bpm: 120, beatsPerBar: 4, barOne: 0.5 }, (t) => t)).toBe(2.5);
  });

  it('falls back without a tempo', () => {
    expect(snapToBar(2.9, { bpm: null, beatsPerBar: 4 }, (t) => Math.round(t))).toBe(3);
  });
});
