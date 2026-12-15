import { describe, expect, it } from 'vitest';
import { focusSpans, writtenLines } from '../../src/core/focus';

describe('focusSpans', () => {
  const lyrics = 'one\ntwo\n\nfour';

  it('keeps every character, so the copy wraps like the input', () => {
    expect(focusSpans(lyrics, 0).map((s) => s.text).join('')).toBe(lyrics);
  });

  it('marks the line the caret is in', () => {
    expect(focusSpans(lyrics, 5).map((s) => s.current)).toEqual([false, true, false, false]);
  });

  it('counts a caret at the end of a line as that line, and one at the start as the next', () => {
    expect(focusSpans(lyrics, 3).map((s) => s.current)).toEqual([true, false, false, false]);
    expect(focusSpans(lyrics, 4).map((s) => s.current)).toEqual([false, true, false, false]);
  });

  it('marks a blank line and the last line', () => {
    expect(focusSpans(lyrics, 8).map((s) => s.current)).toEqual([false, false, true, false]);
    expect(focusSpans(lyrics, lyrics.length).map((s) => s.current)).toEqual([false, false, false, true]);
  });

  it('copes with no lyrics and a caret past the end', () => {
    expect(focusSpans('', 0)).toEqual([{ text: '', current: true }]);
    expect(focusSpans('a', 99).map((s) => s.current)).toEqual([true]);
  });
});

describe('writtenLines', () => {
  it('skips blank lines', () => {
    expect(writtenLines('a\n\n  \nb\n')).toBe(2);
    expect(writtenLines('')).toBe(0);
  });
});
