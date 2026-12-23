import { describe, expect, it } from 'vitest';
import { sectionColorIndexes } from '../../src/core/sectionColor';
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
