import { describe, expect, it } from 'vitest';
import { EMPTY_HISTORY, recordEdit, redo, undo } from '../../src/core/history';
import { mergeConflict, mergeSong } from '../../src/core/merge';
import { addNote, deleteNotes, duplicateNotes, editNotes, MIN_NOTE_LENGTH, moveNotes, newNoteTrack, notesEnd, parseNoteTrack, quantizeNotes, resizeNote, shiftVelocity, transposeNotes } from '../../src/core/noteTrack';
import { newSong, parseSong, serializeSong } from '../../src/core/song';
import type { Note, Song } from '../../src/core/types';

const T0 = new Date(2026, 11, 11, 12);
const T1 = new Date(2026, 11, 11, 12, 5);
const T2 = new Date(2026, 11, 11, 12, 6);

const note = (id: string, pitch: number, start: number, length = 0.5, velocity = 90): Note => ({ id, pitch, start, length, velocity });

function withTrack(notes: Note[] = []): { song: Song; trackId: string } {
  const track = newNoteTrack('Keys', T0);
  const song = { ...newSong('Song', T0), tracks: [{ ...track, notes: { notes } }] };
  return { song, trackId: track.id };
}

const notesIn = (s: Song) => s.tracks[0].notes!.notes;

describe('operations', () => {
  it('adds a note in order with a default velocity and clamps it into range', () => {
    const a = addNote([], { pitch: 200, start: -1, length: 0 }, T0, 'a');
    expect(a.note).toEqual({ id: 'a', pitch: 127, start: 0, length: MIN_NOTE_LENGTH, velocity: 90 });
    const b = addNote(a.notes, { pitch: 60, start: 0, length: 1, velocity: 40 }, T0, 'b');
    expect(b.notes.map((n) => n.id)).toEqual(['b', 'a']);
  });

  it('gives notes added at the same instant different ids', () => {
    const a = addNote([], { pitch: 60, start: 0, length: 1 }, T0).note.id;
    const b = addNote([], { pitch: 60, start: 0, length: 1 }, T0).note.id;
    expect(a).not.toBe(b);
  });

  it('moves a group in time and pitch, stopping together at the edges', () => {
    const notes = [note('a', 60, 0.5), note('b', 125, 1)];
    const moved = moveNotes(notes, ['a', 'b'], { seconds: -2, semitones: 5 });
    expect(moved.map((n) => [n.start, n.pitch])).toEqual([[0, 62], [0.5, 127]]);
    expect(moveNotes(notes, ['zzz'], { seconds: 1 })).toEqual(notes);
  });

  it('resizes a note, never below the shortest length', () => {
    const notes = [note('a', 60, 1, 1)];
    expect(resizeNote(notes, 'a', 0)[0].length).toBe(MIN_NOTE_LENGTH);
  });

  it('turns notes up together, deletes and transposes', () => {
    const notes = [note('a', 60, 0), note('b', 126, 1)];
    expect(shiftVelocity(notes, ['a'], 500)[0].velocity).toBe(127);
    expect(shiftVelocity([note('a', 60, 0), { ...note('b', 62, 0), velocity: 40 }, note('c', 64, 0)], ['a', 'b'], -10).map((n) => n.velocity)).toEqual([80, 30, 90]);
    expect(deleteNotes(notes, ['a']).map((n) => n.id)).toEqual(['b']);
    expect(transposeNotes(notes, 12).map((n) => n.pitch)).toEqual([61, 127]);
    expect(transposeNotes(notes, -12, ['a'])[0].pitch).toBe(48);
  });

  it('duplicates notes later with new ids', () => {
    const { notes, added } = duplicateNotes([note('a', 60, 0), note('b', 62, 0.5)], ['a', 'b'], 4, T0);
    expect(notes).toHaveLength(4);
    expect(added.map((n) => n.start)).toEqual([4, 4.5]);
    expect(new Set(notes.map((n) => n.id)).size).toBe(4);
  });

  it('ends where its last note does', () => {
    const notes = [note('a', 60, 0, 1), note('b', 62, 1, 1), note('c', 64, 3, 1)];
    expect(notesEnd(notes)).toBe(4);
    expect(notesEnd([])).toBe(0);
  });
});

describe('quantizeNotes', () => {
  // 120 bpm: a beat is 0.5 s, an eighth note 0.25 s.
  it('puts starts exactly on the grid at full strength and keeps lengths', () => {
    const out = quantizeNotes([note('a', 60, 0.28, 0.4), note('b', 62, 0.49)], { bpm: 120, unit: 4, grid: 0.5, swing: 0, strength: 1, ends: false, origin: 0 });
    expect(out.map((n) => n.start)).toEqual([0.25, 0.5]);
    expect(out[0].length).toBe(0.4);
  });

  it('moves part of the way at lower strength and only the chosen notes', () => {
    const out = quantizeNotes([note('a', 60, 0.3), note('b', 62, 0.3)], { bpm: 120, unit: 4, grid: 0.5, swing: 0, strength: 0.5, ends: false, origin: 0, ids: ['a'] });
    expect(out.find((n) => n.id === 'a')!.start).toBeCloseTo(0.275);
    expect(out.find((n) => n.id === 'b')!.start).toBe(0.3);
  });

  it('swings eighth notes but not a beat grid', () => {
    const swung = quantizeNotes([note('a', 60, 0.26)], { bpm: 120, unit: 4, grid: 0.5, swing: 0.2, strength: 1, ends: false, origin: 0 });
    expect(swung[0].start).toBeCloseTo(0.25 + 0.2 * 0.25);
    const beat = quantizeNotes([note('a', 60, 0.26)], { bpm: 120, unit: 4, grid: 1, swing: 0.2, strength: 1, ends: false, origin: 0 });
    expect(beat[0].start).toBeCloseTo(0.5);
  });

  it('counts the grid from bar 1', () => {
    // Bar 1 at 0.1 s: the eighths are at 0.1, 0.35, 0.6...
    const out = quantizeNotes([note('a', 60, 0.3)], { bpm: 120, unit: 4, grid: 0.5, swing: 0, strength: 1, ends: false, origin: 0.1 });
    expect(out[0].start).toBeCloseTo(0.35);
  });

  it('moves ends too, never to where the note starts', () => {
    const how = { bpm: 120, unit: 4, grid: 0.5, swing: 0, strength: 1, ends: true, origin: 0 };
    // From 0.28 to 0.68: it starts on 0.25 and ends on 0.75. A note a tenth of a second long still gets a step.
    const [long, short] = quantizeNotes([note('a', 60, 0.28, 0.4), note('b', 62, 1.02, 0.05)], how);
    expect([long.start, long.length]).toEqual([0.25, 0.5]);
    expect([short.start, short.length]).toEqual([1, 0.25]);
    // Half the way there, each end goes half as far.
    const half = quantizeNotes([note('a', 60, 0.28, 0.4)], { ...how, strength: 0.5 })[0];
    expect(half.start).toBeCloseTo(0.265);
    expect(half.start + half.length).toBeCloseTo(0.715);
    const same = note('c', 60, 0.5, 0.25);
    expect(quantizeNotes([same], how)[0]).toBe(same);
  });

  it('does nothing without a tempo', () => {
    const notes = [note('a', 60, 0.3)];
    expect(quantizeNotes(notes, { bpm: 0, unit: 4, grid: 0.5, swing: 0, strength: 1, ends: false, origin: 0 })).toEqual(notes);
  });
});

describe('editNotes', () => {
  it('edits a note track and leaves the song alone when nothing changes or the track is not one', () => {
    const { song, trackId } = withTrack([note('a', 60, 0)]);
    const next = editNotes(song, trackId, (n) => moveNotes(n, ['a'], { seconds: 1 }), T1);
    expect(notesIn(next)[0].start).toBe(1);
    expect(next.updatedAt).toBe(T1.toISOString());
    expect(editNotes(song, trackId, (n) => n, T1)).toBe(song);
    expect(editNotes(song, 'nope', (n) => n.slice(1), T1)).toBe(song);
  });
});

describe('reading a song file', () => {
  it('round trips through the song file', () => {
    const { song } = withTrack([note('a', 60, 0), note('b', 64, 1.5, 0.25, 30)]);
    expect(notesIn(parseSong(serializeSong(song)))).toEqual(notesIn(song));
  });

  it('reads an old song with no notes as it was', () => {
    const song = newSong('Old', T0);
    const read = parseSong(serializeSong(song));
    expect(read.tracks.every((t) => t.notes === undefined)).toBe(true);
  });

  it('brings bad notes into range and drops unusable ones', () => {
    const parsed = parseNoteTrack({ notes: [{ id: 'a', pitch: 300.4, start: -2, length: 0, velocity: 0 }, { id: 'a', pitch: 1, start: 1, length: 1 }, { pitch: 1, start: 1, length: 1 }, { id: 'c', pitch: 'x', start: 1, length: 1 }, { id: 'd', pitch: 60, start: 1, length: 1 }, 5] });
    expect(parsed!.notes).toEqual([{ id: 'a', pitch: 127, start: 0, length: MIN_NOTE_LENGTH, velocity: 1 }, { id: 'd', pitch: 60, start: 1, length: 1, velocity: 90 }]);
    expect(parseNoteTrack({})).toEqual({ notes: [] });
    expect(parseNoteTrack('x')).toBeNull();
    expect(parseNoteTrack(null)).toBeNull();
  });
});

describe('merging', () => {
  it('keeps notes added on both devices, a move here and a different move there', () => {
    const { song: b, trackId } = withTrack([note('a', 60, 0), note('b', 62, 1)]);
    const mac = editNotes(editNotes(b, trackId, (n) => moveNotes(n, ['a'], { semitones: 2 }), T1), trackId, (n) => addNote(n, { pitch: 70, start: 3, length: 1 }, T1, 'mac').notes, T1);
    const phone = editNotes(editNotes(b, trackId, (n) => moveNotes(n, ['b'], { seconds: 1 }), T2), trackId, (n) => addNote(n, { pitch: 72, start: 4, length: 1 }, T2, 'phone').notes, T2);
    const merged = notesIn(mergeSong(b, mac, phone));
    expect(merged.map((n) => [n.id, n.pitch, n.start])).toEqual([['a', 62, 0], ['b', 62, 2], ['mac', 70, 3], ['phone', 72, 4]]);
  });

  it('keeps a deletion from either side and this side when both changed one note', () => {
    const { song: b, trackId } = withTrack([note('a', 60, 0), note('b', 62, 1), note('c', 64, 2)]);
    const mac = editNotes(editNotes(b, trackId, (n) => deleteNotes(n, ['a']), T1), trackId, (n) => moveNotes(n, ['c'], { semitones: 1 }), T1);
    const phone = editNotes(editNotes(b, trackId, (n) => deleteNotes(n, ['b']), T2), trackId, (n) => moveNotes(n, ['c'], { semitones: 5 }), T2);
    const merged = notesIn(mergeSong(b, mac, phone));
    expect(merged.map((n) => [n.id, n.pitch])).toEqual([['c', 65]]);
  });

  it('keeps a note track the other device put notes on after this one removed it', () => {
    const { song: b, trackId } = withTrack([note('a', 60, 0)]);
    const mac = { ...b, tracks: [] };
    const phone = editNotes(b, trackId, (n) => addNote(n, { pitch: 61, start: 1, length: 1 }, T2, 'new').notes, T2);
    expect(mergeSong(b, mac, phone).tracks).toHaveLength(1);
    const plain = { ...b, updatedAt: T2.toISOString() };
    expect(mergeSong(b, mac, plain).tracks).toHaveLength(0);
  });

  it('keeps notes from both versions of a conflicted song', () => {
    const { song: b, trackId } = withTrack([note('a', 60, 0)]);
    const x = editNotes(b, trackId, (n) => addNote(n, { pitch: 61, start: 1, length: 1 }, T1, 'x').notes, T1);
    const y = editNotes(b, trackId, (n) => addNote(n, { pitch: 62, start: 2, length: 1 }, T2, 'y').notes, T2);
    expect(notesIn(mergeConflict(x, y)).map((n) => n.id)).toEqual(['a', 'x', 'y']);
  });
});

describe('undo', () => {
  it('undoes and redoes a note edit without touching a change made elsewhere since', () => {
    const { song: s0, trackId } = withTrack([note('a', 60, 0)]);
    const s1 = editNotes(s0, trackId, (n) => addNote(n, { pitch: 64, start: 1, length: 1 }, T1, 'b').notes, T1);
    const h = recordEdit(EMPTY_HISTORY, s0, s1, 1000);
    // Another device added a note meanwhile.
    const current = editNotes(s1, trackId, (n) => addNote(n, { pitch: 67, start: 2, length: 1 }, T2, 'c').notes, T2);
    const u = undo(h, current, T2)!;
    expect(notesIn(u.song).map((n) => n.id)).toEqual(['a', 'c']);
    expect(notesIn(redo(u.history, u.song, T2)!.song).map((n) => n.id)).toEqual(['a', 'b', 'c']);
  });

  it('runs together a drag of one note into one step', () => {
    const { song: s0, trackId } = withTrack([note('a', 60, 0)]);
    let h = EMPTY_HISTORY;
    let s = s0;
    for (let i = 1; i <= 3; i++) {
      const next = editNotes(s, trackId, (n) => moveNotes(n, ['a'], { seconds: 0.1 }), new Date(T0.getTime() + i));
      h = recordEdit(h, s, next, 1000 + i * 100);
      s = next;
    }
    expect(h.undo).toHaveLength(1);
    expect(notesIn(undo(h, s, T2)!.song)[0].start).toBe(0);
  });
});
