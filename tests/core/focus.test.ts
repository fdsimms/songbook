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
    expect(focusSpans('', 0)).toEqual([{ text: '', current: true, section: null }]);
    expect(focusSpans('a', 99).map((s) => s.current)).toEqual([true]);
  });
});

describe('focusSpans sections', () => {
  it('names a heading line, and only a heading line', () => {
    const lyrics = '[Verse]\n[G]Hello [C]there\n[Pre-chorus]\n[G]\n[bad';
    expect(focusSpans(lyrics, 0).map((s) => s.section)).toEqual(['Verse', null, 'Pre-chorus', null, null]);
  });

  it('reads a lone letter as a heading only when the lyrics letter their sections', () => {
    expect(focusSpans('[A]\nla\n[B]\nla', 0).map((s) => s.section)).toEqual(['A', null, 'B', null]);
    expect(focusSpans('[G]\nla', 0).map((s) => s.section)).toEqual([null, null]);
  });

  it('marks no line as current without a caret', () => {
    expect(focusSpans('[Verse]\nla', null).map((s) => s.current)).toEqual([false, false]);
  });
});

describe('writtenLines', () => {
  it('skips blank lines', () => {
    expect(writtenLines('a\n\n  \nb\n')).toBe(2);
    expect(writtenLines('')).toBe(0);
  });
});
