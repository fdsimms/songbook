import { describe, expect, it } from 'vitest';
import { ARM, MOST_BAND, bandText, isArmed, pulledBy, searchesOnRelease } from '../../src/core/pullDown';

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
    expect(searchesOnRelease(-(ARM - 1))).toBe(false);
    expect(searchesOnRelease(-ARM)).toBe(true);
    expect(searchesOnRelease(10)).toBe(false);
  });
  it('says what a pull and letting go do', () => {
    expect(bandText(10)).toBe('Pull to search');
    expect(bandText(ARM)).toBe('Let go to search');
  });
});
