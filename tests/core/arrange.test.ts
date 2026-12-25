import { describe, expect, it } from 'vitest';
import { barNumberAt, barsHint, barStartAt, closeGap, copyName, deleteBars, dropTarget, duplicateSection, insertBars, moveSectionTo, moveTargets, openGap } from '../../src/core/arrange';
import { lanesOf } from '../../src/core/comp';
import { PUNCH_FADE } from '../../src/core/punch';
import { drumPlan, placeDrums } from '../../src/core/drums';
import { lineValueAt } from '../../src/core/lines';
import { newSong } from '../../src/core/song';
import type { Clip, MixVersion, Section, Song, Take, Track } from '../../src/core/types';

const NOW = new Date(2026, 11, 15, 12);
let n = 0;
const newId = () => `n${++n}`;

const take = (id: string): Take => ({ id, file: `audio/${id}.m4a`, name: id, duration: 60, recordedAt: NOW.toISOString(), starred: false, note: '' });
const clip = (id: string, start: number, length: number, offset = 0): Clip => ({ id, takeId: 'a', start, offset, length });
const track = (id: string, clips: Clip[], extra: Partial<Track> = {}): Track => ({ id, name: id, volume: 1, pan: 0, muted: false, solo: false, clips, ...extra });
const section = (id: string, name: string, start: number, end: number): Section => ({ id, name, start, end });

/** 120 bpm in 4: a bar is 2 seconds. Verse 0 to 4, Chorus 4 to 8, Bridge 8 to 10. */
function song(tracks: Track[], extra: Partial<Song> = {}): Song {
  return {
    ...newSong('Song', NOW),
    bpm: 120,
    beatsPerBar: 4,
    takes: [take('a')],
    tracks,
    sections: [section('v', 'Verse', 0, 4), section('c', 'Chorus', 4, 8), section('b', 'Bridge', 8, 10)],
    ...extra,
  };
}

describe('openGap', () => {
  it('moves what is after the point along, and splits a clip across it with a fade at the cut', () => {
    const s = song([track('t', [clip('x', 0, 6), clip('y', 7, 2)])]);
    const out = openGap(s, 4, 2, newId, NOW).tracks[0].clips;
    expect(out).toHaveLength(3);
    expect(out[0]).toMatchObject({ id: 'x', start: 0, length: 4, offset: 0, fadeOut: PUNCH_FADE });
    expect(out[1]).toMatchObject({ start: 6, length: 2, offset: 4, fadeIn: PUNCH_FADE });
    expect(out[2]).toMatchObject({ id: 'y', start: 9, length: 2 });
  });

  it('makes a section across the point longer, and moves the ones after it', () => {
    const out = openGap(song([]), 5, 2, newId, NOW).sections;
    expect(out.map((s) => [s.id, s.start, s.end])).toEqual([
      ['v', 0, 4],
      ['c', 4, 10],
      ['b', 10, 12],
    ]);
  });

  it('holds a line at its value across the gap', () => {
    const s = song([track('t', [], { volumeLine: { on: true, points: [{ at: 0, db: 0 }, { at: 8, db: -8 }] } })]);
    const points = openGap(s, 4, 2, newId, NOW).tracks[0].volumeLine!.points;
    expect(points).toEqual([
      { at: 0, db: 0 },
      { at: 4, db: -4 },
      { at: 6, db: -4 },
      { at: 10, db: -8 },
    ]);
  });

  it("leaves a reference's lines where they are, in the mixes saved with the song too", () => {
    const volumeLine = { on: true, points: [{ at: 0, db: 0 }, { at: 12, db: -8 }] };
    const mix: MixVersion = { id: 'm', name: 'Mix 1', savedAt: NOW.toISOString(), tracks: { r: { volume: 1, pan: 0, muted: false, volumeLine } } };
    const s = song([track('r', [clip('x', 0, 20)], { reference: true, volumeLine })], { mixVersions: [mix] });
    for (const out of [openGap(s, 4, 2, newId, NOW), closeGap(s, 4, 6, newId, NOW), duplicateSection(s, 'c', newId, NOW), moveSectionTo(s, 'c', 0, newId, NOW)]) {
      expect(out.tracks[0].volumeLine).toEqual(volumeLine);
      expect(out.mixVersions![0].tracks.r.volumeLine).toEqual(volumeLine);
    }
  });

  it('only moves a line that is all after the point, and leaves one that is all before it', () => {
    const after = song([track('t', [], { panLine: { on: true, points: [{ at: 5, value: 1 }] } })]);
    expect(openGap(after, 4, 2, newId, NOW).tracks[0].panLine!.points).toEqual([{ at: 7, value: 1 }]);
    const before = song([track('t', [], { panLine: { on: true, points: [{ at: 1, value: 1 }] } })]);
    expect(openGap(before, 4, 2, newId, NOW).tracks[0].panLine!.points).toEqual([{ at: 1, value: 1 }]);
  });

  it("moves the lines kept in each mix version, so switching to one keeps them in step", () => {
    const version: MixVersion = { id: 'm', name: 'Loud', savedAt: NOW.toISOString(), tracks: { t: { volume: 1, pan: 0, muted: false, sendLine: { on: true, points: [{ at: 6, value: 0.5 }] } } } };
    const out = openGap(song([track('t', [])], { mixVersions: [version] }), 4, 2, newId, NOW);
    expect(out.mixVersions![0].tracks.t.sendLine!.points).toEqual([{ at: 8, value: 0.5 }]);
  });

  it("moves a note track's notes and a deleted take's clips, makes its clip longer uncut, and leaves a reference", () => {
    const s = song(
      [
        track('keys', [clip('made', 0, 20)], { notes: { notes: [{ id: 'n', pitch: 60, start: 5, length: 1, velocity: 100 }] } }),
        track('ref', [clip('r', 0, 20)], { reference: true }),
      ],
      { deletedTakes: [{ id: 'd', take: take('d'), clips: [{ trackId: 'x', trackName: 'X', clip: clip('dc', 6, 1) }], deletedAt: NOW.toISOString() }] },
    );
    const out = openGap(s, 4, 2, newId, NOW);
    expect(out.tracks[0].notes!.notes[0].start).toBe(7);
    expect(out.tracks[0].clips).toEqual([clip('made', 0, 22)]);
    expect(out.tracks[1].clips).toEqual(s.tracks[1].clips);
    expect(out.deletedTakes![0].clips[0].clip.start).toBe(8);
  });
});

describe('closeGap', () => {
  it('cuts the stretch out of a clip across it and closes up what was after', () => {
    const s = song([track('t', [clip('x', 0, 6), clip('y', 7, 2)])]);
    const out = closeGap(s, 2, 4, newId, NOW).tracks[0].clips;
    expect(out).toHaveLength(3);
    // The two sides crossfade across the join at 2, each running on into the other by half the fade.
    expect(out[0]).toMatchObject({ id: 'x', start: 0, length: 2 + PUNCH_FADE / 2, fadeOut: PUNCH_FADE });
    expect(out[1]).toMatchObject({ offset: 4 - PUNCH_FADE / 2, length: 2 + PUNCH_FADE / 2, fadeIn: PUNCH_FADE });
    expect(out[1].start).toBeCloseTo(2 - PUNCH_FADE / 2, 9);
    expect(out[2]).toMatchObject({ id: 'y', start: 5 });
  });

  it('drops a section inside the stretch, with its Drums beat, and cuts one across an edge short', () => {
    const beat = { bars: 1, steps: {} } as never;
    const s = song([track('d', [], { drums: { beats: { c: beat, b: beat, other: beat } } })]);
    const out = closeGap(s, 3, 8, newId, NOW);
    expect(out.sections.map((x) => [x.id, x.start, x.end])).toEqual([
      ['v', 0, 3],
      ['b', 3, 5],
    ]);
    expect(Object.keys(out.tracks[0].drums!.beats).sort()).toEqual(['b', 'other']);
  });

  it('jumps a line from its value at the start of the stretch to its value at the end', () => {
    const s = song([track('t', [], { volumeLine: { on: true, points: [{ at: 0, db: 0 }, { at: 8, db: -8 }] } })]);
    expect(closeGap(s, 2, 6, newId, NOW).tracks[0].volumeLine!.points).toEqual([
      { at: 0, db: 0 },
      { at: 2, db: -2 },
      { at: 2, db: -6 },
      { at: 4, db: -8 },
    ]);
  });

  it("drops a note that starts inside, and stops one that rings into it", () => {
    const s = song([track('k', [], { notes: { notes: [{ id: 'a', pitch: 60, start: 1, length: 3, velocity: 90 }, { id: 'b', pitch: 62, start: 3, length: 1, velocity: 90 }, { id: 'c', pitch: 64, start: 6, length: 1, velocity: 90 }] } })]);
    const notes = closeGap(s, 2, 4, newId, NOW).tracks[0].notes!.notes;
    expect(notes.map((x) => [x.id, x.start, x.length])).toEqual([
      ['a', 1, 1],
      ['c', 4, 1],
    ]);
  });
});

describe('insertBars and deleteBars', () => {
  it('work in whole bars from the start of the bar the playhead is in', () => {
    const s = song([track('t', [clip('x', 6, 2)])]);
    expect(barStartAt(s, 5.3)).toBe(4);
    expect(insertBars(s, 5.3, 2, newId, NOW).tracks[0].clips[0].start).toBe(10);
    expect(deleteBars(s, 5.3, 1, newId, NOW).tracks[0].clips[0].start).toBe(4);
  });

  it('count bars from bar 1 when it starts after the song does', () => {
    // Bar 1 at 0.5 s: bars start at 0.5, 2.5, 4.5...; 5.3 is in the bar from 4.5.
    const s = song([track('t', [clip('x', 6.5, 2)])], { barOne: 0.5 });
    expect(barStartAt(s, 5.3)).toBe(4.5);
    expect(barNumberAt(s, 5.3)).toBe(3);
    expect(barNumberAt(s, 0.2)).toBe(0);
    expect(insertBars(s, 5.3, 1, newId, NOW).tracks[0].clips[0].start).toBe(8.5);
    expect(deleteBars(s, 5.3, 1, newId, NOW).tracks[0].clips[0].start).toBe(4.5);
    // In the pickup, a bar inserted goes at the song's start, and bar 1 keeps its place in the music.
    expect(barStartAt(s, 0.2)).toBe(0);
  });

  it('take only the part of a pickup bar inside the song, and move bar 1 to stay on the music', () => {
    // Bar 1 at 0.5 s: the bar before it runs from -1.5 to 0.5, so deleting it takes 0.5 s off the start.
    const s = song([track('t', [clip('x', 2.5, 2)])], { barOne: 0.5 });
    const out = deleteBars(s, 0.2, 1, newId, NOW);
    expect(out.tracks[0].clips[0].start).toBe(2);
    expect(out.barOne).toBeUndefined();
    // Two bars from the pickup: the second, bar 1, goes too, and bar 2's start moves to the song's start.
    const two = deleteBars(s, 0.2, 2, newId, NOW);
    expect(two.tracks[0].clips[0].start).toBe(0);
    expect(two.barOne).toBeUndefined();
    // Bar 1 at 1.2 s in 4/4 at 120: deleting the pickup bar (-0.8 to 1.2) removes 1.2 s, and bar 1 is then at 0.
    expect(deleteBars(song([], { barOne: 1.2 }), 0.3, 1, newId, NOW).barOne).toBeUndefined();
  });

  it('change nothing without a tempo', () => {
    const s = song([track('t', [clip('x', 6, 2)])], { bpm: null });
    expect(insertBars(s, 4, 2, newId, NOW)).toBe(s);
    expect(deleteBars(s, 4, 2, newId, NOW)).toBe(s);
  });
});

describe('duplicateSection', () => {
  it('plays a section twice: a copy of all it holds right after it, and the rest moved along', () => {
    const s = song([track('t', [clip('x', 2, 4), clip('y', 8, 2)], { volumeLine: { on: true, points: [{ at: 4, db: 0 }, { at: 8, db: -4 }] } })]);
    const out = duplicateSection(s, 'c', newId, NOW);
    expect(out.sections.map((x) => [x.name, x.start, x.end])).toEqual([
      ['Verse', 0, 4],
      ['Chorus', 4, 8],
      ['Chorus 2', 8, 12],
      ['Bridge', 12, 14],
    ]);
    const clips = out.tracks[0].clips.map((c) => [c.start, c.offset, c.length]);
    // The part of x inside the chorus (4 to 6, 2 s into it) is copied to 8; y moves to 12.
    expect(clips).toEqual([
      [2, 0, 4],
      [8, 2, 2],
      [12, 0, 2],
    ]);
    const points = out.tracks[0].volumeLine!.points;
    expect(points).toEqual([
      { at: 4, db: 0 },
      { at: 8, db: -4 },
      { at: 8, db: 0 },
      { at: 12, db: -4 },
    ]);
  });

  it('gives the copy the Drums beat of the section it was copied from', () => {
    const beat = { bars: 2 } as never;
    const out = duplicateSection(song([track('d', [], { drums: { beats: { c: beat } } })]), 'c', newId, NOW);
    const copy = out.sections.find((x) => x.name === 'Chorus 2')!;
    expect(out.tracks[0].drums!.beats[copy.id]).toBe(beat);
  });
});

describe('moveSectionTo', () => {
  it('moves a section and all it holds earlier, closing the gap it left', () => {
    const s = song([track('t', [clip('v', 0, 4), clip('c', 4, 4, 10), clip('b', 8, 2, 20)])]);
    const out = moveSectionTo(s, 'c', 0, newId, NOW);
    expect(out.sections.map((x) => [x.id, x.start, x.end])).toEqual([
      ['c', 0, 4],
      ['v', 4, 8],
      ['b', 8, 10],
    ]);
    const byOffset = out.tracks[0].clips.map((c) => [c.offset, c.start]).sort((a, b) => a[0] - b[0]);
    expect(byOffset).toEqual([
      [0, 4],
      [10, 0],
      [20, 8],
    ]);
  });

  it('moves a section later, to the end', () => {
    const s = song([track('t', [clip('v', 0, 4), clip('c', 4, 4, 10), clip('b', 8, 2, 20)])]);
    const out = moveSectionTo(s, 'v', 10, newId, NOW);
    expect(out.sections.map((x) => [x.id, x.start, x.end])).toEqual([
      ['c', 0, 4],
      ['b', 4, 6],
      ['v', 6, 10],
    ]);
    expect(out.tracks[0].clips.map((c) => [c.offset, c.start]).sort((a, b) => a[0] - b[0])).toEqual([
      [0, 6],
      [10, 0],
      [20, 4],
    ]);
  });

  it('changes nothing moving a section into itself or where it already is', () => {
    const s = song([]);
    expect(moveSectionTo(s, 'c', 5, newId, NOW)).toBe(s);
    expect(moveSectionTo(s, 'c', 4, newId, NOW)).toBe(s);
  });
});

describe('moveTargets', () => {
  it("offers before each other section and the end, but not where it already is", () => {
    expect(moveTargets(song([]), 'v', 10)).toEqual([
      { at: 8, title: 'Before Bridge' },
      { at: 10, title: 'At the end' },
    ]);
    expect(moveTargets(song([]), 'b', 10)).toEqual([
      { at: 0, title: 'Before Verse' },
      { at: 4, title: 'Before Chorus' },
    ]);
  });
});

describe('dropTarget', () => {
  const targets = moveTargets(song([]), 'v', 10);
  const verse = { start: 0, end: 4 };
  it('is null while the middle of the dragged section is still over its own place', () => {
    expect(dropTarget(targets, verse, 0)).toBeNull();
    expect(dropTarget(targets, verse, 1.5)).toBeNull();
  });
  it('takes the target nearest the middle of the dragged section', () => {
    expect(dropTarget(targets, verse, 5)).toEqual({ at: 8, title: 'Before Bridge' });
    expect(dropTarget(targets, verse, 9)).toEqual({ at: 10, title: 'At the end' });
  });
  it('has nothing to drop on when there are no targets', () => {
    expect(dropTarget([], verse, 6)).toBeNull();
  });
});

describe('copyName', () => {
  it('numbers a copy after the names already taken', () => {
    expect(copyName('Chorus', ['Verse', 'Chorus'])).toBe('Chorus 2');
    expect(copyName('Chorus 2', ['Chorus', 'Chorus 2'])).toBe('Chorus 3');
  });
});

describe('barNumberAt and barsHint', () => {
  it('counts bars from 1 at the tempo, and has none without one', () => {
    expect(barNumberAt({ bpm: 120, beatsPerBar: 4 }, 0)).toBe(1);
    expect(barNumberAt({ bpm: 120, beatsPerBar: 4 }, 16.5)).toBe(9);
    expect(barNumberAt({ bpm: null, beatsPerBar: 4 }, 16.5)).toBeNull();
  });

  it('names the bars Delete takes out', () => {
    expect(barsHint(9, 1)).toContain('Delete takes out bar 9.');
    expect(barsHint(9, 2)).toContain('Delete takes out bars 9 and 10.');
    expect(barsHint(9, 4)).toContain('Delete takes out bars 9 to 12.');
    expect(barsHint(9, 1)).toContain('Insert puts an empty bar in');
    expect(barsHint(9, 1)).toContain('after it moves');
    expect(barsHint(9, 2)).toContain('after them moves');
  });
});

describe('times that are not whole milliseconds', () => {
  // 92 bpm: a bar is 2.6086956... s, so section edges and clips made to fit them never round evenly.
  const BAR = (4 * 60) / 92;
  const loopTake = (id: string, pass: number, at: number): Take => ({ ...take(id), loop: { id: 'l', pass, at } });

  it('moves a section whose clips fit it exactly without cutting them, and keeps a loop’s passes in one lane each', () => {
    const s: Song = {
      ...song([track('h', [
        { id: 'a2', takeId: 'p2', start: 8 * BAR, offset: 0, length: 4 * BAR },
        { id: 'a3', takeId: 'p3', start: 12 * BAR, offset: 4 * BAR, length: 4 * BAR },
      ])]),
      bpm: 92,
      takes: [loopTake('p1', 1, BAR), loopTake('p2', 2, 0), loopTake('p3', 3, 0)],
      sections: [section('v', 'Verse', 0, 8 * BAR), section('c', 'Chorus', 8 * BAR, 16 * BAR)],
    };
    const out = moveSectionTo(s, 'c', 0, newId, NOW);
    const clips = out.tracks[0].clips;
    expect(clips).toHaveLength(2);
    for (const c of clips) expect(c.fadeIn ?? 0).toBe(0);
    expect(clips[0]).toMatchObject({ takeId: 'p2', start: 0, offset: 0 });
    expect(clips[1].start - clips[1].offset).toBeCloseTo(0, 9);
    expect(lanesOf(out, out.tracks[0])).toHaveLength(lanesOf(s, s.tracks[0]).length);
  });
});

describe('the tab', () => {
  const tabNote = (id: string, start: number, fret = 3) => ({ id, start, string: 0, fret });
  const withTab = () => song([track('g', [], { tab: { on: true, notes: [tabNote('a', 1), tabNote('b', 5), tabNote('c', 9)] } })]);

  it('moves along when bars are put in', () => {
    const out = insertBars(withTab(), 4, 1, newId, NOW);
    expect(out.tracks[0].tab!.notes.map((x) => [x.id, x.start])).toEqual([
      ['a', 1],
      ['b', 7],
      ['c', 11],
    ]);
  });

  it('loses the notes in bars taken out, and closes up', () => {
    const out = deleteBars(withTab(), 4, 2, newId, NOW);
    expect(out.tracks[0].tab!.notes.map((x) => [x.id, x.start])).toEqual([
      ['a', 1],
      ['c', 5],
    ]);
  });

  it('is copied with a duplicated section', () => {
    const out = duplicateSection(withTab(), 'c', newId, NOW);
    expect(out.tracks[0].tab!.notes.map((x) => x.start)).toEqual([1, 5, 9, 13]);
    expect(new Set(out.tracks[0].tab!.notes.map((x) => x.id)).size).toBe(4);
  });

  it('goes with a section that moves', () => {
    const out = moveSectionTo(withTab(), 'c', 0, newId, NOW);
    // The moved note is a copy, as a Keys note is, so only where each lands is checked.
    expect(out.tracks[0].tab!.notes.map((x) => x.start)).toEqual([1, 5, 9]);
    expect(out.tracks[0].tab!.notes.filter((x) => x.id === 'a' || x.id === 'c').map((x) => x.start)).toEqual([5, 9]);
  });
});

describe('the lines either side of an edit', () => {
  // A slope that starts and ends outside every section, a jump at the Chorus's start, and one on its own end.
  const points = [{ at: 1, value: 0 }, { at: 4, value: 0.5 }, { at: 4, value: 0.9 }, { at: 6, value: 0.2 }, { at: 8, value: 0.4 }, { at: 8, value: 0.7 }, { at: 12, value: 1 }];
  const before = song([track('t', [clip('c1', 0, 12)], { panLine: { on: true, points } })]);
  /** Where each stretch of the edited song came from; times are read well inside and right up to its edges. */
  const plays = (after: Song, stretches: [from: number, to: number, was: number][]) => {
    for (const [from, to, was] of stretches)
      for (const into of [0.001, 0.4, 1, to - from - 0.4, to - from - 0.001])
        expect(lineValueAt(after.tracks[0].panLine!.points, from + into), `${from + into}`).toBeCloseTo(lineValueAt(points, was + into), 2);
  };

  it('play the same everywhere when a section is duplicated', () => {
    plays(duplicateSection(before, 'v', newId, NOW), [[0, 4, 0], [4, 8, 0], [8, 16, 4]]);
    plays(duplicateSection(before, 'c', newId, NOW), [[0, 8, 0], [8, 12, 4], [12, 16, 8]]);
    plays(duplicateSection(before, 'b', newId, NOW), [[0, 10, 0], [10, 12, 8], [12, 14, 10]]);
  });

  it('play the same everywhere when a section is moved', () => {
    plays(moveSectionTo(before, 'c', 0, newId, NOW), [[0, 4, 4], [4, 8, 0], [8, 12, 8]]);
    plays(moveSectionTo(before, 'v', 8, newId, NOW), [[0, 4, 4], [4, 8, 0], [8, 12, 8]]);
    plays(moveSectionTo(before, 'v', 12, newId, NOW), [[0, 8, 4], [8, 12, 0]]);
  });

  it('keep a jump the line starts with, at the end of the section copied', () => {
    const s = song([track('t', [], { panLine: { on: true, points: [{ at: 8, value: 0.8 }, { at: 8, value: 0.6 }, { at: 9, value: 0.9 }] } })]);
    expect(duplicateSection(s, 'c', newId, NOW).tracks[0].panLine!.points).toContainEqual({ at: 12, value: 0.6 });
  });

  it('play the same either side of bars put in or taken out', () => {
    plays(insertBars(before, 4, 1, newId, NOW), [[0, 4, 0], [6, 14, 4]]);
    plays(deleteBars(before, 4, 2, newId, NOW), [[0, 4, 0], [4, 8, 8]]);
  });
});

describe('comp lanes', () => {
  const lane = (id: string, start: number, length: number, offset = 0) => ({ ...clip(id, start, length, offset), takeId: 'b' });
  const comped = song([track('t', [clip('c1', 4.5, 3)], { lanes: [lane('l1', 4.5, 3)] })], { takes: [take('a'), take('b')] });
  const where = (s: Song) => s.tracks[0].lanes!.map((l) => [l.takeId, l.start, l.offset, l.length]);

  it('go with a section that moves', () => {
    expect(where(moveSectionTo(comped, 'c', 0, newId, NOW))).toEqual([['b', 0.5, 0, 3]]);
    expect(where(moveSectionTo(comped, 'c', 10, newId, NOW))).toEqual([['b', 6.5, 0, 3]]);
  });

  it('are copied with a duplicated section, one that runs past it as far as its end', () => {
    expect(where(duplicateSection(comped, 'c', newId, NOW))).toEqual([['b', 4.5, 0, 3], ['b', 8.5, 0, 3]]);
    const long = song([track('t', [clip('c1', 4.5, 3)], { lanes: [lane('l1', 3, 6)] })], { takes: [take('a'), take('b')] });
    expect(where(duplicateSection(long, 'c', newId, NOW))).toContainEqual(['b', 8, 1, 4]);
    expect(lanesOf(duplicateSection(long, 'c', newId, NOW), duplicateSection(long, 'c', newId, NOW).tracks[0])).toHaveLength(2);
  });
});

describe('a Drums track with clips of its own', () => {
  /** The drums made and put on the track, as src/state/useDrums.ts does after any change. */
  const made = (s: Song): Song => {
    const plan = drumPlan(s, s.tracks[1])!;
    return placeDrums(s, 'd', plan, `drums/${plan.key}.m4a`, NOW);
  };
  const drummed = (windows?: [number, number][]): Song => {
    const drums = { beats: { '': { steps: { kick: [1] } } }, swing: 0 } as unknown as Track['drums'];
    const s = made(song([track('g', [clip('g1', 0, 10)]), track('d', [], { drums })]));
    if (!windows) return s;
    const id = s.tracks[1].clips[0].takeId;
    return { ...s, tracks: [s.tracks[0], { ...s.tracks[1], clips: windows.map(([from, to], i) => ({ id: `w${i}`, takeId: id, start: from, offset: from, length: to - from })) }] };
  };
  const windows = (s: Song) =>
    made(s).tracks[1].clips.map((c) => {
      expect(c.offset).toBeCloseTo(c.start, 6);
      return [c.start, c.start + c.length].map((t) => Math.round(t * 1000) / 1000);
    });
  const end = (s: Song) => Math.round(drumPlan(s, s.tracks[1])!.played * 1000) / 1000;

  it('keep playing the same music when bars go in or out', () => {
    const chorus = drummed([[4, 8]]);
    expect(windows(insertBars(chorus, 4, 1, newId, NOW))).toEqual([[6, 10]]);
    expect(windows(insertBars(chorus, 6, 1, newId, NOW))).toEqual([[4, 10]]);
    expect(windows(insertBars(chorus, 8, 1, newId, NOW))).toEqual([[4, 8]]);
    expect(windows(deleteBars(chorus, 0, 1, newId, NOW))).toEqual([[2, 6]]);
    expect(windows(deleteBars(drummed([[0, 4], [6, 8]]), 2, 1, newId, NOW))).toEqual([[0, 2], [4, 6]]);
  });

  it('reach the end after if they did before, and only then', () => {
    const s = drummed();
    const toEnd = drummed([[4, end(s)]]);
    const after = insertBars(toEnd, 2, 4, newId, NOW);
    expect(windows(after)).toEqual([[12, end(after)]]);
    // Ends two seconds before the song's last bar does.
    expect(windows(insertBars(drummed([[0, 8]]), 2, 4, newId, NOW))).toEqual([[0, 16]]);
  });

  it('over the whole song are still one clip, whatever is done', () => {
    const s = drummed();
    for (const after of [insertBars(s, 0, 1, newId, NOW), insertBars(s, 4, 1, newId, NOW), insertBars(s, 10, 1, newId, NOW), deleteBars(s, 4, 1, newId, NOW), duplicateSection(s, 'v', newId, NOW), duplicateSection(s, 'c', newId, NOW), duplicateSection(s, 'b', newId, NOW), moveSectionTo(s, 'c', 0, newId, NOW), moveSectionTo(s, 'v', 8, newId, NOW), moveSectionTo(s, 'v', 10, newId, NOW)])
      expect(windows(after)).toEqual([[0, end(after)]]);
  });

  it('go with a section that is copied or moved', () => {
    expect(windows(duplicateSection(drummed([[4, 8]]), 'c', newId, NOW))).toEqual([[4, 8], [8, 12]]);
    expect(windows(duplicateSection(drummed([[5, 7]]), 'c', newId, NOW))).toEqual([[5, 7], [9, 11]]);
    expect(windows(moveSectionTo(drummed([[4, 8]]), 'c', 0, newId, NOW))).toEqual([[0, 4]]);
    expect(windows(moveSectionTo(drummed([[0, 4]]), 'v', 8, newId, NOW))).toEqual([[4, 8]]);
  });

  it('keep one clip when the bars it plays in are all taken out', () => {
    expect(windows(deleteBars(drummed([[4, 6]]), 4, 1, newId, NOW))).toHaveLength(1);
  });

  it('say how far their sound reaches once it is made again, even if it is the same sound', () => {
    const s = drummed([[4, 6]]);
    const plan = drumPlan(s, s.tracks[1])!;
    const after = made(insertBars(s, 40, 1, newId, NOW));
    expect(after.takes.find((t) => t.id === `drums-${plan.key}`)?.played).toBe(plan.played);
  });
});
