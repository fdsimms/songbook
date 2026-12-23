import { describe, expect, it } from 'vitest';
import { HINTS, parseHintsSeen, songHint, withHintSeen } from '../../src/core/hints';
import { DEFAULT_SETTINGS, parseSettings } from '../../src/core/library';

describe('songHint', () => {
  const plain = { sample: false, tracks: 2 };
  const sample = { sample: true, tracks: 4 };

  it('explains M, S and R once, above the tracks', () => {
    expect(songHint('tracks', plain, [])).toBe('trackButtons');
    expect(songHint('tracks', plain, ['trackButtons'])).toBeNull();
    expect(songHint('tracks', { sample: false, tracks: 0 }, [])).toBeNull();
    expect(songHint('tracks', { ...plain, mixer: true }, [])).toBeNull();
    expect(songHint('lyrics', plain, [])).toBeNull();
    expect(songHint('takes', plain, [])).toBeNull();
  });

  it('gives the sample song a note on each tab, and only one at a time', () => {
    expect(songHint('lyrics', sample, [])).toBe('sampleLyrics');
    expect(songHint('takes', sample, [])).toBe('sampleTakes');
    expect(songHint('tracks', sample, [])).toBe('sampleTracks');
    expect(songHint('tracks', sample, ['sampleTracks'])).toBe('trackButtons');
    expect(songHint('lyrics', sample, ['sampleLyrics'])).toBeNull();
  });
});

it('follows the copy rules', () => {
  for (const h of Object.values(HINTS)) for (const t of [h.title ?? '', ...h.lines.map((l) => l.text)]) expect(t).not.toMatch(/—|–| · /);
});

it('remembers which were put away, and drops what it does not know', () => {
  expect(DEFAULT_SETTINGS.hintsSeen).toEqual([]);
  expect(withHintSeen(['sampleTakes'], 'trackButtons')).toEqual(['sampleTakes', 'trackButtons']);
  expect(withHintSeen(['sampleTakes'], 'sampleTakes')).toEqual(['sampleTakes']);
  expect(parseHintsSeen(['trackButtons', 'gone', 3])).toEqual(['trackButtons']);
  expect(parseHintsSeen('trackButtons')).toEqual([]);
  expect(parseSettings(JSON.stringify({ hintsSeen: ['sampleLyrics'] })).hintsSeen).toEqual(['sampleLyrics']);
});
