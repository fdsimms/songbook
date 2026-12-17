import { describe, expect, it } from 'vitest';
import { ARM, MOST_BAND, bandText, closesOffer, isArmed, offersOnRelease, pulledBy } from '../../src/core/pullDown';

describe('pulling the song list down', () => {
  it('measures a pull from the scroll offset, and not at all at the top or below it', () => {
    expect(pulledBy(0)).toBe(0);
    expect(pulledBy(40)).toBe(0);
    expect(pulledBy(-30)).toBe(30);
    expect(pulledBy(NaN)).toBe(0);
  });
  it('stops growing at the most', () => {
    expect(pulledBy(-500)).toBe(MOST_BAND);
  });
  it('is ready at the line and not before', () => {
    expect(isArmed(ARM - 1)).toBe(false);
    expect(isArmed(ARM)).toBe(true);
    expect(offersOnRelease(-(ARM - 1))).toBe(false);
    expect(offersOnRelease(-ARM)).toBe(true);
    expect(offersOnRelease(10)).toBe(false);
  });
  it('closes an open button once the list has scrolled on', () => {
    expect(closesOffer(0)).toBe(false);
    expect(closesOffer(-20)).toBe(false);
    expect(closesOffer(40)).toBe(true);
  });
  it('says what a pull and letting go do', () => {
    expect(bandText(10, false)).toBe('Pull to record an idea');
    expect(bandText(ARM, false)).toBe('Let go to show the button');
    expect(bandText(0, true)).toBe('Record an idea');
  });
});
