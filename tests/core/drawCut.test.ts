import { describe, expect, it } from 'vitest';
import { drawnCut, type StrokePoint } from '../../src/core/drawCut';
import { splitClip } from '../../src/core/timeline';
import type { Clip } from '../../src/core/types';

// A clip from 2 s to 12 s, drawn 72px tall at 30px a second; at 120 bpm a beat is 0.5 s (15px).
const clip: Clip = { id: 'c', takeId: 't', start: 2, offset: 0, length: 10 };
const H = 72;
const PPS = 30;
const down = (x: number, from: number, to: number, steps = 6): StrokePoint[] =>
  Array.from({ length: steps + 1 }, (_, i) => ({ x, y: from + ((to - from) * i) / steps }));

describe('drawnCut', () => {
  it('is not a cut until the stroke has gone a little way down', () => {
    expect(drawnCut([{ x: 100, y: 30 }], clip, H, PPS, null, 4)).toBeNull();
    expect(drawnCut(down(100, 30, 34), clip, H, PPS, null, 4)).toBeNull();
  });

  it('is not a cut when the stroke goes more sideways than down (that drag moves the clip)', () => {
    expect(drawnCut([{ x: 100, y: 20 }, { x: 140, y: 40 }], clip, H, PPS, null, 4)).toBeNull();
  });

  it('cuts where the stroke crosses the middle of the clip, not where it started', () => {
    // A slanted line from (90, 0) to (110, 72) crosses the middle at x 100, which is 2 + 100/30 s.
    const cut = drawnCut([{ x: 90, y: 0 }, { x: 110, y: 72 }], clip, H, PPS, null, 4);
    expect(cut?.at).toBeCloseTo(2 + 100 / 30);
  });

  it('uses the latest point until the stroke reaches the middle', () => {
    const cut = drawnCut(down(60, 2, 20), clip, H, PPS, null, 4);
    expect(cut?.at).toBeCloseTo(4);
    expect(cut?.through).toBe(false);
  });

  it('lands on the nearest beat while snapping', () => {
    // x 100 is 5.333 s: the nearest beat at 120 bpm is 5.5.
    expect(drawnCut(down(100, 0, 72), clip, H, PPS, 120, 4)?.at).toBe(5.5);
  });

  it('lands on the bars the timeline is drawing when zoomed out too far for beats', () => {
    // At 10px a second a beat is 5px, so the grid is every second bar (4 s).
    expect(drawnCut(down(40, 0, 72), clip, H, 10, 120, 4)?.at).toBe(8);
  });

  it('is through once it covers most of the clip, or leaves it', () => {
    expect(drawnCut(down(100, 10, 40), clip, H, PPS, null, 4)?.through).toBe(false);
    expect(drawnCut(down(100, 10, 60), clip, H, PPS, null, 4)?.through).toBe(true);
    expect(drawnCut(down(100, 50, 80), clip, H, PPS, null, 4)?.through).toBe(true);
  });

  it('fits exactly where splitClip would cut', () => {
    for (const x of [0, 1, 15, 150, 299, 300]) {
      const cut = drawnCut(down(x, 0, 72), clip, H, PPS, null, 4)!;
      expect(cut.fits).toBe(splitClip(clip, cut.at, 'x') !== null);
    }
    // Snapped onto the clip's own start, there's nothing on one side.
    expect(drawnCut(down(3, 0, 72), clip, H, PPS, 120, 4)?.fits).toBe(false);
  });
});
