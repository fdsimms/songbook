import { describe, expect, it } from 'vitest';
import { FADER_H, mixerButtonsInPairs, mixerParts, stripWidth } from '../../src/core/mixerLayout';

describe('mixerParts', () => {
  it('is the usual size at the default text size', () => {
    expect(mixerParts(1, false, 800, 3)).toEqual({ name: 50, chip: 23, effects: 77, buttons: 28, fader: FADER_H });
  });

  it('has room for every line at each text size', () => {
    for (const scale of [1, 1.15, 1.3, 1.5, 1.8]) {
      const p = mixerParts(scale, false, 800, 3);
      expect(p.name).toBeGreaterThanOrEqual(Math.floor(42 * scale));
      expect(p.chip).toBeGreaterThanOrEqual(13 * scale + 2);
      expect(p.buttons).toBeGreaterThanOrEqual(14 * scale);
      // Three knobs with their names and amounts, or a return's list, beside it.
      expect(p.fader).toBeGreaterThanOrEqual(Math.max(FADER_H, 3 * (36 + 24 * scale), 132 * scale));
    }
  });

  it('gives a roomy window tall faders, less what larger text took', () => {
    const usual = mixerParts(1, true, 900, 4);
    const large = mixerParts(1.8, true, 900, 4);
    expect(usual.fader).toBe(300);
    expect(large.fader).toBeLessThan(usual.fader);
    expect(large.fader).toBeGreaterThanOrEqual(FADER_H);
    expect(mixerParts(1, true, 2000, 4).fader).toBe(340);
  });
});

describe('stripWidth', () => {
  it('widens with the text on a phone', () => {
    expect(stripWidth(1, false, 390, 4)).toBe(122);
    expect(stripWidth(1.5, false, 390, 4)).toBe(150);
  });

  it('spreads over a roomy row, up to its widest', () => {
    expect(stripWidth(1, true, 0, 4)).toBe(122);
    expect(stripWidth(1, true, 520, 4)).toBe(130);
    expect(stripWidth(1, true, 1200, 4)).toBe(150);
    expect(stripWidth(1.8, true, 520, 4)).toBe(167);
  });
});

it('pairs the buttons on a phone upright, and at large text sideways', () => {
  expect(mixerButtonsInPairs(390, 1)).toBe(true);
  expect(mixerButtonsInPairs(844, 1)).toBe(false);
  expect(mixerButtonsInPairs(844, 1.5)).toBe(true);
});

it('pairs the buttons between the lyrics and the inspector in a roomy window', () => {
  expect(mixerButtonsInPairs(560, 1)).toBe(true);
  expect(mixerButtonsInPairs(940, 1.15)).toBe(false);
});
