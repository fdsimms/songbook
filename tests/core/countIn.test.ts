import { describe, expect, it } from 'vitest';
import { countInBadge, countInBarsOf, countInLabel, songCountIn, takeClicks, takeCountInCut } from '../../src/core/countIn';
import { mergeSong } from '../../src/core/merge';
import { editSong, newSong, parseSong } from '../../src/core/song';

const now = new Date(2026, 11, 16, 12);
const settings = { countInBars: 1 };

describe('countInBarsOf', () => {
  it('follows Settings when the song picked none', () => {
    expect(countInBarsOf({}, settings)).toBe(1);
    expect(countInBarsOf({}, { countInBars: 2 })).toBe(2);
  });
  it('uses the song own, none included', () => {
    expect(countInBarsOf({ countInBars: 4 }, settings)).toBe(4);
    expect(countInBarsOf({ countInBars: 0 }, settings)).toBe(0);
  });
  it('ignores a value the picker cannot make', () => {
    expect(songCountIn(3)).toBeNull();
    expect(songCountIn('2')).toBeNull();
    expect(countInBarsOf({ countInBars: 9 }, settings)).toBe(1);
  });
});

describe('a song own count-in', () => {
  it('is stored by editSong and cleared by following Settings again', () => {
    const song = newSong('Slow one', now);
    const set = editSong(song, { countInBars: 2 }, now);
    expect(set.countInBars).toBe(2);
    const cleared = editSong(set, { countInBars: undefined }, now);
    expect('countInBars' in cleared).toBe(false);
  });
  it('reads back from the file, and a value it cannot play is dropped', () => {
    const song = editSong(newSong('Slow one', now), { countInBars: 0 }, now);
    expect(parseSong(JSON.stringify(song))?.countInBars).toBe(0);
    expect('countInBars' in (parseSong(JSON.stringify({ ...song, countInBars: 7 })) ?? {})).toBe(false);
  });
  it('merges from the device that changed it', () => {
    const base = newSong('Slow one', now);
    const ours = editSong(base, { countInBars: 4 }, now);
    const theirs = editSong(base, { key: 'D' }, now);
    const merged = mergeSong(base, ours, theirs);
    expect(merged.countInBars).toBe(4);
    expect(merged.key).toBe('D');
  });
});

describe('labels', () => {
  it('names the bars', () => {
    expect([0, 1, 2, 4].map(countInLabel)).toEqual(['None', '1 bar', '2 bars', '4 bars']);
  });
  it('badges only a count-in the song picked', () => {
    expect(countInBadge({})).toBeNull();
    expect(countInBadge({ countInBars: 0 })).toBe('No count-in');
    expect(countInBadge({ countInBars: 1 })).toBe('1-bar count-in');
    expect(countInBadge({ countInBars: 4 })).toBe('4-bar count-in');
  });
});

describe('a take recorded on its own', () => {
  const song = { bpm: 120, beatsPerBar: 4, beatUnit: 4, grouping: undefined, countInBars: undefined };

  it('counts in and clicks along, like a layer from the start of the song', () => {
    const { startAt, clicks } = takeClicks(song as never, { countInBars: 1, metronome: true });
    expect(startAt).toBeCloseTo(-2);
    expect(clicks[0].time).toBeCloseTo(-2);
    expect(clicks.some((c) => Math.abs(c.time) < 1e-9)).toBe(true);
    expect(clicks.some((c) => c.time > 100)).toBe(true);
  });

  it("counts in without clicking along with the metronome off, and doesn't click at all without a tempo", () => {
    const off = takeClicks(song as never, { countInBars: 1, metronome: false });
    expect(off.startAt).toBeCloseTo(-2);
    expect(off.clicks.every((c) => c.time < 0)).toBe(true);
    expect(takeClicks({ ...song, bpm: null } as never, { countInBars: 1, metronome: true })).toEqual({ startAt: 0, clicks: [] });
  });

  it('cuts the count-in off, so the take starts on the first beat', () => {
    // Started 2 s early; the first sample arrived at -1.99 and the delay is 0.01, so 2 s of the file is count-in.
    expect(takeCountInCut({ startAt: -2, firstSampleAt: -1.99, delay: 0.01, duration: 10 })).toBeCloseTo(2);
  });

  it('cuts nothing without a count-in, or when stopped during it', () => {
    expect(takeCountInCut({ startAt: 0, firstSampleAt: 0.01, delay: 0.05, duration: 10 })).toBe(0);
    expect(takeCountInCut({ startAt: -2, firstSampleAt: -1.99, delay: 0.01, duration: 1.5 })).toBe(0);
  });
});
