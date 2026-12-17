import { describe, expect, it } from 'vitest';
import { laidOver, layOver } from '../../src/core/overlap';
import { PUNCH_FADE } from '../../src/core/punch';
import { newSong } from '../../src/core/song';
import type { Clip, Song, Track } from '../../src/core/types';

const NOW = new Date(2026, 11, 15, 12);
let n = 0;
const newId = () => `n${++n}`;
const clip = (id: string, start: number, length: number, offset = 0): Clip => ({ id, takeId: id, start, offset, length });
const track = (id: string, clips: Clip[], extra: Partial<Track> = {}): Track => ({ id, name: id, volume: 1, pan: 0, muted: false, solo: false, clips, ...extra });
const song = (tracks: Track[]): Song => ({ ...newSong('Song', NOW), tracks });
const shape = (clips: readonly Clip[]) => clips.map((c) => [c.id, +c.start.toFixed(4), +(c.start + c.length).toFixed(4), c.fadeIn ?? 0, c.fadeOut ?? 0]);

describe('layOver', () => {
  it('splits a clip the new one lands inside, crossfading inside the new one at each edge', () => {
    const out = layOver([clip('a', 0, 10), clip('new', 4, 2)], [clip('new', 4, 2)], newId);
    expect(shape(out)).toEqual([
      ['a', 0, 4 + PUNCH_FADE, 0, PUNCH_FADE],
      [expect.any(String), 6 - PUNCH_FADE, 10, PUNCH_FADE, 0],
      ['new', 4, 6, PUNCH_FADE, PUNCH_FADE],
    ]);
    // The second part plays on from where it was in the recording.
    expect(out[1].offset).toBeCloseTo(6 - PUNCH_FADE);
  });

  it('trims a clip the new one covers the end of, and takes away one it covers whole', () => {
    const out = layOver([clip('a', 0, 5), clip('b', 6, 1), clip('new', 4, 4)], [clip('new', 4, 4)], newId);
    expect(shape(out)).toEqual([
      ['a', 0, 4 + PUNCH_FADE, 0, PUNCH_FADE],
      ['new', 4, 8, PUNCH_FADE, 0],
    ]);
  });

  it('changes nothing when laid over again, so the new clip never creeps', () => {
    const once = layOver([clip('a', 0, 10), clip('new', 4, 2)], [clip('new', 4, 2)], newId);
    const twice = layOver(once, [once.find((c) => c.id === 'new')!], newId);
    expect(shape(twice)).toEqual(shape(once));
  });

  it('leaves an overlap shorter than half a crossfade, as a punch leaves at its joins', () => {
    const clips = [clip('a', 0, 4.005), clip('new', 4, 2)];
    expect(shape(layOver(clips, [clips[1]], newId))).toEqual(shape(clips));
  });
});

describe('laidOver', () => {
  it('lays the clips over the rest on their own tracks, drums and note tracks too', () => {
    const s = song([track('t', [clip('a', 0, 10), clip('new', 2, 2)])]);
    const out = laidOver(s, ['new'], newId);
    expect(out.tracks[0].clips.map((c) => c.id)).toEqual(['a', expect.any(String), 'new']);
    // A Drums track's clips are windows (offset = start), so the one cut under the moved clip stays a window.
    const drums = song([track('d', [clip('beat', 0, 10), clip('beat2', 2, 2)].map((c) => ({ ...c, offset: c.start })), { drums: { beats: {} } as Track['drums'] })]);
    const laid = laidOver(drums, ['beat2'], newId).tracks[0].clips;
    expect(laid.length).toBeGreaterThan(2);
    expect(laid.every((c) => c.offset === c.start)).toBe(true);
  });

  it('is the same song when nothing is under the clips', () => {
    const s = song([track('t', [clip('a', 0, 2), clip('new', 3, 2)])]);
    expect(laidOver(s, ['new'], newId)).toBe(s);
  });
});
