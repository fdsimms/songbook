import { describe, expect, it } from 'vitest';
import { barIndexAt, barOneOf, barSeconds, barStart, beatSeconds, clickGridOf, DEFAULT_SNAP, isSnapValue, nearestPoint, parseBarOne, snapGridFor, snapPoint } from '../../src/core/grid';

// 120 BPM in 4/4: a beat is half a second and a bar 2 seconds.
const song = { bpm: 120, beatsPerBar: 4 };

describe('where bar 1 starts', () => {
  it('is the song start unless a later time was set', () => {
    expect(barOneOf({})).toBe(0);
    expect(barOneOf({ barOne: 1.25 })).toBe(1.25);
    expect(barOneOf({ barOne: -1 })).toBe(0);
    expect(barOneOf({ barOne: Number.NaN })).toBe(0);
  });

  it('is read to the millisecond, and 0 is the same as none', () => {
    expect(parseBarOne(0.12345)).toBe(0.123);
    expect(parseBarOne(0)).toBeNull();
    expect(parseBarOne('1')).toBeNull();
  });
});

describe('bars', () => {
  it('count from bar 1, with the bars before it negative', () => {
    const late = { ...song, barOne: 0.5 };
    expect(beatSeconds(song)).toBe(0.5);
    expect(barSeconds(song)).toBe(2);
    expect(barStart(late, 0)).toBe(0.5);
    expect(barStart(late, 2)).toBe(4.5);
    expect(barStart(late, -1)).toBe(-1.5);
    expect(barIndexAt(late, 0.4)).toBe(-1);
    expect(barIndexAt(late, 0.5)).toBe(0);
    expect(barIndexAt(late, 4.49)).toBe(1);
  });

  it('are all bar 1 without a tempo', () => {
    expect(barSeconds({ bpm: null, beatsPerBar: 4 })).toBe(0);
    expect(barIndexAt({ bpm: null, beatsPerBar: 4 }, 30)).toBe(0);
  });
});

describe('snapping', () => {
  it('lands on the nearest point from bar 1, never before the start', () => {
    expect(nearestPoint(1.1, 0.5, 0.2)).toBeCloseTo(1.2);
    expect(snapPoint(1.1, { step: 0.5, origin: 0.2 })).toBeCloseTo(1.2);
    expect(snapPoint(0.01, { step: 0.5, origin: 0.4 })).toBe(0);
    expect(snapPoint(1.1, null)).toBe(1.1);
  });

  it('only snaps with Snap on, to the value picked', () => {
    expect(snapGridFor(song, { snapToGrid: false, snapValue: 'bar' })).toBeNull();
    expect(snapGridFor(song, { snapToGrid: true, snapValue: 'bar' })).toEqual({ step: 2, origin: 0 });
    expect(DEFAULT_SNAP).toBe('beat');
    expect(isSnapValue('triplet')).toBe(true);
    expect(isSnapValue('quarter')).toBe(false);
  });
});

describe('the click grid', () => {
  it('carries bar 1 and the tempo, a heard one when given', () => {
    const grid = clickGridOf({ ...song, barOne: 0.3 }, 90);
    expect(grid).toMatchObject({ bpm: 90, beatsPerBar: 4, barOne: 0.3, every: 1 });
  });
});
