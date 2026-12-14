import { describe, expect, it } from 'vitest';
import { songLayout } from '../../src/core/layout';

describe('songLayout', () => {
  it('keeps three tabs on a phone held upright', () => {
    expect(songLayout(390, 844)).toEqual({ split: false, slimBand: false });
    expect(songLayout(430, 932)).toEqual({ split: false, slimBand: false });
  });

  it('splits the screen and slims the band on a phone turned sideways', () => {
    expect(songLayout(844, 390)).toEqual({ split: true, slimBand: true });
    expect(songLayout(667, 375)).toEqual({ split: true, slimBand: true });
    expect(songLayout(932, 430)).toEqual({ split: true, slimBand: true });
  });

  it('splits an iPad or Mac window without slimming the band', () => {
    expect(songLayout(1024, 768)).toEqual({ split: true, slimBand: false });
    expect(songLayout(820, 1180)).toEqual({ split: false, slimBand: false });
    expect(songLayout(1000, 900)).toEqual({ split: true, slimBand: false });
  });
});
