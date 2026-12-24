import { describe, expect, it } from 'vitest';
import { cardsAcross, cardSpans, dropIndex, liveSongs, mergeOrder, moveItem, nearestPlace } from '../../src/core/order';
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

describe('nearestPlace', () => {
  // Two across: 0 1 / 2 3, then a wide one under them.
  const boxes = [{ x: 0, y: 0, w: 100, h: 80 }, { x: 110, y: 0, w: 100, h: 80 }, { x: 0, y: 90, w: 100, h: 80 }, { x: 110, y: 90, w: 100, h: 80 }, { x: 0, y: 180, w: 210, h: 200 }];
  it('stays put until its middle is over another card', () => {
    expect(nearestPlace(boxes, 0, 0, 0)).toBe(0);
    expect(nearestPlace(boxes, 0, 40, 0)).toBe(0);
    expect(nearestPlace(boxes, 0, 70, 0)).toBe(1);
  });
  it('lands across, down and on a wide card, and on the nearest one past the edge', () => {
    expect(nearestPlace(boxes, 0, 110, 90)).toBe(3);
    expect(nearestPlace(boxes, 3, -110, -90)).toBe(0);
    expect(nearestPlace(boxes, 1, 0, 200)).toBe(4);
    expect(nearestPlace(boxes, 1, 0, 2000)).toBe(4);
  });
  it('stays where it is for a card that is not there', () => expect(nearestPlace(boxes, 9, 10, 10)).toBe(9));
});

describe('cardsAcross', () => {
  it('is two on a phone, and more in a wide panel', () => {
    expect(cardsAcross(358, 10, 1)).toBe(2);
    expect(cardsAcross(343, 10, 1)).toBe(2);
    expect(cardsAcross(802, 10, 1)).toBe(3);
  });

  it("is one where a card half as wide would break an effect's name: the narrowest phone, or larger text", () => {
    expect(cardsAcross(288, 10, 1)).toBe(1);
    expect(cardsAcross(358, 10, 1.3)).toBe(1);
  });
});

describe('cardSpans', () => {
  it('gives every card one column, and the open one two', () => {
    expect(cardSpans(4, -1, 2)).toEqual([1, 1, 1, 1]);
    expect(cardSpans(4, 0, 2)).toEqual([2, 1, 1, 1]);
    expect(cardSpans(4, 1, 3)).toEqual([1, 2, 1, 1]);
  });
  it('widens the card before the open one when it would leave a hole beside it', () => {
    expect(cardSpans(4, 1, 2)).toEqual([2, 2, 1, 1]);
    expect(cardSpans(5, 2, 3)).toEqual([1, 2, 2, 1, 1]);
  });
  it('leaves the last row as it falls', () => expect(cardSpans(3, -1, 2)).toEqual([1, 1, 1]));
});
