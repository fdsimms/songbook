import { describe, expect, it } from 'vitest';
import { barStrip, chordsOfBar, drawnLoudness, loudnessAt, loudnessBarAt, loudnessBars, middlePitch, soundingAt, stripTapped, timedChords, turnedLoudness, type TimedChord } from '../../src/core/noteView';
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
    expect(strip.bars).toEqual([{ x: 0, text: '1', at: 0 }, { x: 200, text: '2', at: 2 }, { x: 400, text: '3', at: 4 }]);
    // The number is 8 wide with 16 after it.
    expect(strip.chords).toEqual([{ x: 224, text: 'Em' }, { x: 300, text: 'D' }]);
  });

  it('never draws a chord over a number or another chord', () => {
    const strip = barStrip(song, 0, 3, [{ at: 1.9, text: 'Am7' }, { at: 2.05, text: 'D' }], 100, widthOf);
    expect(strip.chords[0].x).toBe(224);
    expect(strip.chords[1].x).toBe(224 + 24 + 16);
  });

  it("starts a pickup's number at the song's start", () => {
    expect(barStrip({ ...song, barOne: 1.5 }, -1, 2, [], 100, widthOf).bars).toEqual([{ x: 0, text: '0', at: 0 }, { x: 150, text: '1', at: 1.5 }]);
  });

  it('numbers fewer bars zoomed out, from bar 1, and leaves out chords with no room', () => {
    // A bar is 20 points, and a number with its gap 32.
    const strip = barStrip(song, 0, 12, [{ at: 0, text: 'G' }, { at: 2, text: 'Em' }, { at: 4, text: 'C' }, { at: 6, text: 'D' }, { at: 8, text: 'G' }], 10, widthOf);
    expect(strip.bars.map((b) => b.text)).toEqual(['1', '3', '5', '7', '9', '11']);
    expect(strip.chords.length).toBeLessThan(5);
    for (const [i, c] of strip.chords.entries()) if (i > 0) expect(c.x).toBeGreaterThanOrEqual(strip.chords[i - 1]!.x + widthOf(strip.chords[i - 1]!.text));
    // With a pickup, bar 1 still has its number.
    expect(barStrip({ ...song, barOne: 1 }, -1, 8, [], 10, widthOf).bars[0]!.text).toBe('1');
  });

  it('puts the playhead at a bar whose number is tapped, or at the nearest beat', () => {
    const near = barStrip(song, 0, 8, [], 100, widthOf);
    expect(stripTapped(song, near, 206, 100, widthOf)).toBe(2);
    expect(stripTapped(song, near, 262, 100, widthOf)).toBe(2.5);
    // Zoomed out a beat is 5 points, and the middle of "3" is past the first one.
    const far = barStrip(song, 0, 8, [], 10, widthOf);
    expect(stripTapped(song, far, 46, 10, widthOf)).toBe(4);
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
    expect(bars.map((b) => [b.id, b.x, b.w, b.velocity])).toEqual([['c', 100, 11, 90], ['e', 114, 11, 90], ['later', 150, 11, 40]]);
    expect(bars[0]!.chord).toEqual({ from: 100, to: 125 });
    // A chord played by hand is one chord, its lowest note first.
    expect(loudnessBars([note('e', 64, 1), note('c', 60, 1.03)], 100).map((b) => [b.id, b.x])).toEqual([['c', 100], ['e', 114]]);
  });

  it('has narrower bars where the next ones are close, so none is under another', () => {
    const bars = loudnessBars([note('a', 60, 1), note('b', 64, 1), note('c', 60, 1.125), note('d', 60, 1.25)], 80);
    for (let i = 1; i < bars.length; i++) expect(bars[i]!.x).toBeGreaterThanOrEqual(bars[i - 1]!.x + bars[i - 1]!.w);
    // Zoomed right out they're still there to see.
    expect(loudnessBars([note('a', 60, 1), note('b', 60, 2), note('c', 60, 3)], 8)[0]!.w).toBeGreaterThanOrEqual(3);
  });

  it('draws notes too close to tell apart as one, each in its place', () => {
    // A chord rolled over 0.12 s: three starts, 6 points across.
    const bars = loudnessBars([note('g', 67, 1), note('c', 60, 1.06), note('e', 64, 1.12)], 50);
    expect(bars.map((b) => b.id)).toEqual(['g', 'c', 'e']);
    expect(new Set(bars.map((b) => b.chord.from)).size).toBe(1);
    expect(bars.map((b) => b.w)).toEqual([11, 11, 11]);
    // With room they're on their own.
    expect(new Set(loudnessBars([note('g', 67, 1), note('c', 60, 1.06), note('e', 64, 1.12)], 300).map((b) => b.chord.from)).size).toBe(3);
  });

  it('takes the bar under a touch, or the nearest close by', () => {
    const bars = loudnessBars([note('c', 60, 1), note('e', 64, 1)], 100);
    expect(loudnessBarAt(bars, 105)).toBe('c');
    expect(loudnessBarAt(bars, 120)).toBe('e');
    expect(loudnessBarAt(bars, 95)).toBe('c');
    expect(loudnessBarAt(bars, 80)).toBeNull();
  });

  it('turns the picked notes together, an accent staying one', () => {
    const notes = [note('a', 60, 0, 0.5, 60), note('b', 60, 1, 0.5, 100), note('c', 60, 2)];
    expect([...turnedLoudness(notes, ['a', 'b'], 'a', 80)]).toEqual([['a', 80], ['b', 120]]);
    expect([...turnedLoudness(notes, ['a'], 'a', 80)]).toEqual([['a', 80]]);
  });

  describe('drawn across', () => {
    const notes = [note('a', 60, 0), note('b', 60, 1), note('c', 64, 1), note('d', 60, 2), note('e', 60, 3)];
    const bars = loudnessBars(notes, 100);

    it('gives each note the height of the line, and a chord one height', () => {
      const drawn = drawnLoudness(bars, { x: 5, y: 50 }, { x: 305, y: 0 }, 50, null);
      expect([...drawn.keys()]).toEqual(['a', 'b', 'c', 'd', 'e']);
      expect(drawn.get('a')).toBe(1);
      expect(drawn.get('b')).toBe(drawn.get('c'));
      expect(drawn.get('b')!).toBeGreaterThan(30);
      expect(drawn.get('b')!).toBeLessThan(55);
      expect(drawn.get('e')).toBe(127);
    });

    it('works backward, and leaves out what the finger has not reached', () => {
      const drawn = drawnLoudness(bars, { x: 205, y: 0 }, { x: 60, y: 50 }, 50, null);
      expect([...drawn.keys()].sort()).toEqual(['b', 'c', 'd']);
      expect(drawn.get('d')).toBe(127);
    });

    it('is where the finger is now while it stays over a note', () => {
      expect(drawnLoudness(bars, { x: 3, y: 10 }, { x: 3, y: 25 }, 50, null).get('a')).toBe(64);
    });

    it('changes only the picked notes when some are', () => {
      expect([...drawnLoudness(bars, { x: 0, y: 25 }, { x: 320, y: 25 }, 50, new Set(['c', 'e'])).keys()]).toEqual(['c', 'e']);
    });
  });

  it('is louder higher up, from 1 to 127', () => {
    expect(loudnessAt(0, 50)).toBe(127);
    expect(loudnessAt(25, 50)).toBe(64);
    expect(loudnessAt(60, 50)).toBe(1);
    expect(loudnessAt(-10, 50)).toBe(127);
  });
});

describe('middlePitch', () => {
  it('is where most of the notes are, not the one low note under them', () => {
    expect(middlePitch([note('low', 43, 0), note('a', 55, 0), note('b', 59, 0), note('c', 62, 0)], 4)).toBe(59);
    // Notes further along than the screen don't pull it away from the first.
    expect(middlePitch([note('a', 55, 0), note('b', 80, 9), note('c', 81, 9)], 4)).toBe(55);
    expect(middlePitch([note('a', 55, 2)], 0)).toBe(55);
  });
});
