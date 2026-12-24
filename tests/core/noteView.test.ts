import { describe, expect, it } from 'vitest';
import { barStrip, chordsOfBar, loudnessAt, loudnessBarAt, loudnessBars, soundingAt, timedChords, type TimedChord } from '../../src/core/noteView';
import type { Note } from '../../src/core/types';

const note = (id: string, pitch: number, start: number, length = 0.5, velocity = 90): Note => ({ id, pitch, start, length, velocity });
/** 120 bpm in 4/4: a bar is 2 s, a beat half a second. */
const song = { bpm: 120, beatsPerBar: 4, beatUnit: 4 };
const chord = (at: number, name: string): TimedChord => ({ at, chord: name, key: 'G' });

describe('the chords over the bars', () => {
  it('takes them from the words, where each is sung', () => {
    const word = (text: string, at: number, c: string | null) => ({ text, at, end: at + 0.3, chord: c });
    const lines = [
      { index: 1, key: 'G', heard: true, words: [word('late', 5, 'C'), word('but', 5.5, null)] },
      { index: 0, key: 'Em', heard: true, words: [word('Leave', 1, 'G')] },
    ];
    expect(timedChords(lines)).toEqual([
      { at: 1, chord: 'G', key: 'Em' },
      { at: 5, chord: 'C', key: 'G' },
    ]);
  });

  it("gives a bar the chords that change in it, and one sung just ahead of it", () => {
    const chords = [chord(0, 'G'), chord(3.6, 'D'), chord(5, 'C')];
    expect(chordsOfBar(chords, song, 0).map((c) => c.chord)).toEqual(['G']);
    expect(chordsOfBar(chords, song, 1)).toEqual([]);
    expect(chordsOfBar(chords, song, 2).map((c) => c.chord)).toEqual(['D', 'C']);
    expect(chordsOfBar(chords, { ...song, bpm: null }, 0)).toEqual([]);
  });

  const widthOf = (t: string) => t.length * 8;

  it('puts a number at each bar and a chord beside it', () => {
    const strip = barStrip(song, 0, 3, [{ at: 2, text: 'Em' }, { at: 3, text: 'D' }], 100, widthOf);
    expect(strip.bars).toEqual([{ x: 0, text: '1' }, { x: 200, text: '2' }, { x: 400, text: '3' }]);
    // The number is 8 wide with 16 after it.
    expect(strip.chords).toEqual([{ x: 224, text: 'Em' }, { x: 300, text: 'D' }]);
  });

  it('never draws a chord over a number or another chord', () => {
    const strip = barStrip(song, 0, 3, [{ at: 1.9, text: 'Am7' }, { at: 2.05, text: 'D' }], 100, widthOf);
    expect(strip.chords[0].x).toBe(224);
    expect(strip.chords[1].x).toBe(224 + 24 + 16);
  });

  it("starts a pickup's number at the song's start", () => {
    expect(barStrip({ ...song, barOne: 1.5 }, -1, 2, [], 100, widthOf).bars).toEqual([{ x: 0, text: '0' }, { x: 150, text: '1' }]);
  });
});

describe('what is sounding', () => {
  it('is each pitch with a note at that moment, once', () => {
    const notes = [note('a', 60, 0, 1), note('b', 64, 0.5, 1), note('c', 60, 0.2, 1)];
    expect(soundingAt(notes, 0.1)).toEqual([60]);
    expect(soundingAt(notes, 0.6)).toEqual([60, 64]);
    expect(soundingAt(notes, 1.5)).toEqual([]);
  });
});

describe('the loudness row', () => {
  it('has a bar where each note starts, side by side for a chord', () => {
    const bars = loudnessBars([note('e', 64, 1), note('c', 60, 1), note('later', 60, 1.5, 0.5, 40)], 100);
    expect(bars).toEqual([
      { id: 'c', x: 100, velocity: 90 },
      { id: 'e', x: 114, velocity: 90 },
      { id: 'later', x: 150, velocity: 40 },
    ]);
  });

  it('takes the bar under a touch, or the nearest close by', () => {
    const bars = loudnessBars([note('c', 60, 1), note('e', 64, 1)], 100);
    expect(loudnessBarAt(bars, 105)).toBe('c');
    expect(loudnessBarAt(bars, 120)).toBe('e');
    expect(loudnessBarAt(bars, 95)).toBe('c');
    expect(loudnessBarAt(bars, 80)).toBeNull();
  });

  it('is louder higher up, from 1 to 127', () => {
    expect(loudnessAt(0, 50)).toBe(127);
    expect(loudnessAt(25, 50)).toBe(64);
    expect(loudnessAt(60, 50)).toBe(1);
    expect(loudnessAt(-10, 50)).toBe(127);
  });
});
