import { describe, expect, it } from 'vitest';
import { barNumberAt, barsHint, barStartAt, closeGap, copyName, deleteBars, dropTarget, duplicateSection, insertBars, moveSectionTo, moveTargets, openGap } from '../../src/core/arrange';
import { lanesOf } from '../../src/core/comp';
import { PUNCH_FADE } from '../../src/core/punch';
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

  it("moves a note track's notes and a deleted take's clips, but not a made clip or a reference", () => {
    const s = song(
      [
        track('keys', [clip('made', 0, 20)], { notes: { notes: [{ id: 'n', pitch: 60, start: 5, length: 1, velocity: 100 }] } }),
        track('ref', [clip('r', 0, 20)], { reference: true }),
      ],
      { deletedTakes: [{ id: 'd', take: take('d'), clips: [{ trackId: 'x', trackName: 'X', clip: clip('dc', 6, 1) }], deletedAt: NOW.toISOString() }] },
    );
    const out = openGap(s, 4, 2, newId, NOW);
    expect(out.tracks[0].notes!.notes[0].start).toBe(7);
    expect(out.tracks[0].clips).toEqual(s.tracks[0].clips);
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
