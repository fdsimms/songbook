import { describe, expect, it } from 'vitest';
import { inPaintGutter, rowAtY, rowsBetween, swipeSelects, toggled, withSelected, type RowBand } from '../../src/core/selection';

const bands: RowBand[] = [
  { id: 'a', top: 100, bottom: 180 },
  { id: 'b', top: 181, bottom: 261 },
  { id: 'c', top: 262, bottom: 342 },
];

describe('inPaintGutter', () => {
  it('is the strip along the trailing edge', () => {
    expect(inPaintGutter(350, 390)).toBe(true);
    expect(inPaintGutter(200, 390)).toBe(false);
  });
  it('is never in a list that has not been measured', () => {
    expect(inPaintGutter(0, 0)).toBe(false);
  });
});

describe('rowAtY', () => {
  it('finds the row a touch is in', () => {
    expect(rowAtY(bands, 220)).toBe('b');
  });
  it('lets the gap between two rows go to the nearer one', () => {
    expect(rowAtY([{ id: 'a', top: 0, bottom: 80 }, { id: 'b', top: 90, bottom: 170 }], 84)).toBe('a');
  });
  it('is null past the ends of the list', () => {
    expect(rowAtY(bands, 20)).toBeNull();
    expect(rowAtY(bands, 600)).toBeNull();
  });
});

describe('rowsBetween', () => {
  it('fills in the rows a quick drag skipped, in travel order', () => {
    expect(rowsBetween(bands, 'a', 'c')).toEqual(['b', 'c']);
    expect(rowsBetween(bands, 'c', 'a')).toEqual(['b', 'a']);
  });
  it('is empty while the finger stays on a row', () => {
    expect(rowsBetween(bands, 'b', 'b')).toEqual([]);
  });
  it('gives only the row under the finger when the gesture has just started or its origin is gone', () => {
    expect(rowsBetween(bands, null, 'b')).toEqual(['b']);
    expect(rowsBetween(bands, 'gone', 'b')).toEqual(['b']);
  });
  it('gives nothing for a row that is not there', () => {
    expect(rowsBetween(bands, 'a', 'gone')).toEqual([]);
  });
});

describe('selection sets', () => {
  it('sets a row to a value without flipping it', () => {
    expect([...withSelected(new Set(['a']), 'a', true)]).toEqual(['a']);
    expect([...withSelected(new Set(['a']), 'b', true)]).toEqual(['a', 'b']);
    expect([...withSelected(new Set(['a']), 'a', false)]).toEqual([]);
  });
  it('never changes the set it was given', () => {
    const ids = new Set(['a']);
    toggled(ids, 'b');
    withSelected(ids, 'a', false);
    expect([...ids]).toEqual(['a']);
  });
  it('toggles', () => {
    expect([...toggled(new Set(['a']), 'a')]).toEqual([]);
    expect([...toggled(new Set(['a']), 'b')]).toEqual(['a', 'b']);
  });
});

describe('swipeSelects', () => {
  it('needs a leftward swipe past the line', () => {
    expect(swipeSelects(-90, 80)).toBe(true);
    expect(swipeSelects(-40, 80)).toBe(false);
    expect(swipeSelects(120, 80)).toBe(false);
  });
});
