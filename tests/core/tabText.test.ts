import { describe, expect, it } from 'vitest';
import { asciiBars, parseAsciiTab } from '../../src/core/tabText';
import { emptyTab, notesInBar, writeFret } from '../../src/core/tab';
import type { Song, TrackTab } from '../../src/core/types';

const T0 = new Date(2026, 11, 11, 12);
// 120 beats a minute in 4: eight slots a bar.
const grid = { bpm: 120, beatsPerBar: 4 };
const song = { ...grid, tracks: [] } as Pick<Song, 'bpm' | 'beatsPerBar' | 'tracks'>;

describe('asciiBars', () => {
  it('writes a bar a string a line, highest first, a slot to a column group', () => {
    let tab: TrackTab = { on: true, notes: [] };
    tab = writeFret(tab, grid, 0, 0, 5, 3, T0);
    tab = writeFret(tab, grid, 0, 2, 0, 0, T0);
    tab = writeFret(tab, grid, 0, 4, 2, 12, T0);
    const [bar] = asciiBars(song, { tab });
    const dashes = (n: number) => '-'.repeat(n);
    expect(bar.bar).toBe(1);
    expect(bar.lines).toEqual([
      `e|--3-${dashes(28)}|`,
      `B|${dashes(32)}|`,
      `G|${dashes(32)}|`,
      `D|${dashes(16)}-12-${dashes(12)}|`,
      `A|${dashes(32)}|`,
      `E|${dashes(8)}--0-${dashes(20)}|`,
    ]);
    // Every line the same width.
    expect(new Set(bar.lines.map((l) => l.length)).size).toBe(1);
  });

  it('starts from a pickup bar before bar 1 when one has a note, numbered as the timeline numbers it', () => {
    const pickup = { ...song, barOne: 1.5 };
    const tab = writeFret(emptyTab(), pickup, -1, 6, 0, 3, T0);
    const bars = asciiBars(pickup, { tab });
    expect(bars.map((b) => b.bar)).toEqual([0]);
    expect(bars[0].lines[5]).toContain('-3-');
  });

  it('is empty for a track with no notes or a song with no tempo, and runs to the last bar with a note', () => {
    expect(asciiBars(song, {})).toEqual([]);
    expect(asciiBars(song, { tab: emptyTab() })).toEqual([]);
    const tab = writeFret(emptyTab(), grid, 2, 0, 0, 1, T0);
    expect(asciiBars(song, { tab }).map((b) => b.bar)).toEqual([1, 2, 3]);
    expect(asciiBars({ ...song, bpm: null as unknown as number }, { tab })).toEqual([]);
  });

  it('shows a technique after its fret and an x for a deadened note', () => {
    let tab: TrackTab = { on: true, notes: [] };
    tab = writeFret(tab, grid, 0, 0, 5, 'x', T0);
    tab = writeFret(tab, grid, 0, 1, 0, 5, T0);
    tab = { ...tab, notes: tab.notes.map((n) => (n.fret === 5 ? { ...n, technique: 'slide' as const } : n)) };
    const [bar] = asciiBars(song, { tab });
    expect(bar.lines[0]).toContain('--x-');
    expect(bar.lines[5]).toContain('-5/');
  });
});

describe('parseAsciiTab', () => {
  const text = [
    'e|-----0-----0-|-----3-----3-|',
    'B|---1-----1---|---0-----0---|',
    'G|-0-----0-----|-0-----0-----|',
    'D|-2-----------|-0-----------|',
    'A|-3-----------|-2-----------|',
    'E|-------------|-3-----------|',
  ].join('\n');

  it('reads a system into notes, the top line the highest string, a bar between the lines', () => {
    const r = parseAsciiTab(text, grid, 0, T0);
    expect(r.bars).toBe(2);
    expect(r.crowded).toBe(0);
    const tab: TrackTab = { on: true, notes: r.notes };
    expect(notesInBar(tab, grid, 0).map((n) => [n.string, n.fret]).sort()).toEqual(
      [[5, 0], [5, 0], [4, 1], [4, 1], [3, 0], [3, 0], [2, 2], [1, 3]].map((x) => x).sort(),
    );
    expect(notesInBar(tab, grid, 1)).toHaveLength(9);
  });

  it('spreads a bar over the slots, so spacing becomes timing', () => {
    const r = parseAsciiTab('e|0-------0-------|\nB|-----------------|\nG|-----------------|\nD|-----------------|\nA|-----------------|\nE|-----------------|', grid, 0, T0);
    expect(r.notes.map((n) => n.start)).toEqual([0, 1]);
  });

  it('starts at the bar it is asked to', () => {
    const r = parseAsciiTab(text, grid, 4, T0);
    expect(r.notes[0].start).toBeGreaterThanOrEqual(8);
    expect(r.bars).toBe(2);
  });

  it('reads two-digit frets, techniques and a deadened note', () => {
    const r = parseAsciiTab('e|-12h14--x---|\nB|------------|\nG|------------|\nD|------------|\nA|------------|\nE|------------|', grid, 0, T0);
    expect(r.notes.map((n) => [n.fret, n.technique, n.muted])).toEqual([
      [12, 'hammer', undefined],
      [14, undefined, undefined],
      [0, undefined, true],
    ]);
  });

  it('reads tab without bar lines a note to a slot', () => {
    const r = parseAsciiTab('e---0---0---0---0---0---0---0---0---0---\nB---------------------------------------\nG---------------------------------------\nD---------------------------------------\nA---------------------------------------\nE---------------------------------------', grid, 0, T0);
    expect(r.notes).toHaveLength(9);
    expect(r.bars).toBe(2);
    expect(notesInBar({ on: true, notes: r.notes }, grid, 0)).toHaveLength(8);
  });

  it('skips a system that is not six strings and says so', () => {
    const bass = 'G|--0--|\nD|--2--|\nA|--3--|\nE|-----|';
    const r = parseAsciiTab(`${bass}\n\n${text}`, grid, 0, T0);
    expect(r.skippedSystems).toBe(1);
    expect(r.notes.length).toBeGreaterThan(0);
  });

  it('counts notes that have no free slot rather than dropping them', () => {
    // Nine columns in an eight-slot bar all land late: the last has nowhere to go.
    const row = 'e|0-0-0-0-0-0-0-0-0|';
    const dash = 'B|------------------|\nG|------------------|\nD|------------------|\nA|------------------|\nE|------------------|';
    const r = parseAsciiTab(`${row}\n${dash}`, grid, 0, T0);
    expect(r.notes.length + r.crowded).toBe(9);
  });

  it('reads nothing from text with no tab in it, or without a tempo', () => {
    expect(parseAsciiTab('Hello there\nno tab here', grid, 0, T0)).toMatchObject({ notes: [], skippedSystems: 0 });
    expect(parseAsciiTab(text, { bpm: null as unknown as number, beatsPerBar: 4 }, 0, T0).notes).toEqual([]);
  });

  it('gives every note its own id', () => {
    const r = parseAsciiTab(text, grid, 0, T0);
    expect(new Set(r.notes.map((n) => n.id)).size).toBe(r.notes.length);
  });
});
