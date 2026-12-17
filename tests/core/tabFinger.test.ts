import { describe, expect, it } from 'vitest';
import { choicesFor, fingerNotes } from '../../src/core/tabFinger';
import { notesInBar, pitchOf, tuningOf } from '../../src/core/tab';

const T0 = new Date(2026, 11, 11, 12);
const std = tuningOf({});
// 120 beats a minute in 4: a slot is 0.25 seconds.
const grid = { bpm: 120, beatsPerBar: 4 };

describe('choicesFor', () => {
  it('lists every string that plays a pitch, with the capo taken off', () => {
    // Middle C (60) with no capo: five strings reach it, the B string at fret 1 and the low E at fret 20.
    expect(choicesFor(std, 0, 60)).toEqual([
      { string: 0, fret: 20 },
      { string: 1, fret: 15 },
      { string: 2, fret: 10 },
      { string: 3, fret: 5 },
      { string: 4, fret: 1 },
    ]);
    // With the capo on 2 the B string is already past it, and the G string needs 3.
    const capoed = choicesFor(std, 2, 60);
    expect(capoed.find((c) => c.string === 3)).toEqual({ string: 3, fret: 3 });
    expect(capoed.find((c) => c.string === 4)).toBeUndefined();
  });

  it('has none below the lowest string or past the top fret', () => {
    expect(choicesFor(std, 0, 39)).toEqual([]);
    expect(choicesFor(std, 0, 64 + 25)).toEqual([]);
  });
});

describe('fingerNotes', () => {
  const play = (pitches: number[], gap = 0.25) => pitches.map((pitch, i) => ({ start: i * gap, pitch }));

  it('plays every pitch back as the pitch that was asked for', () => {
    const asked = [40, 45, 52, 57, 62, 67, 71, 76];
    const { notes } = fingerNotes(grid, std, 0, play(asked), T0);
    expect(notes.map((n) => pitchOf(std, n, 0))).toEqual(asked);
  });

  it('fingers a pickup before bar 1 in its own bar, and never before the song starts', () => {
    // Bar 1 at 1.7 s: the song's start is between slots, and the slot nearest it is before it.
    const pickup = { ...grid, barOne: 1.7 };
    const { notes } = fingerNotes(pickup, std, 0, [{ start: 0, pitch: 40 }, { start: 1.2, pitch: 45 }], T0);
    expect(notes.map((n) => n.start)).toEqual([0.2, 1.2].map((t) => expect.closeTo(t, 6)));
    expect(notesInBar({ on: true, notes }, pickup, -1)).toHaveLength(2);
  });

  it('adds the capo back, so the frets are as played with it on', () => {
    const { notes } = fingerNotes(grid, std, 2, play([47]), T0);
    expect(pitchOf(std, notes[0], 2)).toBe(47);
    // The open A string, which the capo leaves alone.
    expect(notes[0]).toMatchObject({ string: 1, fret: 0 });
  });

  it('keeps the hand near where it was rather than jumping to another string for the same pitch', () => {
    // A run up the first position: each note near the nut, none up at the 15th fret.
    const { notes } = fingerNotes(grid, std, 0, play([64, 65, 67, 69, 71, 72, 74, 76]), T0);
    expect(Math.max(...notes.map((n) => n.fret))).toBeLessThanOrEqual(12);
    expect(notes.map((n) => n.fret)).toEqual([0, 1, 3, 5, 7, 8, 10, 12]);
  });

  it('plays notes in the same slot together on different strings', () => {
    // An open C chord: C3 E3 G3 C4 E4.
    const { notes } = fingerNotes(grid, std, 0, [48, 52, 55, 60, 64].map((pitch) => ({ start: 0, pitch })), T0);
    expect(new Set(notes.map((n) => n.string)).size).toBe(5);
    expect(notesInBar({ on: true, notes }, grid, 0)).toHaveLength(5);
    expect(notes.map((n) => pitchOf(std, n, 0)).sort((a, b) => a! - b!)).toEqual([48, 52, 55, 60, 64]);
    // Close to the nut: an open chord, not one sprawled up the neck.
    expect(Math.max(...notes.map((n) => n.fret))).toBeLessThanOrEqual(3);
  });

  it('puts a note on the grid at the slot nearest it', () => {
    const { notes } = fingerNotes(grid, std, 0, [{ start: 2.12, pitch: 64 }], T0);
    expect(notes[0].start).toBe(2);
  });

  it('counts what it leaves out instead of dropping it quietly', () => {
    const r = fingerNotes(grid, std, 0, [{ start: 0, pitch: 30 }, { start: 0, pitch: 64 }, { start: 0, pitch: 64 }, { start: 1, pitch: 200 }], T0);
    expect(r.outOfRange).toBe(2);
    expect(r.crowded).toBe(1);
    expect(r.notes).toHaveLength(1);
  });

  it('leaves out notes that cannot be held at once, and counts them', () => {
    // Seven pitches in one slot: only six strings.
    const r = fingerNotes(grid, std, 0, [40, 45, 50, 55, 59, 64, 69].map((pitch) => ({ start: 0, pitch })), T0);
    expect(r.notes.length).toBeLessThanOrEqual(6);
    expect(r.notes.length + r.crowded).toBe(7);
  });

  it('writes nothing without a tempo, and nothing from no notes', () => {
    expect(fingerNotes({ bpm: null as unknown as number, beatsPerBar: 4 }, std, 0, play([64]), T0).notes).toEqual([]);
    expect(fingerNotes(grid, std, 0, [], T0)).toEqual({ notes: [], outOfRange: 0, crowded: 0 });
  });

  it('gives every note its own id', () => {
    const { notes } = fingerNotes(grid, std, 0, play([40, 45, 50, 55]), T0);
    expect(new Set(notes.map((n) => n.id)).size).toBe(4);
  });
});
