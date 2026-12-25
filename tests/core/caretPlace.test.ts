import { describe, expect, it } from 'vitest';
import { caretPlace, musicFor, partName, sungLines } from '../../src/core/caretPlace';
import type { Section } from '../../src/core/types';

const lyrics = ['Before any heading', '[Verse 1]', '[G]Leave the light on', '[G] [Em]', 'Home by one', '', '[Verse 2]', '{key: A}', 'Leave the door too', '', '[Chorus]', 'All the roads'].join('\n');
const lines = lyrics.split('\n');
/** The cursor at the end of line `i`. */
const endOf = (i: number) => lines.slice(0, i + 1).join('\n').length;
const at = (i: number) => caretPlace(lyrics, endOf(i));

describe('sungLines', () => {
  it('counts lines of words only: no headings, key changes, blanks or lines of chords', () => {
    expect(sungLines(lyrics)).toEqual([0, 2, 4, 8, 11]);
    expect(sungLines(lyrics, 2, 8)).toEqual([2, 4]);
  });
});

describe('caretPlace', () => {
  it('says which line of its section the caret is on, and the line above it there', () => {
    expect(at(2)).toMatchObject({ index: 2, block: 0, nth: 0, words: true, above: '' });
    expect(at(4)).toMatchObject({ index: 4, block: 0, nth: 1, words: true, above: '[G]Leave the light on' });
  });

  it('takes an empty line for the one that would come next', () => {
    expect(at(5)).toMatchObject({ block: 0, nth: 2, words: false, raw: '', above: 'Home by one' });
  });

  it('starts each section over, so the last line of the one before is not above it', () => {
    expect(at(8)).toMatchObject({ block: 1, nth: 0, above: '' });
  });

  it('has no line number on a heading or a key change', () => {
    expect(at(6)).toMatchObject({ block: 1, nth: null });
    expect(at(7)).toMatchObject({ block: 1, nth: null });
  });

  it('has no section above the first heading, and takes a cursor past the end', () => {
    expect(at(0)).toMatchObject({ block: null, nth: 0 });
    expect(caretPlace(lyrics, 9999)).toMatchObject({ index: 11, block: 2 });
    expect(caretPlace('', 0)).toMatchObject({ index: 0, block: null, nth: 0, words: false, above: '' });
  });
});

describe('partName', () => {
  it('is the name without its number, as written', () => {
    expect(partName('Verse 2')).toBe('Verse');
    expect(partName('Chorus')).toBe('Chorus');
    expect(partName('2')).toBe('2');
  });
});

describe('musicFor', () => {
  const section = (id: string, name: string, start: number): Section => ({ id, name, start, end: start + 8 });

  it('is the section of the timeline that sings the block', () => {
    const song = { lyrics, sections: [section('a', 'Verse 1', 0), section('b', 'Verse 2', 8), section('c', 'Chorus', 16)] };
    expect(musicFor(song, 1)?.id).toBe('b');
    expect(musicFor(song, 2)?.id).toBe('c');
  });

  it("is the first verse's music while the second has none of its own", () => {
    expect(musicFor({ lyrics, sections: [section('a', 'Verse 1', 0), section('c', 'Chorus', 8)] }, 1)?.id).toBe('a');
  });

  it('is nothing for a section the timeline has no music for, or no section', () => {
    expect(musicFor({ lyrics, sections: [section('a', 'Verse 1', 0)] }, 2)).toBeNull();
    expect(musicFor({ lyrics, sections: [section('a', 'Verse 1', 0)] }, null)).toBeNull();
    expect(musicFor({ lyrics, sections: [] }, 0)).toBeNull();
  });
});
