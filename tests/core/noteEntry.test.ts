import { describe, expect, it } from 'vitest';
import {
  addAtTap,
  applyDrag,
  cellState,
  draggedNotes,
  entryBars,
  firstEntryBar,
  stepInSong,
  entryKey,
  DEFAULT_ENTRY_BPM,
  entrySong,
  FEWEST_BARS,
  gridRows,
  hitTest,
  isBlackKey,
  keysName,
  mostBars,
  noteAtTap,
  noteRect,
  notesAtCell,
  pitchToY,
  playheadStep,
  rollBars,
  rollGeometry,
  rollPps,
  rollScrollY,
  shiftOctave,
  stepColumns,
  snapTime,
  startBottom,
  stepSeconds,
  snapSeconds,
  DEFAULT_SNAP,
  stepBlocks,
  stepRowsIn,
  stepTime,
  tapLonger,
  toggleCell,
  xToTime,
  yToPitch,
} from '../../src/core/noteEntry';
import { MAX_NOTE_SECONDS } from '../../src/core/noteSound';
import type { Note, Song } from '../../src/core/types';
import { newSong } from '../../src/core/song';

const NOW = new Date(2026, 11, 11, 12);
const note = (id: string, pitch: number, start: number, length = 0.5, velocity = 90): Note => ({ id, pitch, start, length, velocity });
/** 120 bpm in 4/4: a bar is 2 s, a step (sixteenth) 0.125 s. */
const song: Song = { ...newSong('Song', NOW), bpm: 120, beatsPerBar: 4, beatUnit: 4, key: 'G' };

describe('a new track', () => {
  it('is called Keys, then Keys 2 and Keys 3 when those are taken', () => {
    const named = (...names: string[]) => ({ tracks: names.map((name) => ({ name })) as Song['tracks'] });
    expect(keysName(named())).toBe('Keys');
    expect(keysName(named('Vocals', 'Keys'))).toBe('Keys 2');
    expect(keysName(named('Keys', 'Keys 2'))).toBe('Keys 3');
    expect(keysName(named('Keys 2'))).toBe('Keys');
  });
});

describe('time', () => {
  it('works a step out from the tempo and the time signature', () => {
    expect(stepSeconds(song)).toBeCloseTo(0.125);
    // 6/8 at 180 counts an eighth as a beat: a bar is 6 beats of 1/3 s, twelve sixteenths.
    expect(stepSeconds({ bpm: 180, beatsPerBar: 6, beatUnit: 8 })).toBeCloseTo(2 / 12);
    expect(stepSeconds({ bpm: null, beatsPerBar: 4, beatUnit: 4 })).toBeNull();
  });

  it('uses a default tempo for a song with none, and the song`s own otherwise', () => {
    expect(entrySong({ bpm: null }).bpm).toBe(DEFAULT_ENTRY_BPM);
    expect(entrySong({ bpm: 90 }).bpm).toBe(90);
    expect(stepSeconds(entrySong({ bpm: null, beatsPerBar: 4, beatUnit: 4 }))).toBeCloseTo(0.125);
  });

  it('puts a step on a time across bar lines', () => {
    expect(stepTime(song, 0, 0)).toBe(0);
    expect(stepTime(song, 1, 4)).toBeCloseTo(2.5);
  });

  it('places the playhead within a bar, or nowhere when it is in another', () => {
    expect(playheadStep(song, 2.25, 1)).toBeCloseTo(2);
    expect(playheadStep(song, 2.25, 0)).toBeNull();
    expect(playheadStep(song, 1.99, 0)).toBeCloseTo(15.92);
  });

  it('offers the song and its notes in whole bars, one empty bar past them, at least four', () => {
    expect(entryBars(song, [], 0)).toBe(FEWEST_BARS);
    // Ends exactly on bar 6's line: six bars used, one spare.
    expect(entryBars(song, [note('a', 60, 11, 1)], 0)).toBe(7);
    expect(entryBars(song, [], 12)).toBe(7);
    expect(entryBars({ bpm: null, beatsPerBar: 4 }, [], 0)).toBe(0);
  });

  it('never offers a bar the sound could not be made past (ten minutes)', () => {
    const most = mostBars(song);
    expect(most * 2).toBeLessThan(MAX_NOTE_SECONDS);
    expect(entryBars(song, [note('a', 60, 598, 1)], 0)).toBe(most);
  });
});

describe('rows', () => {
  it('takes the key and scale from the song, or C major with none', () => {
    expect(entryKey('G')).toEqual({ tonic: 7, scale: 'major' });
    expect(entryKey('Em')).toEqual({ tonic: 4, scale: 'minor' });
    expect(entryKey('')).toEqual({ tonic: 0, scale: 'major' });
  });

  it('lists the scale from the bottom up, highest first', () => {
    // C major from C3: C D E F G A B C.
    expect(gridRows({ tonic: 0, scale: 'major' }, 48, [], 8)).toEqual([60, 59, 57, 55, 53, 52, 50, 48]);
    expect(gridRows({ tonic: 7, scale: 'major' }, 48, [], 8)).toEqual([60, 59, 57, 55, 54, 52, 50, 48]);
  });

  it('keeps a pitch outside the scale that a note has, between the rows', () => {
    const rows = gridRows({ tonic: 0, scale: 'major' }, 48, [note('a', 61, 0), note('b', 30, 0)], 8);
    expect(rows).toEqual([60, 59, 57, 55, 53, 52, 50, 48]);
    expect(gridRows({ tonic: 0, scale: 'major' }, 48, [note('a', 54, 0)], 8)).toContain(54);
  });

  it('moves an octave at a time and stops at the ends', () => {
    expect(shiftOctave(48, 1)).toBe(60);
    expect(shiftOctave(48, -1)).toBe(36);
    expect(shiftOctave(12, -1)).toBe(12);
    expect(shiftOctave(96, 1)).toBe(96);
  });

  it('starts a little under the middle note, or at C3 with none', () => {
    expect(startBottom([])).toBe(48);
    expect(startBottom([note('a', 55, 0), note('b', 59, 0), note('c', 62, 0)])).toBe(54);
  });
});

describe('the step grid', () => {
  it('turns a square on and off again', () => {
    const on = toggleCell([], song, { bar: 1, step: 4, pitch: 55 }, NOW);
    expect(on.added).toMatchObject({ pitch: 55, start: 2.5, length: 0.125 });
    expect(cellState(on.notes, song, 1, 4, 55)).toBe('start');
    expect(cellState(on.notes, song, 1, 5, 55)).toBe('off');
    expect(cellState(on.notes, song, 1, 4, 57)).toBe('off');
    expect(toggleCell(on.notes, song, { bar: 1, step: 4, pitch: 55 }, NOW)).toEqual({ notes: [], added: null });
  });

  it('turns a note off from a square it carries on into', () => {
    const notes = [note('a', 60, 0, 0.5)];
    expect(cellState(notes, song, 0, 3, 60)).toBe('held');
    expect(toggleCell(notes, song, { bar: 0, step: 3, pitch: 60 }, NOW).notes).toEqual([]);
  });

  it('shows a note that is slightly off the grid on the nearest step', () => {
    const notes = [note('a', 60, 0.26, 0.1)];
    expect(cellState(notes, song, 0, 2, 60)).toBe('start');
    expect(notesAtCell(notes, song, 0, 3, 60)).toEqual([]);
  });

  it('shows a note across a bar line in both bars', () => {
    const notes = [note('a', 60, 1.75, 0.5)];
    expect(cellState(notes, song, 0, 14, 60)).toBe('start');
    expect(cellState(notes, song, 0, 15, 60)).toBe('held');
    expect(cellState(notes, song, 1, 0, 60)).toBe('held');
    expect(cellState(notes, song, 1, 1, 60)).toBe('held');
    expect(cellState(notes, song, 1, 2, 60)).toBe('off');
  });

  it('adds nothing without a tempo', () => {
    expect(toggleCell([], { bpm: null, beatsPerBar: 4, beatUnit: 4 }, { bar: 0, step: 0, pitch: 60 }, NOW).added).toBeNull();
  });

  it('fits as many rows as the height has room for, never fewer than the scale has', () => {
    expect(stepRowsIn(300, 30, 40)).toEqual({ count: 10, rowH: 30 });
    expect(stepRowsIn(320, 30, 40)).toEqual({ count: 10, rowH: 32 });
    expect(stepRowsIn(100, 30, 40)).toEqual({ count: 7, rowH: 30 });
    expect(stepRowsIn(0, 30, 40)).toEqual({ count: 7, rowH: 30 });
  });

  it('draws a note as one block over the squares it covers, cut off at the bar lines', () => {
    const notes = [note('a', 60, 0.5, 0.5), note('b', 64, 1.75, 0.5)];
    expect(stepBlocks(notes, song, 0)).toEqual([
      { id: 'a', pitch: 60, first: 4, last: 7, starts: true, ends: true },
      { id: 'b', pitch: 64, first: 14, last: 15, starts: true, ends: false },
    ]);
    expect(stepBlocks(notes, song, 1)).toEqual([{ id: 'b', pitch: 64, first: 0, last: 1, starts: false, ends: true }]);
    expect(stepBlocks(notes, song, 2)).toEqual([]);
  });
});

describe('Longer notes', () => {
  const at = (step: number, pitch = 60, bar = 0) => ({ bar, step, pitch });

  it('starts a note with one tap and ends it with the next', () => {
    const one = tapLonger([], song, null, at(4), NOW);
    expect(one.added).toMatchObject({ pitch: 60, start: 0.5, length: 0.125 });
    expect(one.waiting).toBe(one.added!.id);
    const two = tapLonger(one.notes, song, one.waiting, at(7), NOW);
    expect(two).toMatchObject({ waiting: null, added: null });
    expect(two.notes).toEqual([{ ...one.added!, length: 0.5 }]);
  });

  it('ends a note in a later bar', () => {
    const one = tapLonger([], song, null, at(8), NOW);
    expect(tapLonger(one.notes, song, one.waiting, at(3, 60, 1), NOW).notes[0].length).toBeCloseTo(1.5);
  });

  it('takes hold of a note already there, to make it longer or shorter', () => {
    const notes = [note('a', 60, 0, 1)];
    const held = tapLonger(notes, song, null, at(2), NOW);
    expect(held).toEqual({ notes, waiting: 'a', added: null });
    expect(tapLonger(notes, song, 'a', at(1), NOW).notes[0].length).toBeCloseTo(0.25);
    expect(tapLonger(notes, song, 'a', at(15), NOW).notes[0].length).toBeCloseTo(2);
  });

  it('starts over with a tap in another row or before the note', () => {
    const notes = [note('a', 60, 1, 0.125)];
    const row = tapLonger(notes, song, 'a', at(9, 62), NOW);
    expect(row.waiting).toBe(row.added!.id);
    expect(row.notes).toHaveLength(2);
    expect(tapLonger(notes, song, 'a', at(2), NOW).added).toMatchObject({ pitch: 60, start: 0.25 });
    // The note was taken out by Undo while it waited.
    expect(tapLonger([], song, 'a', at(9), NOW).added).toMatchObject({ start: 1.125 });
  });

  it('waits for nothing without a tempo or before the song starts', () => {
    expect(tapLonger([], { bpm: null, beatsPerBar: 4, beatUnit: 4 }, null, at(0), NOW)).toEqual({ notes: [], waiting: null, added: null });
    expect(tapLonger([], { ...song, barOne: 1.5 }, null, at(2, 60, -1), NOW)).toEqual({ notes: [], waiting: null, added: null });
  });
});

describe('a pickup before bar 1 in the step grid', () => {
  // Bar 1 at 1.5 s at 120 in 4/4: a bar is 2 s and a step 0.125 s, so the pickup bar (-1, shown as bar 0)
  // starts at -0.5 s and its first four steps are before the song's start.
  const pickup = { ...song, barOne: 1.5 };

  it('offers the pickup bar, numbered as the timeline numbers it', () => {
    expect(firstEntryBar(pickup)).toBe(-1);
    expect(firstEntryBar(song)).toBe(0);
    expect(firstEntryBar({ ...song, barOne: 4 })).toBe(-2);
    expect(stepInSong(pickup, -1, 3)).toBe(false);
    expect(stepInSong(pickup, -1, 4)).toBe(true);
  });

  it('shows a note written before bar 1 in the pickup bar, not on bar 1 beat 1', () => {
    const notes = [note('a', 60, 1, 0.25)];
    expect(cellState(notes, pickup, -1, 12, 60)).toBe('start');
    expect(cellState(notes, pickup, -1, 13, 60)).toBe('held');
    expect(cellState(notes, pickup, 0, 0, 60)).toBe('off');
    expect(notesAtCell(notes, pickup, -1, 12, 60)).toHaveLength(1);
  });

  it('adds a note in the pickup bar where it was tapped, and none before the song starts', () => {
    const made = toggleCell([], pickup, { bar: -1, step: 12, pitch: 60 }, NOW);
    expect(made.added?.start).toBeCloseTo(1);
    expect(toggleCell(made.notes, pickup, { bar: -1, step: 12, pitch: 60 }, NOW).notes).toEqual([]);
    expect(toggleCell([], pickup, { bar: -1, step: 2, pitch: 60 }, NOW)).toEqual({ notes: [], added: null });
    expect(playheadStep(pickup, 1, -1)).toBeCloseTo(12);
  });
});

describe('the step grid layout', () => {
  it('shares the width out, with a wider gap between groups', () => {
    const cols = stepColumns([4, 4, 4, 4], 300, 2, 8);
    expect(cols.x).toHaveLength(16);
    expect(cols.x[0]).toBe(0);
    // 16 squares + 12 small gaps + 3 big gaps fill 300.
    expect(cols.w).toBeCloseTo((300 - 12 * 2 - 3 * 8) / 16);
    expect(cols.x[4] - cols.x[3] - cols.w).toBeCloseTo(8);
    expect(cols.x[1] - cols.x[0] - cols.w).toBeCloseTo(2);
    expect(cols.x[15] + cols.w).toBeCloseTo(300);
  });

  it('groups a 7/8 bar as 2+3+2', () => {
    const cols = stepColumns([4, 6, 4], 200, 2, 6);
    expect(cols.x).toHaveLength(14);
    expect(cols.x[13] + cols.w).toBeCloseTo(200);
  });
});

describe('the piano roll', () => {
  // C3 to B4, 100 points a second, 16 points a row.
  const g = { pps: 100, rowH: 16, top: 71, rows: 24 };

  it('scrolls from C1 to B7, and as far as a note past either', () => {
    const all = rollGeometry([note('a', 60, 0)], 100, 16);
    expect(all.top - all.rows + 1).toBe(24);
    expect(all.top).toBe(107);
    const low = rollGeometry([note('a', 14, 0)], 100, 16);
    expect(low.top - low.rows + 1).toBe(12);
    expect(rollGeometry([note('a', 126, 0)], 100, 16).top).toBe(127);
    expect(isBlackKey(61)).toBe(true);
    expect(isBlackKey(60)).toBe(false);
  });

  it('opens with the notes it shows in the middle', () => {
    // Two octaves are 384 tall. C4 and G4 are 12 to 4 rows down: their middle is 8 rows, 128 points.
    const notes = [note('a', 60, 0), note('b', 67, 0), note('far', 48, 60)];
    expect(rollScrollY(g, notes, 0, 4, 160)).toBe(Math.round((4 * 16 + 12 * 16) / 2 - 80));
    // Nothing in the bars it opens on: all of them, C3 to G4, fit in 320.
    expect(rollScrollY(g, notes, 10, 4, 320)).toBe(Math.round((4 * 16 + 24 * 16) / 2 - 160));
    // Too far apart to fit: around the middle one.
    expect(rollScrollY(g, notes, 10, 4, 160)).toBe(11 * 16 + 8 - 80);
    // None at all: around the middle of C3 to C4, and never past the end.
    expect(rollScrollY(g, [], 0, 4, 160)).toBe(17 * 16 + 8 - 80);
    expect(rollScrollY(g, [], 0, 4, 230)).toBe(24 * 16 - 230);
  });

  it('has more bars at once in a wide window', () => {
    expect(rollBars(327)).toBe(2);
    expect(rollBars(1120)).toBe(4);
  });

  it('fits two bars across a phone', () => {
    // A 2 s bar: 400 points is 100 a second.
    expect(rollPps(song, 400)).toBe(100);
    expect(rollPps({ bpm: null, beatsPerBar: 4 }, 400)).toBe(100);
    expect(rollPps(song, 10)).toBe(8);
  });

  it('maps time and pitch both ways', () => {
    expect(xToTime(g, 250)).toBe(2.5);
    expect(pitchToY(g, 71)).toBe(0);
    expect(pitchToY(g, 48)).toBe(23 * 16);
    expect(yToPitch(g, 0)).toBe(71);
    expect(yToPitch(g, 15.9)).toBe(71);
    expect(yToPitch(g, 16)).toBe(70);
  });

  it('draws a note where its time and pitch say, and never thinner than a sliver', () => {
    expect(noteRect(g, note('a', 60, 1, 0.5))).toEqual({ x: 100, y: 11 * 16, w: 50, h: 16 });
    expect(noteRect(g, note('a', 60, 1, 0.01)).w).toBe(6);
  });

  it('tells a touch on a note, its end, and empty space apart', () => {
    const notes = [note('a', 60, 1, 0.5), note('b', 64, 1, 0.5)];
    const y = pitchToY(g, 60) + 8;
    expect(hitTest(notes, g, 110, y)).toEqual({ kind: 'move', id: 'a' });
    expect(hitTest(notes, g, 148, y)).toEqual({ kind: 'resize', id: 'a' });
    expect(hitTest(notes, g, 151, y)).toEqual({ kind: 'empty' });
    expect(hitTest(notes, g, 110, y + 40)).toEqual({ kind: 'empty' });
    // A short note is mostly body, not all edge.
    expect(hitTest([note('s', 60, 1, 0.09)], g, 101, y)).toEqual({ kind: 'move', id: 's' });
  });

  it('picks the note drawn last where two overlap', () => {
    const notes = [note('a', 60, 1, 1), note('b', 60, 1.2, 0.2)];
    expect(hitTest(notes, g, 125, pitchToY(g, 60) + 2)).toEqual({ kind: 'move', id: 'b' });
  });

  it('snaps a time to the grid, or leaves it with no snap', () => {
    expect(snapTime(song, 0.3, 0.25)).toBeCloseTo(0.25);
    expect(snapTime(song, 0.4, 0.5)).toBeCloseTo(0.5);
    expect(snapTime(song, 0.3, 0)).toBe(0.3);
    expect(snapTime(song, -1, 0.25)).toBe(0);
    // A swung grid puts every second point late.
    expect(snapTime(song, 0.19, 0.25, 0.4)).toBeCloseTo(0.175);
  });

  it('snaps to real note values whatever the time signature, starting on the step grid\'s', () => {
    for (const meter of [
      { bpm: 120, beatsPerBar: 4, beatUnit: 4 },
      { bpm: 120, beatsPerBar: 6, beatUnit: 8 },
      { bpm: 120, beatsPerBar: 2, beatUnit: 2 },
      { bpm: 90, beatsPerBar: 7, beatUnit: 8 },
    ]) {
      // A quarter note: a beat in x/4, two in x/8, half of one in x/2.
      const quarter = (60 / meter.bpm) * (meter.beatUnit / 4);
      expect(snapSeconds(meter, 0.25)).toBeCloseTo(quarter / 4);
      expect(snapSeconds(meter, 0.5)).toBeCloseTo(quarter / 2);
      expect(snapSeconds(meter, 1 / 3)).toBeCloseTo(quarter / 3);
      // A beat is still the note the tempo counts.
      expect(snapSeconds(meter, 1)).toBeCloseTo(60 / meter.bpm);
      expect(snapSeconds(meter, DEFAULT_SNAP)).toBeCloseTo(stepSeconds(meter)!);
    }
  });

  it('puts a tapped note on the grid square the finger is in, a snap long, on the row tapped', () => {
    expect(noteAtTap(song, g, 0.25, 33, pitchToY(g, 60) + 4)).toEqual({ pitch: 60, start: 0.25, length: 0.125 });
    expect(noteAtTap(song, g, 0.25, 12, 0)).toMatchObject({ pitch: 71, start: 0 });
    // With no snap, where the finger is, and a sixteenth long.
    expect(noteAtTap(song, g, 0, 33, 0)).toEqual({ pitch: 71, start: 0.33, length: 0.125 });
  });

  it('adds a note at a tap', () => {
    const r = addAtTap([], song, g, 0.25, 110, pitchToY(g, 64) + 1, NOW);
    expect(r.added).toMatchObject({ pitch: 64, start: 1, length: 0.125, velocity: 90 });
    expect(r.notes).toHaveLength(1);
  });

  describe('dragging', () => {
    const notes = [note('a', 60, 1, 0.5)];
    it('moves a note in time and pitch, on the snap', () => {
      // 26 points right is 0.26 s: nearest sixteenth is 1.25. Two rows up is two semitones.
      const drag = { kind: 'move' as const, id: 'a', ids: ['a'], dx: 26, dy: -32 };
      expect(draggedNotes(notes, drag, g, song, 0.25).get('a')).toMatchObject({ pitch: 62, start: 1.25, length: 0.5 });
      expect(applyDrag(notes, drag, g, song, 0.25)).toEqual([{ ...notes[0], pitch: 62, start: 1.25 }]);
    });

    it('moves freely with no snap', () => {
      const r = applyDrag(notes, { kind: 'move', id: 'a', ids: ['a'], dx: 7, dy: 0 }, g, song, 0);
      expect(r[0].start).toBeCloseTo(1.07);
    });

    it('moves every picked note as far as the one held, stopping together', () => {
      const three = [note('b', 55, 0.5), note('a', 60, 1), note('c', 64, 1.3)];
      const by = { kind: 'move' as const, id: 'a', ids: ['a', 'b'], dx: 26, dy: -32 };
      expect(applyDrag(three, by, g, song, 0.25).map((n) => [n.id, n.pitch, n.start])).toEqual([['b', 57, 0.75], ['a', 62, 1.25], ['c', 64, 1.3]]);
      expect([...draggedNotes(three, by, g, song, 0.25).keys()].sort()).toEqual(['a', 'b']);
      expect(applyDrag(three, { ...by, dx: -500, dy: 0 }, g, song, 0.25).map((n) => n.start)).toEqual([0, 0.5, 1.3]);
    });

    it('leaves the time of notes played off the grid alone when they only go up or down', () => {
      const played = [note('a', 60, 1.03), note('b', 64, 1.31)];
      const up = { kind: 'move' as const, id: 'a', ids: ['a', 'b'], dx: 3, dy: -16 };
      expect(applyDrag(played, up, g, song, 0.25).map((n) => [n.pitch, n.start])).toEqual([[61, 1.03], [65, 1.31]]);
      expect(applyDrag(played, { ...up, dx: 12 }, g, song, 0.25)[0].start).toBeCloseTo(1.125);
    });

    it('does not take a note before the start or off the keyboard', () => {
      expect(applyDrag(notes, { kind: 'move', id: 'a', ids: ['a'], dx: -500, dy: 0 }, g, song, 0.25)[0].start).toBe(0);
      expect(applyDrag([note('a', 127, 1)], { kind: 'move', id: 'a', ids: ['a'], dx: 0, dy: -160 }, g, song, 0.25)[0].pitch).toBe(127);
    });

    it('stretches a note to a grid point and no shorter than one snap', () => {
      expect(applyDrag(notes, { kind: 'resize', id: 'a', ids: ['a'], dx: 30, dy: 0 }, g, song, 0.25)[0].length).toBeCloseTo(0.75);
      expect(applyDrag(notes, { kind: 'resize', id: 'a', ids: ['a'], dx: -80, dy: 0 }, g, song, 0.25)[0].length).toBeCloseTo(0.125);
      expect(applyDrag(notes, { kind: 'resize', id: 'a', ids: ['a'], dx: -80, dy: 0 }, g, song, 0)[0].length).toBeCloseTo(0.02);
    });

    it('changes nothing for a note that is gone', () => {
      expect(draggedNotes(notes, { kind: 'move', id: 'zzz', ids: ['zzz'], dx: 5, dy: 5 }, g, song, 0.25).size).toBe(0);
      expect(applyDrag(notes, { kind: 'move', id: 'zzz', ids: ['zzz'], dx: 5, dy: 5 }, g, song, 0.25)).toEqual(notes);
    });
  });
});
