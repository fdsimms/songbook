import { describe, expect, it } from 'vitest';
import { newSong } from '../../src/core/song';
import type { Clip, HeardWord, Section, Song, Take, Track } from '../../src/core/types';
import { ballLift, ballOf, ballShown, LONGEST_BOUNCE, rowRuns, wordsRow, type RowLine } from '../../src/core/wordsRow';
import { demoSong } from '../../src/state/demo';

const NOW = new Date(2026, 11, 23, 12);

/** Words one every half second from `from`, in the take's own time. */
const heard = (text: string, from: number): HeardWord[] => text.split(' ').map((w, i) => ({ text: w, at: from + i * 0.5, length: 0.4 }));
const take = (id: string, words?: HeardWord[]): Take => ({ id, file: `audio/${id}.m4a`, name: `Take ${id}`, duration: 60, recordedAt: NOW.toISOString(), starred: false, note: '', words });
const clip = (id: string, takeId: string, start: number, offset = 0, length = 30): Clip => ({ id, takeId, start, offset, length });
const track = (id: string, clips: Clip[], extra: Partial<Track> = {}): Track => ({ id, name: id, volume: 1, pan: 0, muted: false, solo: false, clips, ...extra });
const section = (id: string, name: string, start: number, end: number): Section => ({ id, name, start, end });

const LYRICS = '[Verse]\n[G]Morning light [Em]on the water\n[C]Paper boats are [D]floating by\n\n[Chorus]\n[C]Carry me over the hill';
function song(extra: Partial<Song> = {}): Song {
  return { ...newSong('Song', NOW), lyrics: LYRICS, key: 'G', bpm: 120, beatsPerBar: 4, ...extra };
}
const text = (line: RowLine) => line.words.map((w) => w.text).join(' ');

describe('wordsRow, from the words heard', () => {
  it('puts each word where the clip sings it, with its chord', () => {
    const s = song({ takes: [take('v', heard('morning light on the water', 4))], tracks: [track('a', [clip('c', 'v', 10, 2)])] });
    const [line] = wordsRow(s);
    expect(line).toMatchObject({ index: 1, heard: true, key: 'G' });
    expect(line.words.map((w) => [w.text, w.at, w.chord])).toEqual([
      ['Morning', 12, 'G'],
      ['light', 12.5, null],
      ['on', 13, 'Em'],
      ['the', 13.5, null],
      ['water', 14, null],
    ]);
  });

  it('gives a word that was misheard a time between its neighbors, and one before the first a time before it', () => {
    const s = song({ takes: [take('v', heard('warning light on a water', 4))], tracks: [track('a', [clip('c', 'v', 0)])] });
    const [line] = wordsRow(s);
    const at = line.words.map((w) => w.at);
    expect(at[1]).toBe(4.5);
    expect(at[0]).toBeLessThan(4.5);
    expect(at[3]).toBeGreaterThan(at[2]);
    expect(at[3]).toBeLessThan(at[4]);
  });

  it('shows a line each time it is sung, and once where two tracks sing it together', () => {
    const chorus = 'carry me over the hill';
    const s = song({
      takes: [take('v', [...heard(chorus, 1), ...heard(chorus, 11)]), take('h', heard(chorus, 1.1))],
      tracks: [track('a', [clip('c', 'v', 0)]), track('b', [clip('d', 'h', 0)])],
    });
    expect(wordsRow(s).map((l) => [text(l), Math.round(l.words[0].at)])).toEqual([
      ['Carry me over the hill', 1],
      ['Carry me over the hill', 11],
    ]);
  });

  it("doesn't listen to a reference, and leaves out what a clip trims off", () => {
    const words = heard('morning light on the water', 4);
    expect(wordsRow(song({ takes: [take('v', words)], tracks: [track('a', [clip('c', 'v', 0)], { reference: true })] }))).toEqual([]);
    expect(wordsRow(song({ takes: [take('v', words)], tracks: [track('a', [clip('c', 'v', 0, 8)])] }))).toEqual([]);
  });
});

describe('wordsRow, from the sections', () => {
  it("spreads a section's lines over it when none was heard", () => {
    const lines = wordsRow(song({ sections: [section('s', 'Verse', 0, 16), section('t', 'Chorus', 16, 24)] }));
    expect(lines.map((l) => [text(l), l.words[0].at, l.heard])).toEqual([
      ['Morning light on the water', 0, false],
      ['Paper boats are floating by', 8, false],
      ['Carry me over the hill', 16, false],
    ]);
    for (const l of lines) for (let i = 1; i < l.words.length; i++) expect(l.words[i].at).toBeGreaterThan(l.words[i - 1].at);
  });

  it('puts a line that was not heard in the room around the ones that were', () => {
    const s = song({ sections: [section('s', 'Verse', 0, 16)], takes: [take('v', heard('paper boats are floating by', 9))], tracks: [track('a', [clip('c', 'v', 0)])] });
    const lines = wordsRow(s);
    expect(lines.map((l) => [l.index, l.heard])).toEqual([[1, false], [2, true]]);
    expect(lines[0].words[0].at).toBe(0);
    expect(lines[0].words[4].end).toBeLessThanOrEqual(9);
  });

  it('leaves a line out where there is no room for it', () => {
    const s = song({ sections: [section('s', 'Verse', 8.8, 16)], takes: [take('v', heard('paper boats are floating by', 9))], tracks: [track('a', [clip('c', 'v', 0)])] });
    expect(wordsRow(s).map((l) => l.index)).toEqual([2]);
  });

  it('writes a repeated section out in the key it is repeated in', () => {
    const s = song({ lyrics: `${LYRICS}\n\n{key: A}\n[Chorus]`, sections: [section('a', 'Chorus', 0, 8), section('b', 'Chorus', 8, 16)] });
    expect(wordsRow(s).map((l) => [l.words[0].chord, l.key])).toEqual([['C', 'G'], ['D', 'A']]);
  });

  it('is empty with no words, and when nothing says where they go', () => {
    expect(wordsRow(song({ lyrics: '', sections: [section('s', 'Verse', 0, 16)] }))).toEqual([]);
    expect(wordsRow(song())).toEqual([]);
  });
});

describe('chords on words', () => {
  const chordsOf = (lyrics: string) => wordsRow(song({ lyrics: `[Verse]\n${lyrics}`, sections: [section('s', 'Verse', 0, 16)] })).flatMap((l) => l.words.map((w) => [w.text, w.chord]));
  it('keeps a chord written inside a word on that word', () => {
    expect(chordsOf('Float [G]away, sing hal[D]lelujah')).toEqual([['Float', null], ['away,', 'G'], ['sing', null], ['hallelujah', 'D']]);
  });
  it('keeps a chord after the last word, and a line of chords alone', () => {
    expect(chordsOf('Float [G]away [D]')).toEqual([['Float', null], ['away', 'G'], ['', 'D']]);
    expect(chordsOf('[G] [Em]')).toEqual([['', 'G Em']]);
  });
});

describe('rowRuns', () => {
  const wide = (s: string) => s.length * 6;
  const runs = (lines: RowLine[], pps: number) => rowRuns(lines, pps, (c) => c, wide, wide);
  const lines = wordsRow(song({ takes: [take('v', [...heard('morning light on the water', 0), ...heard('paper boats are floating by', 6)])], tracks: [track('a', [clip('c', 'v', 0)])] }));

  it('puts every word where it is sung when there is room', () => {
    expect(runs(lines, 200).slice(0, 5)).toEqual([
      { x: 0, text: 'Morning', chord: 'G', heard: true },
      { x: 100, text: 'light', chord: null, heard: true },
      { x: 200, text: 'on', chord: 'Em', heard: true },
      { x: 300, text: 'the', chord: null, heard: true },
      { x: 400, text: 'water', chord: null, heard: true },
    ]);
  });

  it('runs the words of a line together when there is not, starting where it is sung', () => {
    expect(runs(lines, 40)).toEqual([
      { x: 0, text: 'Morning light', chord: 'G', heard: true },
      { x: 84, text: 'on the water', chord: 'Em', heard: true },
      { x: 240, text: 'Paper boats are', chord: 'C', heard: true },
      { x: 336, text: 'floating by', chord: 'D', heard: true },
    ]);
  });

  it('cuts a line off before the next one starts', () => {
    const [first, ...rest] = runs(lines, 16);
    // One word more than fits, so it ends in an ellipsis.
    expect(first.text).toBe('Morning light on');
    expect(first.x + (first.width ?? 0)).toBeLessThanOrEqual(96 - 18);
    expect(rest[0]).toMatchObject({ x: 96, text: 'Paper boats are' });
  });

  it('says which words are only a guess', () => {
    const s = song({ sections: [section('s', 'Verse', 0, 16)], takes: [take('v', heard('morning light on the water', 1))], tracks: [track('a', [clip('c', 'v', 0)])] });
    const all = runs(wordsRow(s), 200);
    expect(all.filter((r) => r.heard).map((r) => r.text)).toEqual(['Morning', 'light', 'on', 'the', 'water']);
    expect(all.filter((r) => !r.heard).map((r) => r.text).join(' ')).toBe('Paper boats are floating by');
  });

  it('never lets one line run over another at any zoom', () => {
    for (let pps = 2; pps < 300; pps += 7) {
      const all = runs(wordsRow(demoSong(NOW)), pps);
      const ends = all.map((r) => r.x + (r.width ?? wide(r.text)));
      for (let i = 1; i < all.length; i++) expect(all[i].x, `at ${pps}`).toBeGreaterThanOrEqual(ends[i - 1] - 0.01);
    }
  });
});

describe('the ball', () => {
  const meter = { bpm: 120, beatsPerBar: 4, beatUnit: 4 };
  /** A line with a word at each of `at`, the last one ending at `end`. */
  const line = (at: number[], end: number, isHeard = true): RowLine => ({ index: 0, key: 'G', heard: isHeard, words: at.map((t, i) => ({ text: 'la', at: t, end: at[i + 1] ?? end, chord: null })) });

  it('is not there over lines nobody was heard singing, or with no words', () => {
    const spreadOut = wordsRow(song({ sections: [section('s', 'Verse', 0, 16)] }));
    expect(spreadOut.length).toBeGreaterThan(0);
    expect(ballOf(meter, spreadOut)).toEqual({ parts: [], stops: [] });
    expect(ballOf(meter, [])).toEqual({ parts: [], stops: [] });
  });

  it('comes in a beat before the first word, lands on the words, and leaves after the last', () => {
    const s = song({ takes: [take('v', heard('morning light on the water', 4.1))], tracks: [track('a', [clip('c', 'v', 0)])] });
    const { parts, stops } = ballOf(meter, wordsRow(s));
    expect(parts).toEqual([{ from: expect.closeTo(3.6), to: expect.closeTo(6.5) }]);
    expect(stops).toEqual([3.6, 4.1, 4.6, 5.1, 5.6, 6.1, 6.5].map((t) => expect.closeTo(t)));
  });

  it('stays between two heard lines less than a bar apart, on the beat', () => {
    const { parts, stops } = ballOf(meter, [line([4, 4.5], 5), line([6.5, 7], 7.4)]);
    expect(parts).toEqual([{ from: 3.5, to: 7.4 }]);
    expect(stops).toEqual([3.5, 4, 4.5, 5, 5.5, 6, 6.5, 7]);
  });

  it('leaves between two a bar or more apart, and where a guessed line is between them', () => {
    expect(ballOf(meter, [line([4, 4.5], 5), line([7, 7.5], 8)]).parts).toEqual([{ from: 3.5, to: 5 }, { from: 6.5, to: 8 }]);
    expect(ballOf(meter, [line([4, 4.5], 5), line([5, 5.5], 6, false), line([6.5, 7], 7.4)]).parts).toEqual([{ from: 3.5, to: 5 }, { from: 6, to: 7.4 }]);
  });

  it('never comes in over the line before it, however slow the beat', () => {
    const { parts, stops } = ballOf({ ...meter, bpm: 30 }, [line([4, 4.5], 5), line([5, 5.5], 6, false), line([6, 6.5], 7)]);
    expect(parts).toEqual([{ from: 2, to: 5 }, { from: 5, to: 7 }]);
    expect(stops).toEqual([...stops].sort((a, b) => a - b));
  });

  it('counts a compound meter in its felt beats and slows down for fast music', () => {
    // One word at the start and the next a long way off, so the beats between show.
    expect(ballOf({ bpm: 240, beatsPerBar: 6, beatUnit: 8 }, [line([0, 3], 3.1)]).stops).toEqual([-0.75, 0, 0.75, 1.5, 2.25, 3]);
    expect(ballOf({ bpm: 300, beatsPerBar: 4, beatUnit: 4 }, [line([0, 1.2], 1.3)]).stops).toEqual([-0.4, 0, 0.4, 0.8, 1.2].map((t) => expect.closeTo(t)));
  });

  it('only has the words with no tempo, and comes in one long bounce before them', () => {
    expect(ballOf({ ...meter, bpm: null }, [line([4, 7], 8)])).toEqual({ parts: [{ from: 4 - LONGEST_BOUNCE, to: 8 }], stops: [4 - LONGEST_BOUNCE, 4, 7] });
  });

  it('fades in before it bounces and out after the last word', () => {
    const parts = [{ from: 3, to: 5 }];
    for (const t of [3, 4, 5]) expect(ballShown(parts, t)).toBe(1);
    for (const t of [0, 2.8, 5.3, 9]) expect(ballShown(parts, t)).toBe(0);
    expect(ballShown(parts, 2.9)).toBeGreaterThan(0);
    expect(ballShown(parts, 5.1)).toBeCloseTo(0.5);
    expect(ballShown([], 4)).toBe(0);
  });

  it('is down on each stop and highest between two', () => {
    const stops = [0, 0.5, 1];
    for (const t of stops) expect(ballLift(stops, t)).toBe(0);
    expect(ballLift(stops, 0.25)).toBeGreaterThan(ballLift(stops, 0.1));
    expect(ballLift(stops, 0.25)).toBeGreaterThan(0.9);
    expect(ballLift(stops, -1)).toBe(0);
    expect(ballLift(stops, 9)).toBe(0);
  });

  it('waits through a long gap, then bounces into the next word', () => {
    const stops = [0, 4];
    expect(ballLift(stops, 2)).toBe(0);
    expect(ballLift(stops, 4 - LONGEST_BOUNCE / 2)).toBe(1);
  });
});
