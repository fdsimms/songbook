import { describe, expect, it } from 'vitest';
import { MAX_REVERSE_SECONDS, reverseRefusal, reverseSamples, reversedClip, reversedTakeName, reversedTakeNote, sameStretch, playReversed } from '../../src/core/reverse';
import { addClip, addTrack, newSong, newTrack } from '../../src/core/song';
import type { Clip } from '../../src/core/types';

const NOW = new Date(2026, 11, 11, 12);
const clip: Clip = { id: 'c1', takeId: 'a', start: 4, offset: 1.5, length: 6, fadeIn: 0.5, fadeOut: 2, db: 3 };

describe('reverse', () => {
  it('plays the samples backward without touching the take', () => {
    const left = Float32Array.of(0.1, 0.2, 0.3);
    const out = reverseSamples([left, Float32Array.of(1, 0, -1)]);
    expect(Array.from(out[0])).toEqual([Float32Array.of(0.3)[0], Float32Array.of(0.2)[0], Float32Array.of(0.1)[0]]);
    expect(Array.from(out[1])).toEqual([-1, 0, 1]);
    expect(left[0]).toBeCloseTo(0.1);
    expect(reverseSamples([])).toEqual([]);
  });

  it('is its own inverse', () => {
    const ch = Float32Array.of(0.5, -0.25, 0.75, 0);
    expect(Array.from(reverseSamples(reverseSamples([ch]))[0])).toEqual(Array.from(ch));
  });

  it('names the take and says where it came from', () => {
    expect(reversedTakeName({ name: 'Guitar' })).toBe('Guitar (reversed)');
    expect(reversedTakeNote({ name: 'Guitar' })).toBe('Made from Guitar, played backward.');
  });

  it('refuses a clip that is too long', () => {
    expect(reverseRefusal({ length: 30 }, { name: 'Guitar' })).toBeNull();
    expect(reverseRefusal({ length: MAX_REVERSE_SECONDS + 1 }, { name: 'Guitar' })).toContain('Guitar');
  });

  it('plays the whole new take from where the clip started, with the fades turned round and the volume kept', () => {
    expect(reversedClip(clip, { id: 'b', duration: 6 })).toEqual({ id: 'c1', takeId: 'b', start: 4, offset: 0, length: 6, fadeIn: 2, fadeOut: 0.5, db: 3 });
  });

  it('leaves out a fade the clip did not have', () => {
    const out = reversedClip({ id: 'c', takeId: 'a', start: 0, offset: 1, length: 3, fadeOut: 1 }, { id: 'b', duration: 3 });
    expect(out).toEqual({ id: 'c', takeId: 'b', start: 0, offset: 0, length: 3, fadeIn: 1 });
    expect('fadeOut' in out).toBe(false);
  });

  it('puts the reversed take on the clip, only while the clip still plays what it was made from', () => {
    const track = { ...newTrack('Guitar', NOW), id: 't' };
    const song = addClip(addTrack(newSong('Song', NOW), track, NOW), 't', clip, NOW);
    const done = playReversed(song, clip, { id: 'b', duration: 6 }, NOW);
    expect(done.tracks[0].clips[0]).toMatchObject({ takeId: 'b', offset: 0, length: 6, start: 4 });
    const trimmed = { ...song, tracks: [{ ...song.tracks[0], clips: [{ ...clip, length: 5 }] }] };
    expect(playReversed(trimmed, clip, { id: 'b', duration: 6 }, NOW)).toBe(trimmed);
    expect(playReversed({ ...song, tracks: [] }, clip, { id: 'b', duration: 6 }, NOW).tracks).toEqual([]);
    expect(sameStretch(clip, { takeId: 'a', offset: 1.5, length: 6 })).toBe(true);
    expect(sameStretch(clip, { ...clip, offset: 2 })).toBe(false);
  });
});
