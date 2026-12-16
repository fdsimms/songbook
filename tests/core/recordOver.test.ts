import { describe, expect, it } from 'vitest';
import { loopSegments, songSegments } from '../../src/core/loop';
import { layerSegments, loopLayerSegments } from '../../src/core/recordOver';
import type { ScheduledClip } from '../../src/core/timeline';

const clip = (trackId: string, start: number, length: number): ScheduledClip => ({ trackId, file: `${trackId}.m4a`, start, offset: 1, length, fadeIn: 0, fadeOut: 0 });
const schedule = [clip('guitar', 0, 20), clip('guitar', 30, 5), clip('bass', 0, 40)];

describe('layerSegments', () => {
  it('plays everything while recording onto a new track', () => {
    expect(layerSegments(schedule, null, 8)).toEqual(songSegments(schedule));
  });

  it('plays the track up to where the recording starts and nothing of it after', () => {
    expect(layerSegments(schedule, 'guitar', 8)).toEqual([
      { clip: 0, at: 0, offset: 1, length: 8 },
      { clip: 2, at: 0, offset: 1, length: 40 },
    ]);
  });

  it('plays none of the track when recording from the start', () => {
    expect(layerSegments(schedule, 'guitar', 0).map((s) => s.clip)).toEqual([2]);
  });
});

describe('loopLayerSegments', () => {
  const loop = { start: 10, end: 14 };

  it('plays everything while loop recording onto a new track', () => {
    expect(loopLayerSegments(schedule, null, loop)).toEqual(loopSegments(schedule, loop));
  });

  it('plays the track up to the loop, and in none of the passes', () => {
    const got = loopLayerSegments(schedule, 'guitar', loop);
    expect(got.filter((s) => s.clip === 0)).toEqual([{ clip: 0, at: 0, offset: 1, length: 10 }]);
    expect(got.filter((s) => s.clip === 2)).toEqual(loopSegments(schedule, loop).filter((s) => s.clip === 2));
  });
});
