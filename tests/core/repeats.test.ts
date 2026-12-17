import { describe, expect, it } from 'vitest';
import { repeatableSections, repeatHint, repeatsIn, sheetLines } from '../../src/core/repeats';

const song = ['[Verse 1]', 'one', '', '[Chorus]', '[C]all the roads', '', '[Am]lead me back', '', '', '[Verse 2]', 'two', '', '[Chorus]', '', '[Bridge]'].join('\n');

describe('repeatsIn', () => {
  it('repeats the last written section of the same name, without its blank lines at the end', () => {
    const r = repeatsIn(song);
    expect([...r.keys()]).toEqual([12]);
    expect(r.get(12)).toEqual({ name: 'Chorus', above: true, lines: [4, 5, 6] });
  });

  it('matches names as lyrics follow playback does, but not a numbered one', () => {
    expect(repeatsIn('[chorus:]\nla\n[CHORUS]').get(2)?.lines).toEqual([1]);
    expect(repeatsIn('[Chorus 2]\nla\n[Chorus]').size).toBe(0);
  });

  it('reads a count of how often to play it as the same section', () => {
    for (const bare of ['[Chorus x2]', '[Chorus ×2]', '[Chorus (x2)]', '[Chorus 2x]', '[chorus X3]']) expect(repeatsIn(`[Chorus]\nla\n${bare}`).get(2)?.lines, bare).toEqual([1]);
    expect(repeatsIn('[Chorus x2]\nla\n[Chorus]').get(2)?.lines).toEqual([1]);
    expect(repeatsIn('[Remix2]\nla\n[Remi]').size).toBe(0);
  });

  it('repeats the last of several written out above it', () => {
    expect(repeatsIn('[Chorus]\nfirst\n[Chorus]\nsecond\n[Chorus]').get(4)?.lines).toEqual([3]);
  });

  it('repeats one written below when there is none above', () => {
    expect(repeatsIn('[Chorus]\n[Verse]\nv\n[Chorus]\nc').get(0)).toEqual({ name: 'Chorus', above: false, lines: [4] });
  });

  it('leaves a bare heading with nothing to repeat, and a section with lines, alone', () => {
    expect(repeatsIn('[Intro]\n\n[Verse]\nv').size).toBe(0);
  });

  it('reads lettered sections the way the chord sheet does', () => {
    expect(repeatsIn('[A]\nla\n[B]\nlo\n[A]').get(4)?.lines).toEqual([1]);
  });
});

describe('sheetLines', () => {
  it('writes a repeat out right after its bare heading, before the blank lines that follow it', () => {
    const lines = sheetLines('[Chorus]\nla\n\n[Chorus]\n\n[Verse]');
    expect(lines.map((l) => [l.raw, l.index, l.under])).toEqual([
      ['[Chorus]', 0, null],
      ['la', 1, null],
      ['', 2, null],
      ['[Chorus]', 3, null],
      ['la', 1, 3],
      ['', 4, null],
      ['[Verse]', 5, null],
    ]);
  });

  it('is the lyrics line by line when nothing repeats', () => {
    expect(sheetLines('a\nb').map((l) => l.raw)).toEqual(['a', 'b']);
  });
});

describe('repeatableSections', () => {
  it('offers each written-out section once, as first written', () => {
    expect(repeatableSections(song)).toEqual(['Verse 1', 'Chorus', 'Verse 2']);
    expect(repeatableSections('[Chorus]\nla\n[chorus]\nlo')).toEqual(['Chorus']);
  });
});

describe('repeatHint', () => {
  it('says what it repeats and where', () => {
    expect(repeatHint({ name: 'Chorus:', above: true, lines: [] })).toBe('Repeats the Chorus above');
    expect(repeatHint({ name: 'Chorus', above: false, lines: [] })).toBe('Repeats the Chorus below');
  });
});
