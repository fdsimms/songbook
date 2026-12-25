import { describe, expect, it } from 'vitest';
import { caretAtTap, lineRows, rowAt } from '../../src/core/lineRows';

describe('lineRows', () => {
  it('says which characters are on each row', () => {
    expect(lineRows([{ length: 10, y: 0 }, { length: 5, y: 25 }], 15)).toEqual([{ from: 0, to: 10, y: 0 }, { from: 10, to: 15, y: 25 }]);
  });
  it('is one row before anything is drawn', () => {
    expect(lineRows([], 7)).toEqual([{ from: 0, to: 7, y: 0 }]);
  });
  it('covers a line that was typed in since it was drawn', () => {
    expect(lineRows([{ length: 10, y: 0 }, { length: 5, y: 25 }], 18)[1].to).toBe(18);
    expect(lineRows([{ length: 10, y: 0 }, { length: 5, y: 25 }], 9)).toEqual([{ from: 0, to: 9, y: 0 }]);
  });
  it('puts a place between two rows on the second', () => {
    const rows = lineRows([{ length: 10, y: 0 }, { length: 5, y: 25 }], 15);
    expect([0, 9, 10, 15].map((at) => rowAt(rows, at))).toEqual([0, 0, 1, 1]);
  });
});

describe('caretAtTap', () => {
  // "Leave the light", the last word on a second row.
  const boxes = [{ offset: 0, x: 0, y: 0, width: 60, height: 40 }, { offset: 6, x: 60, y: 0, width: 40, height: 40 }, { offset: 10, x: 0, y: 44, width: 50, height: 25 }];
  const tap = (x: number, y: number, fine = false) => caretAtTap('Leave the light', boxes, x, y, fine);
  it('goes to the nearer end of the word under a finger', () => {
    expect([tap(5, 30), tap(45, 30), tap(65, 30), tap(95, 30), tap(5, 60), tap(45, 60)]).toEqual([0, 5, 6, 9, 10, 15]);
  });
  it('goes to the end of the row past its last word', () => {
    expect(tap(300, 30)).toBe(9);
    expect(tap(300, 60)).toBe(15);
  });
  it('goes between the letters for a pointer', () => {
    expect([tap(21, 60, true), tap(41, 60, true), tap(59, 30, true)]).toEqual([12, 14, 5]);
  });
  it('is the end of a line with no words drawn', () => {
    expect(caretAtTap('', [], 10, 10, false)).toBe(0);
  });
});
