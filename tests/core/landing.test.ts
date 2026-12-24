import { describe, expect, it } from 'vitest';
import { EMPTY_HISTORY, recordEdit, redo, undo } from '../../src/core/history';
import { landed, type Landing } from '../../src/core/landing';
import { addTake, newSong } from '../../src/core/song';
import type { Clip, Song, Take, Track } from '../../src/core/types';

const NOW = new Date(2026, 11, 15, 12);
const LATER = new Date(2026, 11, 15, 13);
let n = 0;
const newId = () => `n${++n}`;
const take = (id: string): Take => ({ id, file: `audio/${id}.m4a`, name: id, duration: 10, recordedAt: NOW.toISOString(), starred: false, note: '' });
const clip = (id: string, takeId: string, start: number, length: number): Clip => ({ id, takeId, start, offset: 0, length });
const track = (id: string, clips: Clip[]): Track => ({ id, name: id, volume: 1, pan: 0, muted: false, solo: false, clips });
const song = (tracks: Track[], takes: Take[]): Song => ({ ...newSong('Song', NOW), takes, tracks });
const on = (trackId: string | null, takeId: string, start: number, length: number, input: string | null = null): Landing => {
  const c = { takeId, start, offset: 0, length };
  return { trackId, input, playing: c, whole: c };
};

/** A recording as the transport saves it: its take outside undo, then where it landed as a step. */
function recorded(before: Song, t: Take, landings: Landing[]) {
  const withTake = addTake(before, t, NOW);
  const after = landed(withTake, landings, [], newId, LATER);
  return { after, history: recordEdit(EMPTY_HISTORY, withTake, after, 0) };
}

describe('undoing a recording', () => {
  it('takes the clip off, puts back what it covered, and keeps the take', () => {
    const before = song([track('t', [clip('old', 'a', 0, 10)])], [take('a')]);
    const { after, history } = recorded(before, take('b'), [on('t', 'b', 4, 3)]);
    expect(after.tracks[0].clips.some((c) => c.takeId === 'b')).toBe(true);
    const back = undo(history, after, LATER)!;
    expect(back.song.tracks).toEqual(before.tracks);
    expect(back.song.takes.map((t) => t.id).sort()).toEqual(['a', 'b']);
    expect(redo(back.history, back.song, LATER)!.song.tracks).toEqual(after.tracks);
  });

  it('takes away a track made for it', () => {
    const { after, history } = recorded(song([], []), take('b'), [on(null, 'b', 0, 5)]);
    expect(after.tracks).toHaveLength(1);
    const back = undo(history, after, LATER)!.song;
    expect(back.tracks).toEqual([]);
    expect(back.takes).toHaveLength(1);
  });

  it('is one step for every input of an interface', () => {
    const before = song([track('t', [])], [take('b')]);
    const { after, history } = recorded(before, take('c'), [on('t', 'b', 0, 5), on('t', 'c', 0, 5, 'Input 2')]);
    expect(after.tracks.map((t) => [t.name, t.clips.length])).toEqual([['t', 1], ['Input 2', 1]]);
    expect(undo(history, after, LATER)!.song.tracks).toEqual(before.tracks);
  });
});

describe('landed', () => {
  it("goes on an input's own track when the song has one", () => {
    const s = song([track('t', []), track('Input 2', [])], [take('b')]);
    expect(landed(s, [on('t', 'b', 0, 5, 'Input 2')], [], newId, NOW).tracks.map((t) => t.clips.length)).toEqual([0, 1]);
  });

  it('makes a track when the one recorded on is gone', () => {
    expect(landed(song([], [take('b')]), [on('gone', 'b', 0, 5)], [], newId, NOW).tracks[0].clips).toHaveLength(1);
  });
});
