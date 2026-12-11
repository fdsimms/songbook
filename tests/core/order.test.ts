import { describe, expect, it } from 'vitest';
import { liveSongs, mergeOrder, moveItem } from '../../src/core/order';
import type { SongSummary } from '../../src/core/types';

describe('moveItem', () => {
  it('moves one and leaves the list alone when a position is out of range', () => {
    expect(moveItem(['a', 'b', 'c'], 2, 0)).toEqual(['c', 'a', 'b']);
    const ids = ['a', 'b'];
    expect(moveItem(ids, 0, 2)).toBe(ids);
    expect(moveItem(ids, 1, 1)).toBe(ids);
  });
});

describe('liveSongs', () => {
  it('skips a song deleted since, keeping each one\'s position', () => {
    const songs = [{ id: 'a' }, { id: 'b' }] as SongSummary[];
    expect(liveSongs(['b', 'gone', 'a'], songs).map(({ index, song }) => [index, song.id])).toEqual([
      [0, 'b'],
      [2, 'a'],
    ]);
  });
});

describe('mergeOrder', () => {
  it('keeps our order, adds what they added at the end and drops what they removed', () => {
    expect(mergeOrder(['a', 'b', 'c'], ['c', 'b', 'a'], ['a', 'c', 'd'])).toEqual(['c', 'a', 'd']);
  });

  it('adds a song once when both added it, and takes out one copy per removal', () => {
    expect(mergeOrder(['a'], ['a', 'b'], ['a', 'b'])).toEqual(['a', 'b']);
    expect(mergeOrder(['a', 'x', 'a'], ['a', 'x', 'a'], ['a', 'x'])).toEqual(['a', 'x']);
  });
});
