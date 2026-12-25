import { describe, expect, it } from 'vitest';
import { isBlackKey } from '../../src/core/noteEntry';
import {
  BLACK_DEPTH,
  DEFAULT_LOW,
  FEWEST_WHITE_KEYS,
  MIN_WHITE_KEY,
  canShift,
  clampLow,
  keyAt,
  keyboardLayout,
  keysLine,
  moveFingers,
  shiftOctave,
  whiteKeyName,
  whiteKeysFor,
  LOUDEST_TOUCH,
  SOFTEST_TOUCH,
  touchVelocity,
} from '../../src/core/playKeys';

/** A white key's width when exactly eight fit. */
const W = MIN_WHITE_KEY;

describe('keyboardLayout', () => {
  it('fits as many white keys as the width allows, and at least an octave and a key', () => {
    expect(whiteKeysFor(100)).toBe(FEWEST_WHITE_KEYS);
    expect(whiteKeysFor(MIN_WHITE_KEY * 20 + 5)).toBe(20);
    expect(whiteKeysFor(100000)).toBe(75);
  });

  it('gives a phone held sideways about three octaves, and upright about one', () => {
    expect(keyboardLayout(780, DEFAULT_LOW).keys.filter((k) => !k.black).length).toBeGreaterThanOrEqual(21);
    const upright = keyboardLayout(358, DEFAULT_LOW);
    expect(upright.low).toBe(48);
    expect(upright.high).toBeGreaterThanOrEqual(60);
  });

  it('puts the black keys between the white ones, and names each white key', () => {
    const layout = keyboardLayout(8 * W, 48);
    expect(layout.low).toBe(48);
    expect(layout.high).toBe(60);
    const whites = layout.keys.filter((k) => !k.black);
    const blacks = layout.keys.filter((k) => k.black);
    expect(whites.map((k) => k.pitch)).toEqual([48, 50, 52, 53, 55, 57, 59, 60]);
    expect(blacks.map((k) => k.pitch)).toEqual([49, 51, 54, 56, 58]);
    expect(blacks.every((k) => isBlackKey(k.pitch))).toBe(true);
    expect(whites.map((k) => k.label)).toEqual(['C3', 'D3', 'E3', 'F3', 'G3', 'A3', 'B3', 'C4']);
    expect(blacks.every((k) => k.label === null)).toBe(true);
    // C sharp sits on the line between C and D.
    expect(blacks[0].x + blacks[0].w / 2).toBeCloseTo(W);
  });

  it('starts on a C, and moves down rather than run past MIDI note 127', () => {
    expect(clampLow(50, 8)).toBe(48);
    expect(clampLow(-20, 8)).toBe(0);
    const top = keyboardLayout(8 * W, 200);
    expect(top.high).toBeLessThanOrEqual(127);
    expect(top.low % 12).toBe(0);
  });

  it('moves an octave at a time, and says when it cannot', () => {
    expect(shiftOctave(48, 1, 8)).toBe(60);
    expect(shiftOctave(48, -1, 8)).toBe(36);
    expect(canShift(0, -1, 8)).toBe(false);
    expect(canShift(48, -1, 8)).toBe(true);
    expect(canShift(clampLow(127, 8), 1, 8)).toBe(false);
  });

  it('names the octaves the way middle C is C4', () => {
    expect(whiteKeyName(60)).toBe('C4');
    expect(whiteKeyName(48)).toBe('C3');
  });
});

describe('keyAt', () => {
  const layout = keyboardLayout(8 * W, 48);
  const h = 200;

  it('finds a black key over the white keys near the top, and the white key below it', () => {
    expect(keyAt(layout, W, 10, h)).toBe(49);
    expect(keyAt(layout, W, h * BLACK_DEPTH + 5, h)).toBe(50);
  });

  it('finds the white key between black keys', () => {
    expect(keyAt(layout, W / 4, 10, h)).toBe(48);
    expect(keyAt(layout, 3 * W + W / 4, 10, h)).toBe(53);
  });

  it('finds nothing off the ends', () => {
    expect(keyAt(layout, -1, 150, h)).toBeNull();
    expect(keyAt(layout, 8 * W + 1, 150, h)).toBeNull();
  });
});

describe('moveFingers', () => {
  it('starts a key when a finger lands and stops it when the finger lifts', () => {
    const a = moveFingers(new Map(), [{ id: '1', pitch: 60 }]);
    expect(a).toMatchObject({ on: [60], off: [] });
    const b = moveFingers(a.fingers, []);
    expect(b).toMatchObject({ on: [], off: [60] });
  });

  it('plays every key a finger slides across', () => {
    const a = moveFingers(new Map(), [{ id: '1', pitch: 60 }]);
    const b = moveFingers(a.fingers, [{ id: '1', pitch: 62 }]);
    expect(b).toMatchObject({ on: [62], off: [60] });
    const c = moveFingers(b.fingers, [{ id: '1', pitch: 62 }]);
    expect(c).toMatchObject({ on: [], off: [] });
  });

  it('stops a key when its finger slides off the keyboard', () => {
    const a = moveFingers(new Map(), [{ id: '1', pitch: 60 }]);
    expect(moveFingers(a.fingers, [{ id: '1', pitch: null }])).toMatchObject({ on: [], off: [60] });
  });

  it('holds a chord, and keeps a key two fingers share until both lift', () => {
    const a = moveFingers(new Map(), [
      { id: '1', pitch: 60 },
      { id: '2', pitch: 64 },
      { id: '3', pitch: 67 },
    ]);
    expect(a.on).toEqual([60, 64, 67]);
    const b = moveFingers(a.fingers, [
      { id: '1', pitch: 60 },
      { id: '2', pitch: 60 },
      { id: '3', pitch: 67 },
    ]);
    expect(b).toMatchObject({ on: [], off: [64] });
    const c = moveFingers(b.fingers, [
      { id: '2', pitch: 60 },
      { id: '3', pitch: 67 },
    ]);
    expect(c).toMatchObject({ on: [], off: [] });
  });
});

describe('touchVelocity', () => {
  it('plays softer near the top of a key and louder near its bottom edge', () => {
    expect(touchVelocity(0, 200, false)).toBe(SOFTEST_TOUCH);
    expect(touchVelocity(200, 200, false)).toBe(LOUDEST_TOUCH);
    expect(touchVelocity(100, 200, false)).toBeGreaterThan(SOFTEST_TOUCH);
    expect(touchVelocity(100, 200, false)).toBeLessThan(LOUDEST_TOUCH);
  });
  it('measures a black key along its own, shorter length', () => {
    expect(touchVelocity(200 * BLACK_DEPTH, 200, true)).toBe(LOUDEST_TOUCH);
    expect(touchVelocity(60, 200, true)).toBeGreaterThan(touchVelocity(60, 200, false));
  });
  it('stays in range past the keys', () => {
    expect(touchVelocity(-10, 200, false)).toBe(SOFTEST_TOUCH);
    expect(touchVelocity(500, 200, false)).toBe(LOUDEST_TOUCH);
  });
});

describe('keysLine', () => {
  const quiet = { recording: false, told: null, keepable: 0, midi: null, letters: false };

  it('always says something, a hint when nothing has happened', () => {
    expect(keysLine(quiet)).toEqual({ text: 'Touch nearer the bottom of a key to play it louder.', tone: 'hint' });
    expect(keysLine({ ...quiet, letters: true }).text).toMatch(/^Your keyboard's letters/);
    expect(keysLine({ ...quiet, letters: true, midi: 'Playing from KeyStep 37' })).toEqual({ text: 'Playing from KeyStep 37', tone: 'hint' });
  });

  it('says what Keep would add as soon as something is played, over what the last Keep did', () => {
    const told = 'Added the 3 notes you just played.';
    expect(keysLine({ ...quiet, told, midi: 'Playing from KeyStep 37' })).toEqual({ text: told, tone: 'said' });
    expect(keysLine({ ...quiet, told, keepable: 1 })).toEqual({ text: 'Keep adds the note you just played.', tone: 'said' });
    expect(keysLine({ ...quiet, keepable: 12 }).text).toBe('Keep adds the 12 notes you just played.');
  });

  it('says it is recording over everything else', () => {
    expect(keysLine({ recording: true, told: 'x', keepable: 2, midi: 'y', letters: true }).tone).toBe('recording');
  });
});
