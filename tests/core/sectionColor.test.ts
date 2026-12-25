import { describe, expect, it } from 'vitest';
import { headingColorIndexes, sectionColorIndexes } from '../../src/core/sectionColor';
import type { Section } from '../../src/core/types';

const at = (name: string, start: number): Section => ({ id: `${name}@${start}`, name, start, end: start + 4 });

describe('sectionColorIndexes', () => {
  it('gives sections of one name one color, numbers and case aside', () => {
    const colors = sectionColorIndexes([at('Verse 1', 0), at('Chorus', 4), at('verse 2', 8), at('Chorus', 12), at('Bridge', 16)], 6);
    expect([...colors.values()]).toEqual([0, 1, 0, 1, 2]);
  });
  it('goes by when they are played, not the order they are kept in', () => {
    const colors = sectionColorIndexes([at('Chorus', 8), at('Verse', 0)], 6);
    expect(colors.get('Verse@0')).toBe(0);
    expect(colors.get('Chorus@8')).toBe(1);
  });
  it('starts over when there are more names than colors', () => {
    expect([...sectionColorIndexes([at('A', 0), at('B', 4), at('C', 8)], 2).values()]).toEqual([0, 1, 0]);
  });
});

describe('headingColorIndexes', () => {
  const sections = [at('Intro', 0), at('Verse', 4), at('Chorus', 8)];
  it('gives a heading the color of the section of its name on the timeline', () => {
    expect(headingColorIndexes(sections, ['Verse 1', 'chorus', 'Verse 2', 'Chorus x2'], 6)).toEqual([1, 2, 1, 2]);
  });
  it('gives a name that is not on the timeline the next color', () => {
    expect(headingColorIndexes(sections, ['Verse 1', 'Bridge', 'Outro', 'Bridge'], 6)).toEqual([1, 3, 4, 3]);
  });
  it('goes by the lyrics alone in a song with no sections', () => {
    expect(headingColorIndexes([], ['Verse 1', 'Chorus', 'Verse 2'], 6)).toEqual([0, 1, 0]);
  });
});
