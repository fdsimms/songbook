import { describe, expect, it } from 'vitest';
import { barsBetween, boxRect, copyNotes, duplicatePicks, duplicateShift, loudnessOf, loudnessShift, noteCount, notesInBars, pasteNotes, pickedNotes, withBoxed } from '../../src/core/notePicking';
import { pitchToY, type RollGeometry } from '../../src/core/noteEntry';
import { shiftVelocity } from '../../src/core/noteTrack';
import { newSong } from '../../src/core/song';
import type { Note, Song } from '../../src/core/types';

const NOW = new Date(2026, 11, 11, 12);
const note = (id: string, pitch: number, start: number, length = 0.5, velocity = 90): Note => ({ id, pitch, start, length, velocity });
/** 120 bpm in 4/4: a bar is 2 s, a beat 0.5 s. */
const song: Song = { ...newSong('Song', NOW), bpm: 120, beatsPerBar: 4, beatUnit: 4 };
const g: RollGeometry = { pps: 100, rowH: 16, top: 84, rows: 48 };

describe('which notes are picked', () => {
  it('leaves out ones that have gone, in the order the track has them', () => {
    expect(pickedNotes([note('a', 60, 0), note('b', 62, 1), note('c', 64, 2)], ['c', 'gone', 'a']).map((n) => n.id)).toEqual(['a', 'c']);
  });

  it('counts them', () => {
    expect([noteCount(1), noteCount(4)]).toEqual(['1 note', '4 notes']);
  });
});

describe('the box', () => {
  const notes = [note('a', 60, 0, 1), note('b', 64, 1, 1), note('c', 67, 3, 1)];
  const y = (pitch: number) => pitchToY(g, pitch) + 8;

  it('takes every note it touches, whichever way it is dragged', () => {
    expect(withBoxed([], notes, g, { x0: 90, y0: y(60), x1: 110, y1: y(65) })).toEqual(['a', 'b']);
    expect(withBoxed([], notes, g, { x0: 110, y0: y(65), x1: 90, y1: y(60) })).toEqual(['a', 'b']);
    expect(boxRect({ x0: 110, y0: 40, x1: 90, y1: 10 })).toEqual({ x: 90, y: 10, w: 20, h: 30 });
  });

  it('leaves out a note in the same time on another row', () => {
    expect(withBoxed([], notes, g, { x0: 0, y0: y(63), x1: 400, y1: y(65) })).toEqual(['b']);
  });

  it('adds to what was picked, and is the same list when it adds nothing', () => {
    const had = ['c'];
    expect(withBoxed(had, notes, g, { x0: 0, y0: y(60), x1: 50, y1: y(60) + 1 })).toEqual(['c', 'a']);
    expect(withBoxed(had, notes, g, { x0: 310, y0: y(67), x1: 320, y1: y(67) + 1 })).toBe(had);
  });
});

describe('whole bars', () => {
  // A melody played by hand: the last note comes a moment ahead of bar 3.
  const notes = [note('a', 60, 0.02), note('b', 62, 1.5), note('c', 64, 2.5), note('d', 65, 3.96)];

  it('takes the bars a drag goes over, whichever way, held to the ones there are', () => {
    expect(barsBetween(song, 0.5, 3.1, 0, 4)).toEqual({ first: 0, count: 2 });
    expect(barsBetween(song, 3.1, 0.5, 0, 4)).toEqual({ first: 0, count: 2 });
    expect(barsBetween(song, 2.1, 2.2, 0, 4)).toEqual({ first: 1, count: 1 });
    expect(barsBetween(song, 5, 40, 0, 4)).toEqual({ first: 2, count: 2 });
    // A pickup has a bar of its own.
    expect(barsBetween({ ...song, barOne: 1 }, 0.2, 1.5, -1, 4)).toEqual({ first: -1, count: 2 });
  });

  it('picks the notes that start in them, one played just ahead of a bar with that bar', () => {
    expect(notesInBars(notes, song, { first: 0, count: 1 })).toEqual(['a', 'b']);
    expect(notesInBars(notes, song, { first: 1, count: 1 })).toEqual(['c']);
    expect(notesInBars(notes, song, { first: 2, count: 1 })).toEqual(['d']);
    expect(notesInBars(notes, song, { first: 0, count: 3 })).toHaveLength(4);
  });

  it('are copied with their place in the bar, a rest before the first note included', () => {
    const board = copyNotes(notes, ['c'], song, { first: 1, count: 1 })!;
    expect(pasteNotes([], board, song, 8, NOW).added[0]!.start).toBeCloseTo(8.5);
    // Picked by itself it goes where the playhead is.
    expect(pasteNotes([], copyNotes(notes, ['c'], song, null)!, song, 8, NOW).added[0]!.start).toBeCloseTo(8);
  });

  it('are duplicated right after themselves, however few notes are in them', () => {
    expect(duplicatePicks(notes, ['a', 'b'], song, { first: 0, count: 2 }, NOW).added.map((n) => n.start)).toEqual([4.02, 5.5]);
  });
});

describe('the loudness of several', () => {
  const notes = [note('a', 60, 0, 1, 60), note('b', 62, 0, 1, 90), note('c', 64, 0, 1, 120)];
  const turned = (to: number) => shiftVelocity(notes, ['a', 'b', 'c'], loudnessShift(notes, to));

  it('is what they average, and turns them by the same amount', () => {
    expect(loudnessOf(notes)).toBe(90);
    expect(turned(80).map((n) => n.velocity)).toEqual([50, 80, 110]);
    expect(turned(90)).toEqual(notes);
  });

  it('lands where the knob is let go even once some are as loud as they go', () => {
    for (let to = 1; to <= 127; to++) expect(loudnessOf(turned(to))).toBe(to);
    expect(turned(127).map((n) => n.velocity)).toEqual([127, 127, 127]);
    expect(turned(1).map((n) => n.velocity)).toEqual([1, 1, 1]);
  });

  it("sets one note's own", () => {
    expect(loudnessShift([note('a', 60, 0, 1, 42)], 100)).toBe(58);
    expect(loudnessShift([], 100)).toBe(0);
  });
});

describe('duplicating', () => {
  it('puts one note or a chord right after itself', () => {
    expect(duplicateShift(song, [note('a', 60, 1, 0.25)])).toBeCloseTo(0.25);
    expect(duplicateShift(song, [note('a', 60, 1, 0.5), note('b', 64, 1.02, 0.5)])).toBeCloseTo(0.52);
    expect(duplicateShift(song, [])).toBe(0);
  });

  it('puts a phrase whole bars later, so it falls on the same beats', () => {
    expect(duplicateShift(song, [note('a', 60, 0), note('b', 62, 1)])).toBe(2);
    expect(duplicateShift(song, [note('a', 60, 0), note('b', 62, 2.5)])).toBe(4);
    // Over a bar line, but a bar long.
    expect(duplicateShift(song, [note('a', 60, 1), note('b', 62, 2.5)])).toBe(2);
    // Held a moment too long.
    expect(duplicateShift(song, [note('a', 60, 0), note('b', 62, 1.5, 0.55)])).toBe(2);
  });

  it('says which notes are the copies', () => {
    const { notes, added } = duplicatePicks([note('a', 60, 0), note('b', 62, 1), note('c', 64, 1)], ['a', 'b'], song, null, NOW);
    expect(notes).toHaveLength(5);
    expect(added.map((n) => [n.pitch, n.start])).toEqual([[60, 2], [62, 3]]);
  });
});

describe('copy and paste', () => {
  const notes = [note('a', 60, 2.125, 0.25), note('b', 64, 3, 1, 70)];

  it('pastes at the beat nearest the playhead, as far into it as they were', () => {
    const board = copyNotes(notes, ['a', 'b'], song, null)!;
    const { notes: all, added } = pasteNotes(notes, board, song, 8.1, NOW);
    expect(added.map((n) => [n.pitch, n.start, n.length, n.velocity])).toEqual([[60, 8.125, 0.25, 90], [64, 9, 1, 70]]);
    expect(all).toHaveLength(4);
    expect(new Set(all.map((n) => n.id)).size).toBe(4);
  });

  it('keeps the beats, not the seconds, in a song at another tempo', () => {
    const board = copyNotes(notes, ['a', 'b'], song, null)!;
    const { added } = pasteNotes([], board, { ...song, bpm: 60 }, 0, NOW);
    expect(added.map((n) => [n.start, n.length])).toEqual([[0.25, 0.5], [2, 2]]);
  });

  it('counts beats from bar 1', () => {
    const late = { ...song, barOne: 0.3 };
    const board = copyNotes([note('a', 60, 0.8)], ['a'], late, null)!;
    expect(board.notes[0]!.start).toBeCloseTo(0);
    expect(pasteNotes([], board, late, 2.4, NOW).added[0]!.start).toBeCloseTo(2.3);
  });

  it('counts a note played just ahead of a beat as on it', () => {
    const board = copyNotes([note('a', 60, 1.96), note('b', 60, 2.5)], ['a', 'b'], song, null)!;
    expect(pasteNotes([], board, song, 6, NOW).added.map((n) => n.start)).toEqual([expect.closeTo(5.96), expect.closeTo(6.5)]);
  });

  it('copies nothing when nothing picked is there', () => {
    expect(copyNotes(notes, ['gone'], song, null)).toBeNull();
  });
});
