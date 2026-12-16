import { describe, expect, it } from 'vitest';
import { diffCounts, diffSummary, lineDiff } from '../../src/core/lineDiff';

describe('lineDiff', () => {
  it('marks a rewritten line as taken out, then added, in its place', () => {
    const diff = lineDiff('[Verse]\nThe road is long\nAnd cold\n\n[Chorus]\nHome', '[Verse]\nThe road runs black\nAnd cold\n\n[Chorus]\nHome');
    expect(diff).toEqual([
      { kind: 'same', text: '[Verse]' },
      { kind: 'removed', text: 'The road is long' },
      { kind: 'added', text: 'The road runs black' },
      { kind: 'same', text: 'And cold' },
      { kind: 'same', text: '' },
      { kind: 'same', text: '[Chorus]' },
      { kind: 'same', text: 'Home' },
    ]);
    expect(diffSummary(diff)).toBe('1 line taken out and 1 added.');
  });

  it('finds a moved block as taken out in one place and added in another', () => {
    const counts = diffCounts(lineDiff('a\nb\nc\nd', 'c\nd\na\nb'));
    expect(counts).toEqual({ removed: 2, added: 2 });
  });

  it('ignores spaces at the ends of lines, and never counts a blank line', () => {
    expect(diffCounts(lineDiff('a  \nb', 'a\n\nb'))).toEqual({ removed: 0, added: 0 });
    expect(diffSummary(lineDiff('same', 'same'))).toBe('No lines changed.');
  });

  it('says only what happened', () => {
    expect(diffSummary(lineDiff('', 'a\nb'))).toBe('2 lines added.');
    expect(diffSummary(lineDiff('a\nb\nc', 'b'))).toBe('2 lines taken out.');
    expect(lineDiff('', '')).toEqual([]);
  });

  it('keeps every line of both, in order', () => {
    const from = 'one\ntwo\nthree\nfour';
    const to = 'zero\none\nthree\nfive\nfour';
    const diff = lineDiff(from, to);
    expect(diff.filter((l) => l.kind !== 'added').map((l) => l.text).join('\n')).toBe(from);
    expect(diff.filter((l) => l.kind !== 'removed').map((l) => l.text).join('\n')).toBe(to);
  });
});
