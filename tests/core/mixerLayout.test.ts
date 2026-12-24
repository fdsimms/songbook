import { describe, expect, it } from 'vitest';
import { FADER_H, mixerButtonsInPairs, mixerParts, stripWidth } from '../../src/core/mixerLayout';

describe('mixerParts', () => {
  it('is the usual size at the default text size', () => {
    expect(mixerParts(1, null)).toEqual({ name: 50, chip: 23, chips: 3, effects: 77, lines: 4, buttons: 28, fader: FADER_H });
  });

  it('has room for every line at each text size', () => {
    for (const scale of [1, 1.15, 1.3, 1.5, 1.8]) {
      const p = mixerParts(scale, null);
      expect(p.name).toBeGreaterThanOrEqual(Math.floor(42 * scale));
      expect(p.chip).toBeGreaterThanOrEqual(13 * scale + 2);
      expect(p.buttons).toBeGreaterThanOrEqual(14 * scale);
      // Three knobs with their names and amounts, or a return's list, beside it.
      expect(p.fader).toBeGreaterThanOrEqual(Math.max(FADER_H, 3 * (36 + 24 * scale), 132 * scale));
    }
  });

  it('fills the height it has with effects and then the fader, and fits in it', () => {
    const height = (p: ReturnType<typeof mixerParts>, scale: number) => p.name + p.effects + p.buttons + p.fader + Math.ceil(13 * scale) + 20 + 4 * 8;
    for (const scale of [1, 1.2, 1.5]) {
      for (const room of [440, 480, 560]) {
        const p = mixerParts(scale, room);
        if (p.chips > 1) expect(height(p, scale)).toBeLessThanOrEqual(room);
      }
    }
    expect(mixerParts(1, 380).chips).toBe(1);
    expect(mixerParts(1, 480).chips).toBe(4);
    expect(mixerParts(1, 560).fader).toBeGreaterThan(mixerParts(1, 480).fader);
    expect(mixerParts(1, 2000).fader).toBe(340);
  });

  it("shows as many of a return's settings as fit over its fader", () => {
    expect(mixerParts(1.2, 380).lines).toBe(1);
    expect(mixerParts(1.2, 560).lines).toBeGreaterThan(1);
  });

  it('keeps the fader and knobs whole in a room too short for them', () => {
    expect(mixerParts(1, 100)).toMatchObject({ chips: 1, fader: FADER_H });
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
