import { describe, expect, it } from 'vitest';
import { isTrackHeight, pinchedHeight, pinchIsUpDown, trackRowHeight } from '../../src/core/trackHeight';

describe('track heights', () => {
  it('has three, with normal as the row has always been', () => {
    expect(trackRowHeight('normal')).toBe(80);
    expect(trackRowHeight('compact')).toBeLessThan(80);
    expect(trackRowHeight('tall')).toBeGreaterThan(80);
    expect(isTrackHeight('tall')).toBe(true);
    expect(isTrackHeight('huge')).toBe(false);
  });

  it('tells an up and down pinch from a sideways one', () => {
    expect(pinchIsUpDown({ x: 100, y: 100 }, { x: 110, y: 200 })).toBe(true);
    expect(pinchIsUpDown({ x: 100, y: 100 }, { x: 200, y: 110 })).toBe(false);
  });

  it('steps up as the fingers spread and down as they close', () => {
    expect(pinchedHeight('normal', 100, 100)).toBe('normal');
    expect(pinchedHeight('normal', 100, 170)).toBe('tall');
    expect(pinchedHeight('normal', 100, 65)).toBe('compact');
    expect(pinchedHeight('compact', 100, 180)).toBe('normal');
    expect(pinchedHeight('tall', 100, 60)).toBe('normal');
  });

  it('stays put without a usable gap', () => {
    expect(pinchedHeight('tall', 0, 100)).toBe('tall');
    expect(pinchedHeight('tall', 100, 0)).toBe('tall');
  });
});
