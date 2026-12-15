import { describe, expect, it } from 'vitest';
import { randomSongName } from '../../src/core/songNames';

describe("a new song's name", () => {
  it('is three words, each capitalized', () => {
    for (let i = 0; i < 50; i++) expect(randomSongName()).toMatch(/^[A-Z][a-z]+ [A-Z][a-z]+ [A-Z][a-z]+$/);
  });

  it('follows the numbers it is given, and never reads past the end of a list', () => {
    expect(randomSongName(() => 0)).toBe('Quiet Amber Harbor');
    expect(randomSongName(() => 0.9999999)).toBe('Sweet White Moon');
  });

  it('varies from one call to the next', () => {
    const names = new Set(Array.from({ length: 40 }, () => randomSongName()));
    expect(names.size).toBeGreaterThan(30);
  });
});
