import { describe, expect, it } from 'vitest';
import { dropIndex, liveSongs, mergeOrder, moveItem } from '../../src/core/order';
import type { SongSummary } from '../../src/core/types';

describe('moveItem', () => {
  it('moves one and leaves the list alone when a position is out of range', () => {
    expect(moveItem(['a', 'b', 'c'], 2, 0)).toEqual(['c', 'a', 'b']);
    const ids = ['a', 'b'];
    expect(moveItem(ids, 0, 2)).toBe(ids);
    expect(moveItem(ids, 1, 1)).toBe(ids);
  });
});

describe('dropIndex', () => {
  const rows = [60, 60, 200, 60];
  it('lands a dragged row past each row whose middle it crosses', () => {
    expect(dropIndex(rows, 1, 0)).toBe(1);
    expect(dropIndex(rows, 1, 20)).toBe(1);
    // Down past the tall row's middle (at 220, the dragged row's middle starts at 90).
    expect(dropIndex(rows, 1, 129)).toBe(1);
    expect(dropIndex(rows, 1, 131)).toBe(2);
    expect(dropIndex(rows, 1, 1000)).toBe(3);
    expect(dropIndex(rows, 3, -1000)).toBe(0);
    expect(dropIndex(rows, 0, -50)).toBe(0);
  });

  it('leaves a row that is not in the list where it is', () => {
    expect(dropIndex(rows, 7, 100)).toBe(7);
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
