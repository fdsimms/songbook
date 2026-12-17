import { describe, expect, it } from 'vitest';
import { newSong, editSong, parseSong } from '../../src/core/song';
import { beatUnitOf, clickFor, feltBeats, feltName, isCompound, defaultGrouping, groupingOptions, groupsOf, signatureLabel, steppedBeats, steppedUnit } from '../../src/core/timeSignature';
import { clicksFor, barBeat } from '../../src/core/timeline';
import { clickGridOf } from '../../src/core/grid';
import { echoTimeLabel } from '../../src/core/effects';

const NOW = new Date(2026, 11, 15, 12);
const song = (beatsPerBar: number, extra: object = {}) => ({ ...newSong('T', NOW), beatsPerBar, ...extra });

describe('beatUnitOf', () => {
  it('reads a song from before the bottom number as 6/8 at 6 beats and quarters otherwise', () => {
    expect(beatUnitOf(song(6))).toBe(8);
    expect(beatUnitOf(song(4))).toBe(4);
    expect(beatUnitOf(song(3))).toBe(4);
  });
  it('uses the bottom number when there is one, and ignores one it does not offer', () => {
    expect(beatUnitOf(song(6, { beatUnit: 4 }))).toBe(4);
    expect(beatUnitOf(song(7, { beatUnit: 8 }))).toBe(8);
    expect(beatUnitOf(song(7, { beatUnit: 5 }))).toBe(4);
  });
});

describe('defaultGrouping', () => {
  it('is single beats up to 4, and threes in 6/8, 9/8 and 12/8', () => {
    expect(defaultGrouping(4, 4)).toEqual([1, 1, 1, 1]);
    expect(defaultGrouping(6, 8)).toEqual([3, 3]);
    expect(defaultGrouping(9, 8)).toEqual([3, 3, 3]);
    expect(defaultGrouping(12, 8)).toEqual([3, 3, 3, 3]);
  });
  it('is twos with a last three for the rest', () => {
    expect(defaultGrouping(5, 4)).toEqual([2, 3]);
    expect(defaultGrouping(7, 8)).toEqual([2, 2, 3]);
    expect(defaultGrouping(8, 8)).toEqual([2, 2, 2, 2]);
    expect(defaultGrouping(6, 4)).toEqual([2, 2, 2]);
  });
});

describe('groupsOf and groupingOptions', () => {
  it('uses a grouping that adds up and falls back to the default when it does not', () => {
    expect(groupsOf(song(7, { beatUnit: 8, grouping: [3, 2, 2] }))).toEqual([3, 2, 2]);
    expect(groupsOf(song(7, { beatUnit: 8, grouping: [3, 3] }))).toEqual([2, 2, 3]);
  });
  it('offers nothing to choose in 4/4 or 6/8, and the twos and threes in 7/8', () => {
    expect(groupingOptions(song(4))).toEqual([]);
    expect(groupingOptions(song(6))).toEqual([]);
    expect(groupingOptions(song(7, { beatUnit: 8 }))).toEqual([[3, 2, 2], [2, 3, 2], [2, 2, 3]]);
  });
  it('always includes the one in use', () => {
    const s = song(11, { beatUnit: 8, grouping: [4, 4, 3] });
    expect(groupingOptions(s)).toContainEqual([4, 4, 3]);
  });
});

describe('clickFor', () => {
  it('accents the bar start and gives each later group of 2 or more a medium click', () => {
    const g = [2, 2, 3];
    expect([0, 1, 2, 3, 4, 5, 6, 7].map((n) => clickFor(n, 7, g))).toEqual([
      { accent: true },
      { accent: false },
      { accent: false, medium: true },
      { accent: false },
      { accent: false, medium: true },
      { accent: false },
      { accent: false },
      { accent: true },
    ]);
  });
  it('leaves 4/4 as it was: an accent and plain beats', () => {
    expect([0, 1, 2, 3].map((n) => clickFor(n, 4, [1, 1, 1, 1]))).toEqual([{ accent: true }, { accent: false }, { accent: false }, { accent: false }]);
  });
  it('counts back before 0 for a count-in', () => {
    expect(clickFor(-3, 6, [3, 3])).toEqual({ accent: false, medium: true });
  });
});

describe('the metronome in 6/8', () => {
  it('clicks every eighth at the tempo with a medium click on the 4th', () => {
    const { clicks } = clicksFor({ grid: clickGridOf({ bpm: 120, beatsPerBar: 6, beatUnit: 8, grouping: [3, 3] }), from: 0, until: 3, countInBars: 0, metronome: true });
    expect(clicks.slice(0, 7).map((c) => [c.time, c.accent, !!c.medium])).toEqual([
      [0, true, false],
      [0.5, false, false],
      [1, false, false],
      [1.5, false, true],
      [2, false, false],
      [2.5, false, false],
      [3, true, false],
    ]);
  });
  it('keeps a bar as long as before the bottom number existed', () => {
    expect(barBeat(3, { bpm: 120, beatsPerBar: 6 })).toBe('2.1');
  });
});

describe('editing the signature', () => {
  it('keeps the note when only the beats change, so a 6/8 song moved to 7 stays in eighths', () => {
    expect(editSong(song(6), { beatsPerBar: 7 }, NOW)).toMatchObject({ beatsPerBar: 7, beatUnit: 8 });
  });
  it('drops a grouping that no longer adds up, or is the signature own', () => {
    const s = song(7, { beatUnit: 8, grouping: [3, 2, 2] });
    expect(editSong(s, { beatsPerBar: 5 }, NOW).grouping).toBeUndefined();
    expect(editSong(s, { grouping: [2, 2, 3] }, NOW).grouping).toBeUndefined();
    expect(editSong(s, { grouping: [2, 3, 2] }, NOW).grouping).toEqual([2, 3, 2]);
  });
  it('reads back through the file', () => {
    const s = editSong(song(7), { beatUnit: 8, grouping: [3, 2, 2] }, NOW);
    expect(parseSong(JSON.stringify(s))).toMatchObject({ beatsPerBar: 7, beatUnit: 8, grouping: [3, 2, 2] });
  });
});

describe('labels and steps', () => {
  it('writes the signature', () => {
    expect(signatureLabel(song(6))).toBe('6/8');
    expect(signatureLabel(song(5, { beatUnit: 16 }))).toBe('5/16');
  });
  it('steps within the limits', () => {
    expect(steppedBeats(16, 1)).toBe(16);
    expect(steppedBeats(1, -1)).toBe(1);
    expect(steppedUnit(2, -1)).toBe(2);
    expect(steppedUnit(16, 1)).toBe(16);
    expect(steppedUnit(4, 1)).toBe(8);
  });
  it('names an echo time by the beat note', () => {
    expect(echoTimeLabel(1, 100, 4)).toBe('1/4');
    expect(echoTimeLabel(1, 100, 8)).toBe('1/8');
    expect(echoTimeLabel(2, 100, 2)).toBe('Whole');
  });
});

describe('the demo song', () => {
  it('shows a 7/8 with its grouping', async () => {
    const { demoIdea } = await import('../../src/state/demo');
    const idea = demoIdea(NOW);
    expect(signatureLabel(idea)).toBe('7/8');
    expect(groupsOf(idea)).toEqual([2, 3, 2]);
  });
});

describe('compound meters', () => {
  it('are 6/8, 9/8 and 12/8 (and their sixteenths), counted in dotted notes', () => {
    expect(isCompound({ beatsPerBar: 6, beatUnit: 8 })).toBe(true);
    expect(isCompound({ beatsPerBar: 12, beatUnit: 8 })).toBe(true);
    expect(isCompound({ beatsPerBar: 3, beatUnit: 8 })).toBe(false);
    expect(isCompound({ beatsPerBar: 6, beatUnit: 4 })).toBe(false);
    expect(isCompound({ beatsPerBar: 7, beatUnit: 8 })).toBe(false);
    expect(feltBeats({ beatsPerBar: 9, beatUnit: 8 })).toBe(3);
    expect(feltBeats({ beatsPerBar: 4 })).toBe(1);
    expect(feltName({ beatsPerBar: 6, beatUnit: 8 })).toBe('dotted quarter');
    expect(feltName({ beatsPerBar: 6, beatUnit: 16 })).toBe('dotted eighth');
    expect(feltName({ beatsPerBar: 4 })).toBeNull();
  });
});
