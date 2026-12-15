import { describe, expect, it } from 'vitest';
import { boardOf, pasteBoard, pasteCount, pasteTrack, pasteTracks, takesPaste } from '../../src/core/clipboard';
import { newSong } from '../../src/core/song';
import type { Clip, Song, Take, Track } from '../../src/core/types';

const NOW = new Date(2026, 11, 15, 12);
const LATER = new Date(2026, 11, 15, 13);
let n = 0;
const newId = () => `n${++n}`;

const clip = (id: string, start: number, length: number, takeId = 'a'): Clip => ({ id, takeId, start, offset: 0, length });
const track = (id: string, clips: Clip[], extra: Partial<Track> = {}): Track => ({ id, name: id, volume: 1, pan: 0, muted: false, solo: false, clips, ...extra });
const take = (id: string) => ({ id, file: `${id}.m4a` }) as Take;
const song = (tracks: Track[], takes = ['a', 'b']): Song => ({ ...newSong('Song', NOW), takes: takes.map(take), tracks });

const starts = (s: Song, trackIndex: number) => s.tracks[trackIndex].clips.map((c) => [c.start, c.length]);

describe('boardOf', () => {
  it('copies the picked clips with the track each came from, in song order', () => {
    const s = song([track('t1', [clip('x', 0, 2), clip('y', 4, 2)]), track('t2', [clip('z', 1, 1)])]);
    const board = boardOf(s, ['z', 'x']);
    expect(board?.songId).toBe(s.id);
    expect(board?.clips.map((c) => [c.trackId, c.clip.id])).toEqual([['t1', 'x'], ['t2', 'z']]);
  });

  it('is null when none of the picked clips is still there', () => {
    expect(boardOf(song([track('t', [])]), ['gone'])).toBeNull();
  });
});

describe('takesPaste', () => {
  it('takes clips on a track of recordings, not a Drums, note, group or reference track', () => {
    expect(takesPaste(track('t', []))).toBe(true);
    expect(takesPaste(track('d', [], { drums: {} as Track['drums'] }))).toBe(false);
    expect(takesPaste(track('k', [], { notes: {} as Track['notes'] }))).toBe(false);
    expect(takesPaste(track('g', [], { isGroup: true }))).toBe(false);
    expect(takesPaste(track('r', [], { reference: true }))).toBe(false);
  });
});

describe('pasteTracks', () => {
  const s = song([track('t1', [clip('x', 0, 2), clip('y', 4, 2)]), track('t2', [clip('z', 1, 1)]), track('d', [], { drums: {} as Track['drums'] })]);

  it('puts clips from one track onto the tapped track', () => {
    const board = boardOf(s, ['x', 'y'])!;
    expect([...pasteTracks(s, board, 't2')]).toEqual([['x', 't2'], ['y', 't2']]);
    expect(pasteTrack(s, board, 't2')?.id).toBe('t2');
  });

  it('puts them back on their own track with no track tapped, or one that cannot take them', () => {
    const board = boardOf(s, ['x', 'y'])!;
    expect(pasteTrack(s, board, null)?.id).toBe('t1');
    expect(pasteTrack(s, board, 'd')?.id).toBe('t1');
    expect(pasteTrack(s, board, 'gone')?.id).toBe('t1');
  });

  it('keeps clips from several tracks on their own tracks, whatever track is tapped', () => {
    const board = boardOf(s, ['x', 'z'])!;
    expect([...pasteTracks(s, board, 't2')]).toEqual([['x', 't1'], ['z', 't2']]);
    expect(pasteTrack(s, board, 't2')).toBeNull();
  });

  it('leaves out a clip whose recording or track is gone', () => {
    const board = boardOf(song([track('t1', [clip('x', 0, 2), clip('y', 4, 2, 'b')]), track('t2', [clip('z', 1, 1)])]), ['x', 'y', 'z'])!;
    const after = { ...song([track('t1', [])], ['a']), id: board.songId };
    expect([...pasteTracks(after, board, null)]).toEqual([['x', 't1']]);
    expect(pasteCount(after, board, null)).toBe(1);
  });

  it('pastes nothing into another song', () => {
    const board = boardOf(s, ['x'])!;
    const other = song([track('t1', [])]);
    expect(pasteCount(other, board, 't1')).toBe(0);
    expect(pasteBoard(other, board, 0, 't1', newId, LATER)).toEqual({ song: other, ids: [] });
  });
});

describe('pasteBoard', () => {
  it('pastes at the playhead with the same gaps, on the tapped track, as new clips', () => {
    const s = song([track('t1', [clip('x', 1, 2), clip('y', 4, 2)]), track('t2', [])]);
    const out = pasteBoard(s, boardOf(s, ['x', 'y'])!, 10, 't2', newId, LATER);
    expect(starts(out.song, 0)).toEqual([[1, 2], [4, 2]]);
    expect(starts(out.song, 1)).toEqual([[10, 2], [13, 2]]);
    expect(out.ids).toEqual(out.song.tracks[1].clips.map((c) => c.id));
    expect(out.ids).not.toContain('x');
    expect(out.song.updatedAt).toBe(LATER.toISOString());
  });

  it('can paste the same clipboard again, each time as new clips', () => {
    const s = song([track('t1', [clip('x', 0, 2)])]);
    const board = boardOf(s, ['x'])!;
    const once = pasteBoard(s, board, 4, null, newId, LATER);
    const twice = pasteBoard(once.song, board, 8, null, newId, LATER);
    expect(starts(twice.song, 0)).toEqual([[0, 2], [4, 2], [8, 2]]);
    expect(new Set(twice.song.tracks[0].clips.map((c) => c.id)).size).toBe(3);
  });

  it('keeps fades, trims and volume, and never pastes before the start', () => {
    const s = song([track('t1', [{ ...clip('x', 3, 2), offset: 0.5, fadeIn: 0.2, db: -3 }])]);
    const out = pasteBoard(s, boardOf(s, ['x'])!, -1, null, newId, LATER);
    expect(out.song.tracks[0].clips[1]).toMatchObject({ start: 0, offset: 0.5, length: 2, fadeIn: 0.2, db: -3 });
  });
});
