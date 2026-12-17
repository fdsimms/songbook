import { describe, expect, it } from 'vitest';
import { blockSections, linkSections, lyricBlocks, lyricsAt, sectionAt } from '../../src/core/follow';
import type { Section } from '../../src/core/types';

function section(id: string, name: string, start: number, end: number): Section {
  return { id, name, start, end };
}

const LYRICS = ['[Verse]', '[G]Leave the porch light on', 'for me', '', '[Chorus]', 'Home again', '', '[Verse]', 'Second verse'].join('\n');

describe('lyricBlocks', () => {
  it('finds each heading and the lines up to the next', () => {
    expect(lyricBlocks(LYRICS)).toEqual([
      { name: 'Verse', heading: 0, end: 4 },
      { name: 'Chorus', heading: 4, end: 7 },
      { name: 'Verse', heading: 7, end: 9 },
    ]);
  });

  it("doesn't take a chord on its own line for a heading", () => {
    expect(lyricBlocks('[G]\nla la\n[Bridge]\nhey')).toEqual([{ name: 'Bridge', heading: 2, end: 4 }]);
  });

  it('is empty without headings', () => {
    expect(lyricBlocks('just words\nmore words')).toEqual([]);
  });
});

describe('linkSections', () => {
  it('pairs the second Verse on the timeline with the second [Verse]', () => {
    const blocks = lyricBlocks(LYRICS);
    const links = linkSections([section('v1', 'Verse', 0, 10), section('c', 'Chorus', 10, 20), section('v2', 'Verse', 20, 30)], blocks);
    expect(Object.fromEntries(links)).toEqual({ v1: 0, c: 1, v2: 2 });
  });

  it('goes by place on the timeline, not the order sections were added', () => {
    const blocks = lyricBlocks(LYRICS);
    const links = linkSections([section('v2', 'Verse', 20, 30), section('v1', 'Verse', 0, 10)], blocks);
    expect(links.get('v1')).toBe(0);
    expect(links.get('v2')).toBe(2);
  });

  it('shows a chorus written once for every time it plays', () => {
    const blocks = lyricBlocks(LYRICS);
    const links = linkSections([section('c1', 'Chorus', 10, 20), section('c2', 'Chorus', 30, 40), section('c3', 'chorus', 50, 60)], blocks);
    expect([links.get('c1'), links.get('c2'), links.get('c3')]).toEqual([1, 1, 1]);
  });

  it('ignores case, spacing and a trailing colon', () => {
    const blocks = lyricBlocks('[Pre-Chorus:]\nup we go');
    expect(linkSections([section('p', 'pre-chorus', 0, 5)], blocks).get('p')).toBe(0);
  });

  it('reads a heading with a count of how often it plays as that section', () => {
    const blocks = lyricBlocks('[Verse]\na\n[Chorus x2]\nb');
    expect(linkSections([section('c', 'Chorus', 10, 20)], blocks).get('c')).toBe(1);
  });

  it('matches numbered verses either way round', () => {
    const numbered = lyricBlocks('[Verse 1]\na\n[Verse 2]\nb');
    const plain = linkSections([section('a', 'Verse', 0, 5), section('b', 'Verse', 10, 15)], numbered);
    expect([plain.get('a'), plain.get('b')]).toEqual([0, 1]);
    const byNumber = linkSections([section('b', 'Verse 2', 10, 15)], numbered);
    expect(byNumber.get('b')).toBe(1);
    const fromPlain = linkSections([section('x', 'Verse 2', 0, 5)], lyricBlocks('[Verse]\na\n[Verse]\nb'));
    expect(fromPlain.get('x')).toBe(1);
  });

  it('leaves out a section the lyrics have no heading for', () => {
    expect(linkSections([section('i', 'Intro', 0, 5)], lyricBlocks(LYRICS)).has('i')).toBe(false);
  });

  it('links a section numbered 0 to the first of its kind rather than failing', () => {
    expect(linkSections([section('v', 'Verse 0', 0, 5)], lyricBlocks('[Verse]\na\n[Verse]\nb')).get('v')).toBe(0);
  });
});

describe('sectionAt and lyricsAt', () => {
  const sections = [section('v1', 'Verse', 0, 10), section('c', 'Chorus', 10, 20)];

  it('finds the section playing, ends excluded', () => {
    expect(sectionAt(sections, 9.99)?.id).toBe('v1');
    expect(sectionAt(sections, 10)?.id).toBe('c');
    expect(sectionAt(sections, 20)).toBeNull();
    expect(sectionAt(sections, -1)).toBeNull();
  });

  it('takes the later one where two overlap', () => {
    expect(sectionAt([section('a', 'A', 0, 20), section('b', 'B', 5, 10)], 6)?.id).toBe('b');
  });

  it('gives the lyrics for the time', () => {
    expect(lyricsAt({ sections, lyrics: LYRICS }, 12)?.name).toBe('Chorus');
    expect(lyricsAt({ sections, lyrics: LYRICS }, 25)).toBeNull();
    expect(lyricsAt({ sections, lyrics: 'no headings' }, 5)).toBeNull();
  });
});

describe('blockSections', () => {
  it('plays a heading from the first section that shows it', () => {
    const blocks = lyricBlocks(LYRICS);
    const song = { lyrics: LYRICS, sections: [section('c2', 'Chorus', 30, 40), section('c1', 'Chorus', 10, 20), section('v1', 'Verse', 0, 10)] };
    expect(blockSections(song, blocks).map((s) => s?.id ?? null)).toEqual(['v1', 'c1', null]);
  });
});
