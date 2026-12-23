import { describe, expect, it } from 'vitest';
import { FADER_H, mixerButtonsInPairs, mixerParts, stripWidth } from '../../src/core/mixerLayout';

describe('mixerParts', () => {
  it('is the usual size at the default text size', () => {
    expect(mixerParts(1, false, 800, 3)).toEqual({ name: 50, chip: 23, effects: 77, middle: 92, buttons: 28, fader: FADER_H });
  });

  it('has room for every line at each text size', () => {
    for (const scale of [1, 1.15, 1.3, 1.5, 1.8]) {
      const p = mixerParts(scale, false, 800, 3);
      expect(p.name).toBeGreaterThanOrEqual(Math.floor(42 * scale));
      expect(p.chip).toBeGreaterThanOrEqual(13 * scale + 2);
      expect(p.middle).toBeGreaterThanOrEqual(72 * scale + 10);
      expect(p.buttons).toBeGreaterThanOrEqual(14 * scale);
      expect(p.fader).toBe(FADER_H);
    }
  });

  it('gives a roomy window tall faders, less what larger text took', () => {
    const usual = mixerParts(1, true, 900, 4);
    const large = mixerParts(1.8, true, 900, 4);
    expect(usual.fader).toBe(300);
    expect(large.fader).toBeLessThan(usual.fader);
    expect(large.fader).toBeGreaterThanOrEqual(FADER_H);
    expect(mixerParts(1, true, 2000, 4).fader).toBe(420);
  });
});

describe('stripWidth', () => {
  it('widens with the text on a phone', () => {
    expect(stripWidth(1, false, 390, 4)).toBe(82);
    expect(stripWidth(1.5, false, 390, 4)).toBe(123);
  });

  it('spreads over a roomy row, up to its widest', () => {
    expect(stripWidth(1, true, 0, 4)).toBe(96);
    expect(stripWidth(1, true, 520, 4)).toBe(130);
    expect(stripWidth(1, true, 1200, 4)).toBe(150);
    expect(stripWidth(1.8, true, 520, 4)).toBe(148);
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
