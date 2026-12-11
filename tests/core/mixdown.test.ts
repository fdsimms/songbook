import { describe, expect, it } from 'vitest';
import { addMerge, levelGain, LEVEL_TARGET, mergedName, mergeGain, mergePlan, MOST_GAIN } from '../../src/core/mixdown';
import { newSong } from '../../src/core/song';
import type { Clip, Song, Take, Track } from '../../src/core/types';

const NOW = new Date(2026, 11, 11, 12);

function take(id: string, duration: number): Take {
  return { id, file: `audio/${id}.m4a`, name: id, duration, recordedAt: NOW.toISOString(), starred: false, note: '' };
}
function track(id: string, clips: Clip[], extra: Partial<Track> = {}): Track {
  return { id, name: id, volume: 1, pan: 0, muted: false, solo: false, clips, ...extra };
}
function clip(id: string, takeId: string, start: number, length: number): Clip {
  return { id, takeId, start, offset: 0, length };
}
function song(tracks: Track[], takes: Take[]): Song {
  return { ...newSong('T', NOW), tracks, takes };
}

describe('levelGain', () => {
  it('raises a quiet mix to the target', () => {
    expect(levelGain(0.445)).toBeCloseTo(2);
  });
  it('raises a very quiet one only so far', () => {
    expect(levelGain(0.01)).toBe(MOST_GAIN);
  });
  it('brings one that would clip down', () => {
    expect(levelGain(1.78) * 1.78).toBeCloseTo(LEVEL_TARGET);
  });
  it('leaves one already close alone', () => {
    expect(levelGain(0.95)).toBe(1);
    expect(levelGain(1)).toBe(1);
  });
  it('leaves silence alone', () => {
    expect(levelGain(0)).toBe(1);
    expect(levelGain(NaN)).toBe(1);
  });
});

describe('mergeGain', () => {
  it('only ever brings a merge down, and only when it would clip', () => {
    expect(mergeGain(0.3)).toBe(1);
    expect(mergeGain(2) * 2).toBeCloseTo(0.99);
  });
});

describe('mergePlan', () => {
  const s = song(
    [
      track('gtr', [clip('c1', 'a', 4, 10)], { volume: 0.5, muted: true }),
      track('vox', [clip('c2', 'b', 6, 8)], { pan: -0.5 }),
      track('bass', [clip('c3', 'c', 0, 20)], { solo: true }),
    ],
    [take('a', 10), take('b', 8), take('c', 20)],
  );

  it('mixes only the chosen tracks, from their first clip, whatever mute and solo say', () => {
    const plan = mergePlan(s, ['gtr', 'vox'])!;
    expect(plan.start).toBe(4);
    expect(plan.length).toBe(10);
    expect(plan.schedule.map((c) => [c.trackId, c.start])).toEqual([
      ['gtr', 0],
      ['vox', 2],
    ]);
    expect(plan.mix.map((m) => [m.trackId, m.gain, m.pan])).toEqual([
      ['gtr', 0.5, 0],
      ['vox', 1, -0.5],
    ]);
  });

  it('is nothing for tracks with no clips', () => {
    expect(mergePlan(song([track('empty', [])], []), ['empty'])).toBeNull();
    expect(mergePlan(s, [])).toBeNull();
  });
});

describe('addMerge', () => {
  it('adds the take on a new track after the merged ones, and mutes them', () => {
    const s = song(
      [track('gtr', [clip('c1', 'a', 4, 10)]), track('vox', [clip('c2', 'b', 6, 8)], { solo: true }), track('keys', [])],
      [take('a', 10), take('b', 8)],
    );
    const merged = take('m', 10);
    const out = addMerge(s, ['gtr', 'vox'], { ...merged, name: 'gtr + vox' }, 4, NOW);
    expect(out.tracks.map((t) => t.name)).toEqual(['gtr', 'vox', 'gtr + vox', 'keys']);
    expect(out.tracks.map((t) => t.muted)).toEqual([true, true, false, false]);
    expect(out.tracks.map((t) => t.solo)).toEqual([false, false, true, false]);
    expect(out.tracks[2].clips).toEqual([{ id: expect.any(String), takeId: 'm', start: 4, offset: 0, length: 10 }]);
    expect(out.takes.map((t) => t.id)).toEqual(['a', 'b', 'm']);
    expect(s.tracks[0].muted).toBe(false);
  });
});

describe('mergedName', () => {
  it('joins a few names, and gives up past three', () => {
    expect(mergedName([{ name: 'Guitar' }, { name: 'Vocal' }])).toBe('Guitar + Vocal');
    expect(mergedName([{ name: 'A' }, { name: 'B' }, { name: 'C' }, { name: 'D' }])).toBe('Merged tracks');
  });
});
