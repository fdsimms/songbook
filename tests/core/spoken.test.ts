import { describe, expect, it } from 'vitest';
import { parseLine } from '../../src/core/chords';
import { spokenChord, spokenLine } from '../../src/core/spoken';

describe('a chord as said', () => {
  it('writes out its marks', () => {
    const said = (chords: string) => chords.split(' ').map(spokenChord);
    expect(said('G Am C#m Bb F#')).toEqual(['G', 'A minor', 'C sharp minor', 'B flat', 'F sharp']);
    expect(said('G7 Cmaj7 F#m7 Bbmaj9 Am6')).toEqual(['G 7', 'C major 7', 'F sharp minor 7', 'B flat major 9', 'A minor 6']);
    expect(said('Dsus4 Cadd9 Bdim E+ Bm7b5 E7#9')).toEqual(['D suspended 4', 'C add 9', 'B diminished', 'E augmented', 'B minor 7 flat 5', 'E 7 sharp 9']);
    expect(said('D/F# Bb/D')).toEqual(['D over F sharp', 'B flat over D']);
    expect(spokenChord('N.C.')).toBe('no chord');
  });

  it('says numbers, too', () => {
    expect(['1', '6m', 'b7', '4/6'].map(spokenChord)).toEqual(['1', '6 minor', 'flat 7', '4 over 6']);
  });
});

describe('a line as said', () => {
  const line = (raw: string) => {
    const l = parseLine(raw, false);
    return l.kind === 'lyric' ? l.segments : [];
  };
  it('puts each chord before the words it is over', () => {
    expect(spokenLine(line('[G]Leave the [Bb]porch light on'))).toBe('G, Leave the, B flat, porch light on');
    expect(spokenLine(line('No chords here'))).toBe('No chords here');
    expect(spokenLine(line('[C]  [D]'))).toBe('C, D');
  });
  it('keeps a word whole when a chord falls inside it', () => {
    expect(spokenLine(line('[G]Down by the wa[D]ter side'))).toBe('G, Down by the, D, water side');
    expect(spokenLine(line('[G]Wa[D]ter'))).toBe('G, D, Water');
  });
  it('says chords the way the sheet shows them', () => {
    expect(spokenLine(line('[A]Light'), () => 'G')).toBe('G, Light');
  });
});
