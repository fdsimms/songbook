import { describe, expect, it } from 'vitest';
import { rollPps } from '../../src/core/noteEntry';
import { barsShown, LEAST_ROW, MOST_ROW, pinchBy, rollLines, scrollKeeping, zoomAcross, zoomedPps, zoomedRow, zoomTall } from '../../src/core/noteZoom';

/** 120 bpm in 4/4: a bar is 2 s. */
const song = { bpm: 120, beatsPerBar: 4 };
const W = 320;

describe('zooming the roll', () => {
  it('opens as it always has', () => {
    expect(zoomedPps(song, W, 16, 1)).toBe(rollPps(song, W));
    expect(zoomedRow(22, 1)).toBe(22);
  });

  it('goes out to the whole song, or as far as bars can be told apart', () => {
    const all = zoomAcross(song, W, 8, 1, 0.001);
    expect(zoomedPps(song, W, 8, all) * 16).toBeCloseTo(W);
    // 200 bars don't fit: a bar is 24 points.
    expect(zoomedPps(song, W, 200, 0.001) * 2).toBeCloseTo(24);
    // Two bars fit as it opens, so there's nowhere to go.
    expect(zoomAcross(song, W, 2, 1, 0.5)).toBe(1);
  });

  it('goes in to a beat 190 points wide', () => {
    expect(zoomedPps(song, W, 16, 100) / 2).toBeCloseTo(190);
  });

  it('turns back at once after a pinch past the end', () => {
    const end = zoomAcross(song, W, 16, 1, 1000);
    expect(zoomedPps(song, W, 16, zoomAcross(song, W, 16, end, 0.5)) / 2).toBeCloseTo(95);
    const tall = zoomTall(20, 1, 1000);
    expect(zoomedRow(20, tall)).toBe(MOST_ROW);
    expect(zoomedRow(20, zoomTall(20, tall, 0.5))).toBe(MOST_ROW / 2);
    expect(zoomedRow(16, zoomTall(16, 1, 0.01))).toBe(LEAST_ROW);
  });

  it('leaves a song with no tempo as it is', () => {
    expect(zoomedPps({ bpm: null, beatsPerBar: 4 }, W, 8, 3)).toBe(rollPps({ bpm: null, beatsPerBar: 4 }, W));
  });

  it('follows the fingers of a pinch, a nearly closed one without a leap', () => {
    expect(pinchBy(100, 200)).toBe(2);
    expect(pinchBy(200, 100)).toBe(0.5);
    expect(pinchBy(3, 48)).toBe(2);
  });

  it('keeps what was under the fingers there', () => {
    // 150 points in, scrolled 50: twice as large, that place is at 400.
    expect(scrollKeeping(50, 150, 2, 1000)).toBe(250);
    expect(scrollKeeping(50, 150, 2, 200)).toBe(200);
    expect(scrollKeeping(50, 150, 0.1, 1000)).toBe(0);
  });

  it('counts the bars it shows, for its loop', () => {
    expect(barsShown(song, W, rollPps(song, W))).toBe(2);
    expect(barsShown(song, W, 20)).toBe(8);
    expect(barsShown(song, W, 380)).toBe(1);
  });
});

describe('the lines', () => {
  const kinds = (pps: number, from: number, to: number) => rollLines(song, pps, from, to).map((l) => [l.at, l.kind]);

  it('are the beats, with parts of them once there is room', () => {
    expect(kinds(80, 2, 3)).toEqual([[2, 'bar'], [2.5, 'beat'], [3, 'beat']]);
    expect(kinds(130, 2, 2.5)).toEqual([[2, 'bar'], [2.25, 'part'], [2.5, 'beat']]);
    expect(kinds(200, 2, 2.5)).toEqual([[2, 'bar'], [2.125, 'part'], [2.25, 'part'], [2.375, 'part'], [2.5, 'beat']]);
  });

  it('are the bars alone zoomed out', () => {
    expect(kinds(12, 0, 8)).toEqual([[0, 'bar'], [4, 'bar'], [8, 'bar']]);
  });
});
