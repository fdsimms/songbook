import { describe, expect, it } from 'vitest';
import { clipTimeLabel, clipTimeStepped, timeSteps } from '../../src/core/clipTimes';
import { MIN_CLIP } from '../../src/core/timeline';
import type { Clip } from '../../src/core/types';

const clip = (over: Partial<Clip> = {}): Clip => ({ id: 'c', takeId: 'a', start: 4, offset: 1.6, length: 4.2, ...over });
const LONG = 8;

describe('timeSteps', () => {
  it('goes from a millisecond to a beat, which needs a tempo', () => {
    expect(timeSteps({ bpm: 120 }).map((s) => [s.label, s.seconds])).toEqual([['1 ms', 0.001], ['10 ms', 0.01], ['0.1 s', 0.1], ['1 beat', 0.5]]);
    expect(timeSteps({ bpm: null }).map((s) => s.label)).toEqual(['1 ms', '10 ms', '0.1 s']);
  });
});

describe('clipTimeLabel', () => {
  it('shows each time to a millisecond', () => {
    expect(clipTimeLabel(clip(), LONG, 'front')).toBe('1.600 s trimmed');
    expect(clipTimeLabel(clip(), LONG, 'back')).toBe('2.200 s trimmed');
    expect(clipTimeLabel(clip(), LONG, 'inside')).toBe('From 0:01.600');
    expect(clipTimeLabel(clip({ fadeOut: 1.1 }), LONG, 'fadeOut')).toBe('1.100 s');
    expect(clipTimeLabel(clip(), LONG, 'fadeIn')).toBe('None');
  });

  it('never says less than nothing is trimmed, for a clip that runs past its recording', () => {
    expect(clipTimeLabel(clip({ length: 7 }), LONG, 'back')).toBe('0.000 s trimmed');
  });
});

describe('clipTimeStepped', () => {
  it('steps an edge, and leaves the rest of the sound where it was', () => {
    expect(clipTimeStepped(clip(), LONG, 'front', 0.001)).toMatchObject({ start: 4.001, offset: 1.601, length: 4.199 });
    expect(clipTimeStepped(clip(), LONG, 'back', -0.01).length).toBeCloseTo(4.19, 9);
    expect(clipTimeStepped(clip(), LONG, 'back', 60).length).toBeCloseTo(6.4, 9);
    expect(clipTimeStepped(clip(), LONG, 'front', 60).length).toBeCloseTo(MIN_CLIP, 9);
  });

  it('starts the sound inside further on, with the edges where they were', () => {
    const out = clipTimeStepped(clip(), LONG, 'inside', 0.1);
    expect(out).toMatchObject({ start: 4, length: 4.2 });
    expect(out.offset).toBeCloseTo(1.7, 9);
    expect(clipTimeStepped(clip(), LONG, 'inside', -60).offset).toBe(0);
    expect(clipTimeStepped(clip(), LONG, 'inside', 60).offset).toBeCloseTo(3.8, 9);
  });

  it('steps a fade by a millisecond, down to none', () => {
    expect(clipTimeStepped(clip({ fadeIn: 0.5 }), LONG, 'fadeIn', 0.001).fadeIn).toBe(0.501);
    expect(clipTimeStepped(clip({ fadeOut: 0.001 }), LONG, 'fadeOut', -0.01)).not.toHaveProperty('fadeOut');
  });
});
