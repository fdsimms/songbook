import { describe, expect, it } from 'vitest';
import { cut, joined, linesToCut } from '../../src/core/cutUp';

const lyrics = '[Verse]\n[G]Leave the light on\nHome by one\n\n[Chorus]\nAll the roads\n';

describe('linesToCut', () => {
  it("is the caret's line and the one above it", () => {
    expect(linesToCut(lyrics, lyrics.indexOf('by one'))).toEqual({ base: 'Home by one', other: '[G]Leave the light on' });
  });

  it('is the two above an empty line, whichever sections they are in', () => {
    expect(linesToCut(lyrics, lyrics.length)).toEqual({ base: 'All the roads', other: 'Home by one' });
  });

  it('is the first line and the next at the very top', () => {
    expect(linesToCut(lyrics, 0)).toEqual({ base: '[G]Leave the light on', other: 'Home by one' });
    expect(linesToCut('One line', 0)).toEqual({ base: 'One line', other: '' });
    expect(linesToCut('[Verse]\n', 8)).toEqual({ base: '', other: '' });
  });
});

describe('cut', () => {
  it('takes off chords, punctuation and the capital the line started with', () => {
    expect(cut('[G]Leave the li[D]ght on, "love"', 0, 0).map((p) => p.text)).toEqual(['leave', 'the', 'light', 'on', 'love']);
    expect(cut("I'll wait, runnin' home", 1, 5)).toEqual([
      { id: 5, line: 1, text: "I'll" },
      { id: 6, line: 1, text: 'wait' },
      { id: 7, line: 1, text: "runnin'" },
      { id: 8, line: 1, text: 'home' },
    ]);
    expect(cut('', 0, 0)).toEqual([]);
  });
});

describe('joined', () => {
  it('starts with a capital when the line it is a version of does', () => {
    const pieces = cut('Home by one', 0, 0).reverse();
    expect(joined(pieces, '[G]Leave the light on')).toBe('One by home');
    expect(joined(pieces, 'leave the light on')).toBe('one by home');
    expect(joined([], 'Leave')).toBe('');
  });
});
