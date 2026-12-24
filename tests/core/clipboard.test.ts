import { describe, expect, it } from 'vitest';
import { boardOf, pasteBoard, pasteCount, pasteTargets, pasteTrack, takesPaste, takesToBring } from '../../src/core/clipboard';
import { newSong } from '../../src/core/song';
import type { Clip, Song, Take, Track } from '../../src/core/types';

const NOW = new Date(2026, 11, 15, 12);
const LATER = new Date(2026, 11, 15, 13);
let n = 0;
const newId = () => `n${++n}`;

const clip = (id: string, start: number, length: number, takeId = 'a'): Clip => ({ id, takeId, start, offset: 0, length });
const track = (id: string, clips: Clip[], extra: Partial<Track> = {}): Track => ({ id, name: id, volume: 1, pan: 0, muted: false, solo: false, clips, ...extra });
const take = (id: string) => ({ id, file: `audio/${id}.m4a` }) as Take;
const song = (tracks: Track[], takes = ['a', 'b']): Song => ({ ...newSong('Song', NOW), takes: takes.map(take), tracks });

const tracksOf = (m: Map<string, { id: string }>) => [...m].map(([clip, t]) => [clip, t.id]);
const starts = (s: Song, trackIndex: number) => s.tracks[trackIndex].clips.map((c) => [c.start, c.length]);

describe('boardOf', () => {
  it('copies the picked clips with the track each came from, in song order, and the recordings they play', () => {
    const s = song([track('t1', [clip('x', 0, 2), clip('y', 4, 2)]), track('t2', [clip('z', 1, 1, 'b')])], ['a', 'b', 'c']);
    const board = boardOf(s, ['z', 'x']);
    expect(board?.songId).toBe(s.id);
    expect(board?.clips.map((c) => [c.trackId, c.trackName, c.clip.id])).toEqual([['t1', 't1', 'x'], ['t2', 't2', 'z']]);
    expect(board?.takes.map((t) => t.id)).toEqual(['a', 'b']);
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

describe('pasteTargets', () => {
  const s = song([track('t1', [clip('x', 0, 2), clip('y', 4, 2)]), track('t2', [clip('z', 1, 1)]), track('d', [], { drums: {} as Track['drums'] })]);

  it('puts clips from one track onto the tapped track', () => {
    const board = boardOf(s, ['x', 'y'])!;
    expect(tracksOf(pasteTargets(s, board, 't2'))).toEqual([['x', 't2'], ['y', 't2']]);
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
    expect(tracksOf(pasteTargets(s, board, 't2'))).toEqual([['x', 't1'], ['z', 't2']]);
    expect(pasteTrack(s, board, 't2')).toBeNull();
  });

  it('leaves out a clip whose recording or track is gone', () => {
    const board = boardOf(song([track('t1', [clip('x', 0, 2), clip('y', 4, 2, 'b')]), track('t2', [clip('z', 1, 1)])]), ['x', 'y', 'z'])!;
    const after = { ...song([track('t1', [])], ['a']), id: board.songId };
    expect(tracksOf(pasteTargets(after, board, null))).toEqual([['x', 't1']]);
    expect(pasteCount(after, board, null)).toBe(1);
  });

});

describe('pasteBoard', () => {
  it('pastes at the playhead with the same gaps, on the tapped track, as new clips', () => {
    const s = song([track('t1', [clip('x', 1, 2), clip('y', 4, 2)]), track('t2', [])]);
    const out = pasteBoard(s, boardOf(s, ['x', 'y'])!, 10, 't2', true, newId, LATER);
    expect(starts(out.song, 0)).toEqual([[1, 2], [4, 2]]);
    expect(starts(out.song, 1)).toEqual([[10, 2], [13, 2]]);
    expect(out.ids).toEqual(out.song.tracks[1].clips.map((c) => c.id));
    expect(out.ids).not.toContain('x');
    expect(out.song.updatedAt).toBe(LATER.toISOString());
  });

  it('can paste the same clipboard again, each time as new clips', () => {
    const s = song([track('t1', [clip('x', 0, 2)])]);
    const board = boardOf(s, ['x'])!;
    const once = pasteBoard(s, board, 4, null, true, newId, LATER);
    const twice = pasteBoard(once.song, board, 8, null, true, newId, LATER);
    expect(starts(twice.song, 0)).toEqual([[0, 2], [4, 2], [8, 2]]);
    expect(new Set(twice.song.tracks[0].clips.map((c) => c.id)).size).toBe(3);
  });

  it('lays the pasted clips over what already plays there', () => {
    const s = song([track('t1', [clip('x', 0, 2), clip('long', 3, 10)])]);
    const out = pasteBoard(s, boardOf(s, ['x'])!, 5, null, true, newId, LATER);
    // Pasted at 5 to 7, inside the long clip, which is split around it.
    expect(starts(out.song, 0).map(([start, length]) => [+start.toFixed(3), +(start + length).toFixed(3)])).toEqual([
      [0, 2],
      [3, 5.02],
      [6.98, 13],
      [5, 7],
    ]);
  });

  it('keeps fades, trims and volume, and never pastes before the start', () => {
    const s = song([track('t1', [{ ...clip('x', 3, 2), offset: 0.5, fadeIn: 0.2, db: -3 }])]);
    const out = pasteBoard(s, boardOf(s, ['x'])!, -1, null, true, newId, LATER);
    expect(out.song.tracks[0].clips[1]).toMatchObject({ start: 0, offset: 0.5, length: 2, fadeIn: 0.2, db: -3 });
  });
});

describe('pasting into another song', () => {
  const from = song([track('v1', [clip('x', 1, 2), clip('y', 4, 2, 'b')], { name: 'Vocals' }), track('g1', [clip('z', 2, 1, 'c')], { name: 'Guitar' })], ['a', 'b', 'c']);
  const to = () => song([track('k', [], { name: 'Vocals' })], []);

  it('puts clips from one track onto the tapped track, bringing their recordings', () => {
    const board = boardOf(from, ['x', 'y'])!;
    const s = to();
    expect(pasteTrack(s, board, 'k')).toEqual({ id: 'k', name: 'Vocals', isNew: false });
    expect(takesToBring(s, board, 'k').map((t) => t.id)).toEqual(['a', 'b']);
    const out = pasteBoard(s, board, 8, 'k', true, newId, LATER);
    expect(out.song.takes.map((t) => t.id)).toEqual(['a', 'b']);
    expect(starts(out.song, 0)).toEqual([[8, 2], [11, 2]]);
  });

  it('makes each track the clips came from, named as it was unless the song has the name', () => {
    const board = boardOf(from, ['x', 'z'])!;
    const s = to();
    expect(pasteTrack(s, board, 'k')).toBeNull();
    const out = pasteBoard(s, board, 0, 'k', true, newId, LATER);
    expect(out.song.tracks.map((t) => [t.id, t.name])).toEqual([['k', 'Vocals'], ['v1', 'Vocals 2'], ['g1', 'Guitar']]);
    expect(out.song.tracks[1].clips.map((c) => c.start)).toEqual([0]);
    expect(out.song.tracks[2].clips.map((c) => c.start)).toEqual([1]);
    // Pasted again: onto the same tracks, and the recordings are already there.
    expect(takesToBring(out.song, board, null)).toEqual([]);
    const again = pasteBoard(out.song, board, 10, null, true, newId, LATER);
    expect(again.song.tracks).toHaveLength(3);
    expect(again.song.takes).toHaveLength(2);
    expect(again.song.tracks[1].clips).toHaveLength(2);
  });

  it('puts clips from one track on a new one when nothing that can take them is tapped', () => {
    const board = boardOf(from, ['x'])!;
    const s = song([track('d', [], { drums: {} as Track['drums'] })], []);
    expect(pasteTrack(s, board, 'd')).toEqual({ id: 'v1', name: 'Vocals', isNew: true });
  });

  it('leaves out a reference recording, which belongs to its own song', () => {
    const withRef = { ...from, takes: [...from.takes, { ...take('r'), reference: true as const }], tracks: [...from.tracks, track('r1', [clip('ref', 0, 30, 'r')], { reference: true })] };
    const board = boardOf(withRef, ['x', 'ref'])!;
    expect(pasteCount(to(), board, null)).toBe(1);
    expect(takesToBring(to(), board, null).map((t) => t.id)).toEqual(['a']);
  });
});
