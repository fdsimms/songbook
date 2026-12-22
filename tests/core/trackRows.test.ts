import { describe, expect, it } from 'vitest';
import { placeTop, rowPlace, rowTop, type TrackRow } from '../../src/core/trackRows';

const rows = (height: number): TrackRow[] => [
  { height, under: 78 },
  { height, under: 0 },
  { height, under: 44 },
  { height: 48, under: 0 },
];

describe('rowTop', () => {
  it('counts what is shown under the tracks above', () => {
    expect(rows(80).map((_, i) => rowTop(rows(80), i))).toEqual([0, 158, 238, 362]);
  });
});

describe('rowPlace', () => {
  it('finds the row a point is in', () => {
    expect(rowPlace(rows(80), 198)).toEqual({ index: 1, share: 0.5, past: 0 });
  });
  it('measures from the row in what is under it', () => {
    expect(rowPlace(rows(80), 100)).toEqual({ index: 0, share: 1, past: 20 });
  });
  it('comes back to the same point, above and below the rows too', () => {
    for (let y = -200; y < 600; y += 7) expect(placeTop(rows(80), rowPlace(rows(80), y))).toBeCloseTo(y);
  });
  it('keeps to the same spot on a track when the rows change height', () => {
    expect(placeTop(rows(132), rowPlace(rows(80), 278))).toBe(rowTop(rows(132), 2) + 66);
    expect(placeTop(rows(132), rowPlace(rows(80), 100))).toBe(152);
    expect(placeTop(rows(132), rowPlace(rows(80), -30))).toBe(-30);
  });
  it('has an answer with no rows', () => {
    expect(placeTop([], rowPlace([], 40))).toBe(40);
  });
});
