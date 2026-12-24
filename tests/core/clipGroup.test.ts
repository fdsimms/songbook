import { describe, expect, it } from 'vitest';
import { canPickClip, copyClips, deleteClips, groupShift, moveClips, pickedClips, togglePicked } from '../../src/core/clipGroup';
import { newSong } from '../../src/core/song';
import type { Clip, Song, Track } from '../../src/core/types';

const NOW = new Date(2026, 11, 15, 12);
const LATER = new Date(2026, 11, 15, 13);
let n = 0;
const newId = () => `n${++n}`;

const clip = (id: string, start: number, length: number): Clip => ({ id, takeId: 'a', start, offset: 0, length });
const track = (id: string, clips: Clip[], extra: Partial<Track> = {}): Track => ({ id, name: id, volume: 1, pan: 0, muted: false, solo: false, clips, ...extra });
const song = (tracks: Track[]): Song => ({ ...newSong('Song', NOW), tracks });

const starts = (s: Song, trackIndex: number) => s.tracks[trackIndex].clips.map((c) => [c.start, c.length]);

describe('canPickClip', () => {
  it('picks a recording, not a Drums or note track clip made from its beats or notes', () => {
    const s = song([
      track('t', [clip('x', 0, 2)]),
      track('d', [clip('beats', 0, 8)], { drums: { pattern: [] } as unknown as Track['drums'] }),
      track('k', [clip('keys', 0, 8)], { notes: {} as Track['notes'] }),
    ]);
    expect(canPickClip(s, 'x')).toBe(true);
    expect(canPickClip(s, 'beats')).toBe(false);
    expect(canPickClip(s, 'keys')).toBe(false);
    expect(canPickClip(s, 'gone')).toBe(false);
  });
});

describe('togglePicked', () => {
  it('adds a clip, and takes it out again', () => {
    expect(togglePicked(['a'], 'b')).toEqual(['a', 'b']);
    expect(togglePicked(['a', 'b'], 'a')).toEqual(['b']);
  });
});

describe('pickedClips', () => {
  it('leaves out a picked clip the song no longer has', () => {
    const s = song([track('t', [clip('x', 0, 2), clip('y', 2, 2)])]);
    expect(pickedClips(s, ['y', 'gone']).map((c) => c.id)).toEqual(['y']);
  });
});

describe('copyClips', () => {
  it('puts three clips in a row again right after the last, with the same gaps', () => {
    const s = song([track('t', [clip('a', 1, 2), clip('b', 3, 3), clip('c', 7, 1), clip('later', 20, 2)])]);
    const out = copyClips(s, ['a', 'b', 'c'], true, newId, LATER);
    // The run is 1 to 8, so the copies start 7 seconds later.
    expect(starts(out.song, 0)).toEqual([[1, 2], [8, 2], [3, 3], [10, 3], [7, 1], [14, 1], [20, 2]]);
    expect(out.ids).toHaveLength(3);
    expect(pickedClips(out.song, out.ids).map((c) => c.start)).toEqual([8, 10, 14]);
    expect(out.song.updatedAt).toBe(LATER.toISOString());
  });

  it('keeps each copy on its own track, moved by the whole run across tracks', () => {
    const s = song([track('t', [clip('a', 0, 4)]), track('u', [clip('b', 2, 4)])]);
    const out = copyClips(s, ['a', 'b'], true, newId, LATER);
    expect(starts(out.song, 0)).toEqual([[0, 4], [6, 4]]);
    expect(starts(out.song, 1)).toEqual([[2, 4], [8, 4]]);
  });

  it('copies everything else about a clip (its fades and volume)', () => {
    const s = song([track('t', [{ ...clip('a', 0, 4), fadeIn: 0.5, db: -3 }])]);
    const out = copyClips(s, ['a'], true, newId, LATER);
    expect(out.song.tracks[0].clips[1]).toMatchObject({ start: 4, fadeIn: 0.5, db: -3, takeId: 'a' });
  });

  it('lays the copies over what is already there', () => {
    const s = song([track('t', [clip('a', 0, 2), clip('b', 3, 4)])]);
    const out = copyClips(s, ['a'], true, newId, LATER);
    // The copy of a goes at 2 to 4, over the start of b, which now starts under its end.
    expect(starts(out.song, 0).map(([start, length]) => [+start.toFixed(3), +(start + length).toFixed(3)])).toEqual([
      [0, 2],
      [3.98, 7],
      [2, 4],
    ]);
  });

  it('changes nothing when none of the picked clips is there', () => {
    const s = song([track('t', [clip('a', 0, 4)])]);
    expect(copyClips(s, ['gone'], true, newId, LATER)).toEqual({ song: s, ids: [] });
  });
});

describe('moveClips', () => {
  it('moves the picked clips together, across tracks, leaving the rest', () => {
    const s = song([track('t', [clip('a', 2, 1), clip('b', 5, 1)]), track('u', [clip('c', 3, 1)])]);
    const out = moveClips(s, ['a', 'c'], 1.5, true, newId, LATER);
    expect(starts(out, 0)).toEqual([[3.5, 1], [5, 1]]);
    expect(starts(out, 1)).toEqual([[4.5, 1]]);
  });

  it('stops at the start of the song so the gaps between them hold', () => {
    const s = song([track('t', [clip('a', 2, 1), clip('b', 5, 1)])]);
    expect(starts(moveClips(s, ['a', 'b'], -10, true, newId, LATER), 0)).toEqual([[0, 1], [3, 1]]);
  });

  it('lays the moved clips over what they land on, as one change', () => {
    const s = song([track('t', [clip('a', 0, 4), clip('b', 6, 2)])]);
    const out = moveClips(s, ['b'], -4, true, newId, LATER);
    // b now starts at 2, so a plays up to it and crossfades into it.
    expect(out.tracks[0].clips.map((c) => [c.id, +c.start.toFixed(3), +(c.start + c.length).toFixed(3)])).toEqual([
      ['a', 0, 2.02],
      ['b', 2, 4],
    ]);
  });

  it('returns the song as it was when nothing moves', () => {
    const s = song([track('t', [clip('a', 0, 1)])]);
    expect(moveClips(s, ['a'], -2, true, newId, LATER)).toBe(s);
  });
});

describe('groupShift', () => {
  it('holds a move left at the earliest clip reaching 0', () => {
    expect(groupShift([{ start: 3 }, { start: 1 }], -5)).toBe(-1);
    expect(groupShift([{ start: 3 }, { start: 1 }], 2)).toBe(2);
    expect(groupShift([], 2)).toBe(0);
  });
});

describe('deleteClips', () => {
  it('removes the picked clips from every track', () => {
    const s = song([track('t', [clip('a', 0, 1), clip('b', 1, 1)]), track('u', [clip('c', 0, 1)])]);
    const out = deleteClips(s, ['a', 'c'], LATER);
    expect(out.tracks.map((t) => t.clips.map((c) => c.id))).toEqual([['b'], []]);
  });
});
