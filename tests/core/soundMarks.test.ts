import { describe, expect, it } from 'vitest';
import { SOUND_COLORS, soundMarks, soundPieces } from '../../src/core/soundMarks';
import { rhymesFor } from '../../src/core/words';

/** The words marked on a line, as they're written there. */
const marked = (lyrics: string, line: number) => (soundMarks(lyrics).lines.get(line) ?? []).map((m) => m.pieces.map((p) => lyrics.split('\n')[line].slice(p.from, p.to)).join('|'));

describe('soundMarks', () => {
  it('marks the words of a section that share a vowel, the same color for each', () => {
    const lyrics = 'Leave the light on low\nKeep it by the road';
    const { lines, familiesAt } = soundMarks(lyrics);
    expect(marked(lyrics, 0)).toEqual(['Leave', 'low']);
    expect(marked(lyrics, 1)).toEqual(['Keep', 'road']);
    expect(lines.get(0)!.map((m) => m.color)).toEqual(lines.get(1)!.map((m) => m.color));
    expect(familiesAt(1).map((f) => f.words)).toEqual([['leave', 'keep'], ['low', 'road']]);
  });

  it('tells a rhyme from a word that only shares the vowel', () => {
    const { lines } = soundMarks('Home so late\nLocked the gate\nHere comes the rain');
    expect(lines.get(1)!.map((m) => m.rhymes)).toEqual([true]);
    expect(lines.get(2)!.map((m) => m.rhymes)).toEqual([false]);
  });

  it('leaves out words with no stress of their own, except at the end of a line', () => {
    const lyrics = 'Wait for the bus with me\nThe river is the sea';
    expect(marked(lyrics, 0)).toEqual(['me']);
    expect(marked(lyrics, 1)).toEqual(['sea']);
  });

  it('passes over chords, one in the middle of a word too, and leaves headings alone', () => {
    const lyrics = '[Verse]\n[G]All the lo[Em]nely\nDown the [C]road';
    expect(marked(lyrics, 1)).toEqual(['lo|nely']);
    expect(marked(lyrics, 2)).toEqual(['road']);
    expect(soundMarks('[Home]\nroad').lines.size).toBe(0);
  });

  it('starts over in each section, as the rhyme letters do', () => {
    const sounds = soundMarks('[Verse]\nDown the road\n\n[Chorus]\nTake me home');
    expect(sounds.lines.size).toBe(0);
    expect(sounds.familiesAt(1)).toEqual([]);
  });

  it('keeps a sound its color from one section to the next', () => {
    const { lines } = soundMarks('low road\ngreen sea\n\ndeep green\nlow road');
    expect(lines.get(4)![0].color).toBe(lines.get(0)![0].color);
    expect(lines.get(3)![0].color).toBe(lines.get(1)![0].color);
  });

  it('never gives two sounds of a section one color', () => {
    const { familiesAt } = soundMarks('low road, green sea\nbright light, late day\nwarm door, red bed\ncool moon, black hat\nbig ship');
    const colors = familiesAt(0).map((f) => f.color);
    expect(colors).toHaveLength(SOUND_COLORS);
    expect(new Set(colors).size).toBe(SOUND_COLORS);
  });

  it('is not one word said twice', () => {
    expect(soundMarks('Home\nHome').lines.size).toBe(0);
  });

  it('leaves a word said two ways alone, and hears the rest as they are sung', () => {
    expect(marked('I read\nin bed', 0)).toEqual([]);
    expect(marked('Dry your tears\nafter years', 0)).toEqual(['tears']);
    expect(marked('Lead me home\nfollow the sea', 0)).toContain('Lead');
  });

  it('has the sounds of the section above for the empty line after it, and none for a heading', () => {
    const sounds = soundMarks('[Verse]\nlow road\n\n');
    expect(sounds.familiesAt(2)).toEqual(sounds.familiesAt(1));
    expect(sounds.familiesAt(2)).toHaveLength(1);
    expect(sounds.familiesAt(0)).toEqual([]);
    expect(sounds.familiesAt(3)).toEqual([]);
    expect(soundMarks('').familiesAt(0)).toEqual([]);
  });
});

describe('soundPieces', () => {
  const line = 'Down the lo[G]nely road';
  const marks = soundMarks(line).lines.get(0)!;
  const cut = (only: string | null) => soundPieces(line, marks, only).map((p) => (p.mark ? `<${p.text}>` : p.text));

  it('cuts the line at its marks and loses nothing', () => {
    expect(cut(null)).toEqual(['Down the ', '<lo>', '[G]', '<nely>', ' ', '<road>']);
    expect(soundPieces(line, marks, null).map((p) => p.text).join('')).toBe(line);
    expect(soundPieces('', [], null)).toEqual([]);
  });

  it('shows one sound alone', () => {
    expect(cut(marks[0].sound)).toEqual(cut(null));
    expect(cut('none')).toEqual([line]);
  });
});

describe('words said two ways', () => {
  it('rhyme as a song means them', () => {
    expect(rhymesFor('tears')!.perfect).toContain('years');
    expect(rhymesFor('lead')!.perfect).toContain('need');
    expect(rhymesFor('live')!.perfect).toContain('give');
    expect(rhymesFor('wind')!.perfect).not.toContain('find');
    expect(rhymesFor('find')!.perfect).not.toContain('wind');
  });
});
