import { describe, expect, it } from 'vitest';
import { describeStep, EMPTY_HISTORY, recordEdit, redo, touches, undo, type History } from '../../src/core/history';
import { clipsToTrack } from '../../src/core/clipToTrack';
import { addTake, editSong, editTrack, newSong, removeClip, replaceClip, takeToNewTrack } from '../../src/core/song';
import { moveClip } from '../../src/core/timeline';
import type { Song, Take } from '../../src/core/types';
import { addRoom, setRoom } from '../../src/core/realRoom';
import { recordedRoom, songInARoom } from '../support/realRoom';
import { atRecordedSpeed } from '../../src/core/stretch';
import { stretchedTo, unstretched } from '../support/stretched';

const T0 = new Date(2026, 11, 11, 12);
const at = (s: number) => new Date(2026, 11, 11, 12, 0, s);

function take(id: string): Take {
  return { id, file: `audio/${id}.m4a`, name: id, duration: 8, recordedAt: T0.toISOString(), starred: false, note: '' };
}

function base(): Song {
  return takeToNewTrack(addTake(newSong('Song', T0), take('a'), T0), 'a', T0);
}

/** Applies an edit the way useSong does: records it, and returns both. */
function edit(h: History, song: Song, fn: (s: Song) => Song, ms: number): [History, Song] {
  const next = fn(song);
  return [recordEdit(h, song, next, ms), next];
}

describe('touches', () => {
  it('names the fields and list items an edit changed', () => {
    const s = base();
    expect(touches(s, editSong(s, { lyrics: 'la' }, at(1)))).toBe('lyrics');
    const trackId = s.tracks[0].id;
    expect(touches(s, editTrack(s, trackId, { muted: true }, at(1)))).toBe(`tracks:${trackId}`);
    expect(touches(s, { ...s, updatedAt: at(5).toISOString() })).toBe('');
  });
});

describe('undo and redo', () => {
  it('undoes an edit and redoes it', () => {
    const s = base();
    const clip = s.tracks[0].clips[0];
    const [h, moved] = edit(EMPTY_HISTORY, s, (x) => replaceClip(x, moveClip(clip, 2), at(1)), 1000);
    const u = undo(h, moved, at(2))!;
    expect(u.song.tracks[0].clips[0].start).toBe(0);
    expect(u.history.undo).toHaveLength(0);
    const r = redo(u.history, u.song, at(3))!;
    expect(r.song.tracks[0].clips[0].start).toBe(2);
    expect(r.history.redo).toHaveLength(0);
    expect(undo(EMPTY_HISTORY, s, at(4))).toBeNull();
    expect(redo(EMPTY_HISTORY, s, at(4))).toBeNull();
  });

  it('keeps what happened since the edit: a take recorded is not undone with it', () => {
    const s = base();
    const [h, typed] = edit(EMPTY_HISTORY, s, (x) => editSong(x, { lyrics: 'first line' }, at(1)), 1000);
    // A recording is not an edit: it changes the song without a step.
    const recorded = addTake(typed, take('b'), at(5));
    const u = undo(h, recorded, at(6))!;
    expect(u.song.lyrics).toBe('');
    expect(u.song.takes.map((t) => t.id)).toEqual(['a', 'b']);
  });

  it('puts back a removed clip, and takes away an added track', () => {
    const s = base();
    const clipId = s.tracks[0].clips[0].id;
    const [h1, removed] = edit(EMPTY_HISTORY, s, (x) => removeClip(x, clipId, at(1)), 1000);
    expect(undo(h1, removed, at(2))!.song.tracks[0].clips.map((c) => c.id)).toEqual([clipId]);
    const [h2, added] = edit(EMPTY_HISTORY, s, (x) => takeToNewTrack(x, 'a', at(1)), 1000);
    expect(added.tracks).toHaveLength(2);
    expect(undo(h2, added, at(2))!.song.tracks).toHaveLength(1);
  });

  it('runs typing together into one step, but not edits to different things', () => {
    let h = EMPTY_HISTORY;
    let s = base();
    [h, s] = edit(h, s, (x) => editSong(x, { lyrics: 'L' }, at(1)), 1000);
    [h, s] = edit(h, s, (x) => editSong(x, { lyrics: 'Le' }, at(1)), 1500);
    [h, s] = edit(h, s, (x) => editSong(x, { lyrics: 'Leave' }, at(2)), 2200);
    expect(h.undo).toHaveLength(1);
    [h, s] = edit(h, s, (x) => editSong(x, { title: 'New' }, at(2)), 2300);
    expect(h.undo).toHaveLength(2);
    // A pause starts a new step.
    [h, s] = edit(h, s, (x) => editSong(x, { title: 'Newer' }, at(9)), 9000);
    expect(h.undo).toHaveLength(3);
    const u = undo(h, s, at(10))!;
    expect(u.song.title).toBe('New');
    const u2 = undo(u.history, u.song, at(11))!;
    const u3 = undo(u2.history, u2.song, at(12))!;
    expect([u3.song.title, u3.song.lyrics]).toEqual(['Song', '']);
  });

  it('a new edit clears redo', () => {
    let h = EMPTY_HISTORY;
    let s = base();
    [h, s] = edit(h, s, (x) => editSong(x, { key: 'G' }, at(1)), 1000);
    const u = undo(h, s, at(2))!;
    const [h2] = edit(u.history, u.song, (x) => editSong(x, { bpm: 90 }, at(3)), 3000);
    expect(h2.redo).toHaveLength(0);
  });
});

describe('describeStep', () => {
  it('names a clip stretched, stretched again and put back, not the sounds made for it', () => {
    const plain = unstretched();
    const once = stretchedTo(5);
    expect(describeStep(plain, once)).toBe('Stretched a clip on Vocal');
    expect(describeStep(once, stretchedTo(3, 's2', once))).toBe('Stretched a clip on Vocal');
    expect(describeStep(once, atRecordedSpeed(once, once.tracks[0].clips[0], () => 'n', at(1)))).toBe('Put a clip on Vocal back to its recorded speed');
  });

  it('names the one thing an edit changed', () => {
    const s = base();
    const t = s.tracks[0];
    expect(describeStep(s, editSong(s, { lyrics: 'la' }, at(1)))).toBe('Changed the lyrics');
    expect(describeStep(s, editTrack(s, t.id, { muted: true }, at(1)))).toBe(`Muted ${t.name}`);
    expect(describeStep(s, editTrack(s, t.id, { volume: 0.5 }, at(1)))).toBe(`Changed ${t.name} volume`);
    expect(describeStep(s, replaceClip(s, moveClip(t.clips[0], 2), at(1)))).toBe(`Moved a clip on ${t.name}`);
    expect(describeStep(editTrack(s, t.id, { muted: true }, at(1)), s)).toBe(`Unmuted ${t.name}`);
  });

  it('names a clip carried to another track as the one edit it is, and takes it back', () => {
    const s = takeToNewTrack(addTake(base(), take('b'), T0), 'b', T0);
    const [a, b] = s.tracks;
    const moved = clipsToTrack(s, [a.clips[0].id], b.id, 20, true, () => 'x', at(1));
    expect(describeStep(s, moved)).toBe(`Moved a clip to ${b.name}`);
    expect(describeStep(s, clipsToTrack(s, [a.clips[0].id], null, 0, true, () => 'x', at(1)))).toBe('Moved a clip to Track 3');
    const [h] = [recordEdit(EMPTY_HISTORY, s, moved, 0)];
    const back = undo(h, moved, at(2))!;
    expect(back.song.tracks).toEqual(s.tracks);
    expect(redo(back.history, back.song, at(3))!.song.tracks).toEqual(moved.tracks);
  });

  it('counts several changes and handles added and removed items', () => {
    const s = base();
    const t = s.tracks[0];
    expect(describeStep(s, editSong(editTrack(s, t.id, { muted: true }, at(1)), { lyrics: 'la' }, at(1)))).toBe('2 changes');
    expect(describeStep(s, { ...s, tracks: [] })).toBe(`Removed ${t.name}`);
    expect(describeStep({ ...s, tracks: [] }, s)).toBe(`Added ${t.name}`);
    expect(describeStep(s, { ...s, updatedAt: at(5).toISOString() })).toBe('Changed the song');
  });
});

describe('one gesture, several edits', () => {
  const two = () => {
    const s = base();
    return { ...s, tracks: [s.tracks[0], { ...s.tracks[0], id: 'other' }] };
  };
  const vol = (s: Song, id: string, volume: number, u: number): Song => ({ ...s, updatedAt: at(u).toISOString(), tracks: s.tracks.map((t) => (t.id === id ? { ...t, volume } : t)) });

  it('is one step when the edits share a group, even for different tracks', () => {
    const s0 = two();
    const s1 = vol(s0, s0.tracks[0].id, 0.5, 1);
    const s2 = vol(s1, 'other', 0.25, 9);
    let h = recordEdit(EMPTY_HISTORY, s0, s1, 0, 7);
    h = recordEdit(h, s1, s2, 9000, 7);
    expect(h.undo).toHaveLength(1);
    expect(h.undo[0].before).toBe(s0);
    expect(h.undo[0].after).toBe(s2);
  });
  it('stays two steps with no group', () => {
    const s0 = two();
    const s1 = vol(s0, s0.tracks[0].id, 0.5, 1);
    const s2 = vol(s1, 'other', 0.25, 2);
    let h = recordEdit(EMPTY_HISTORY, s0, s1, 0);
    h = recordEdit(h, s1, s2, 100);
    expect(h.undo).toHaveLength(2);
  });
});

describe('Real room', () => {
  it('is named when it changes, and undone', () => {
    const s = songInARoom();
    const [h, off] = edit(EMPTY_HISTORY, s, (x) => setRoom(x, 'v', { on: false }, at(1)), 1000);
    expect(describeStep(s, off)).toBe('Changed Vocal Real room');
    expect(undo(h, off, at(2))!.song.tracks[0].room).toEqual(s.tracks[0].room);
  });

  it('keeps a room recorded meanwhile when something before it is undone', () => {
    const s = songInARoom();
    const [h, off] = edit(EMPTY_HISTORY, s, (x) => setRoom(x, 'v', { on: false }, at(1)), 1000);
    // Recorded outside undo, as a take is (src/state/realRoom.ts).
    const recorded = addRoom(off, 'v', recordedRoom('jar', 'Glass jar', 1), at(2));
    const back = undo(h, recorded, at(3))!.song;
    expect(back.tracks[0].room?.on).toBe(true);
    expect(back.tracks[0].rooms?.map((r) => r.id)).toEqual(['stair', 'jar']);
  });
});
