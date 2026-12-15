import { describe, expect, it } from 'vitest';
import { contentMax, isRoomy, songLayout, WIDE_SCALE, wideScale } from '../../src/core/layout';

describe('songLayout', () => {
  it('keeps three tabs on a phone held upright', () => {
    expect(songLayout(390, 844)).toEqual({ split: false, slimBand: false });
    expect(songLayout(430, 932)).toEqual({ split: false, slimBand: false });
  });

  it('keeps three tabs, with a slim band, on a phone turned sideways', () => {
    expect(songLayout(844, 390)).toEqual({ split: false, slimBand: true });
    expect(songLayout(667, 375)).toEqual({ split: false, slimBand: true });
    expect(songLayout(932, 430)).toEqual({ split: false, slimBand: true });
  });

  it('splits an iPad or Mac window without slimming the band', () => {
    expect(songLayout(1024, 768)).toEqual({ split: true, slimBand: false });
    expect(songLayout(820, 1180)).toEqual({ split: false, slimBand: false });
    expect(songLayout(1000, 900)).toEqual({ split: true, slimBand: false });
  });
});

describe('the roomy window', () => {
  it('is an iPad or a Mac window, never a phone, upright or sideways', () => {
    expect(isRoomy(1180, 820)).toBe(true);
    expect(isRoomy(1000, 630)).toBe(true);
    expect(isRoomy(820, 1180)).toBe(false);
    expect(isRoomy(932, 430)).toBe(false);
    expect(isRoomy(390, 844)).toBe(false);
  });

  it('scales text up there and leaves a phone alone', () => {
    expect(wideScale(1180, 820)).toBe(WIDE_SCALE);
    expect(wideScale(932, 430)).toBe(1);
    expect(wideScale(390, 844)).toBe(1);
  });

  it('widens a column with the text', () => {
    expect(contentMax(760, 390, 844)).toBe(760);
    expect(contentMax(760, 1180, 820)).toBe(912);
    expect(contentMax(560, 1180, 820)).toBe(672);
  });
});
