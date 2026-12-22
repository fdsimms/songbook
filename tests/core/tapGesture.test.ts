import { describe, expect, it } from 'vitest';
import { createTapState, touchCancel, touchEnd, touchMove, touchStart, type Touch } from '../../src/core/tapGesture';

const a: Touch = { id: 1, x: 100, y: 100 };
const b: Touch = { id: 2, x: 200, y: 100 };
const c: Touch = { id: 3, x: 150, y: 200 };

/** Fingers landing at the given times, lifting at `lift`. */
function tap(fingers: Touch[], lands: number[], lift: number) {
  const s = createTapState();
  fingers.forEach((_f, i) => touchStart(s, fingers.slice(0, i + 1), lands[i], false));
  let result = null;
  fingers.forEach((_f, i) => {
    result = touchEnd(s, fingers.slice(i + 1), lift + i);
  });
  return result;
}

describe('a two or three finger tap', () => {
  it('two fingers landing together and lifting is undo', () => {
    expect(tap([a, b], [0, 20], 120)).toBe('undo');
  });
  it('three fingers is redo', () => {
    expect(tap([a, b, c], [0, 20, 40], 120)).toBe('redo');
  });
  it('one finger is not a tap', () => {
    expect(tap([a], [0], 80)).toBeNull();
  });
  it('four fingers is neither', () => {
    expect(tap([a, b, c, { id: 4, x: 0, y: 0 }], [0, 10, 20, 30], 120)).toBeNull();
  });
  it('a finger landing late makes it two taps in a row, not one gesture', () => {
    expect(tap([a, b], [0, 200], 260)).toBeNull();
  });
  it('fingers held too long is a press', () => {
    expect(tap([a, b], [0, 20], 400)).toBeNull();
  });
  it('fingers that move are a pinch or a scroll', () => {
    const s = createTapState();
    touchStart(s, [a], 0, false);
    touchStart(s, [a, b], 20, false);
    touchMove(s, [a, { ...b, x: 230 }]);
    expect(touchEnd(s, [{ ...a }], 100)).toBeNull();
    expect(touchEnd(s, [], 110)).toBeNull();
  });
  it('a small wobble still counts', () => {
    const s = createTapState();
    touchStart(s, [a], 0, false);
    touchStart(s, [a, b], 20, false);
    touchMove(s, [{ ...a, x: 104 }, { ...b, y: 96 }]);
    touchEnd(s, [b], 100);
    expect(touchEnd(s, [], 110)).toBe('undo');
  });
  it('two fingers on the pads or the keyboard are two notes', () => {
    const s = createTapState();
    touchStart(s, [a], 0, true);
    touchStart(s, [a, b], 20, true);
    touchEnd(s, [b], 80);
    expect(touchEnd(s, [], 90)).toBeNull();
  });
  it('one finger playing and one elsewhere is not a tap either, and the next tap still is', () => {
    const s = createTapState();
    touchStart(s, [a], 0, true);
    touchStart(s, [a, b], 20, false);
    expect(touchEnd(s, [], 90)).toBeNull();
    touchStart(s, [a, b], 1000, false);
    expect(touchEnd(s, [], 1050)).toBe('undo');
  });
  it('forgets a cancelled touch', () => {
    const s = createTapState();
    touchStart(s, [a, b], 0, false);
    touchCancel(s);
    expect(touchEnd(s, [], 50)).toBeNull();
  });
  it('is ready for the next tap after one', () => {
    const s = createTapState();
    touchStart(s, [a, b], 0, false);
    touchEnd(s, [], 50);
    touchStart(s, [a, b], 1000, false);
    expect(touchEnd(s, [], 1050)).toBe('undo');
  });
});
