import { describe, expect, it } from 'vitest';
import { rhymeScheme } from '../../src/core/rhymeScheme';

describe('rhymeScheme', () => {
  it('letters lines that rhyme and leaves out the rest', () => {
    const lyrics = ['I know you love', "Me when I'm around", 'There was a sight', 'There was a sound', 'I reach for your hand', 'I take it in mine', 'I pull you to me', "Everything's fine"].join('\n');
    expect(rhymeScheme(lyrics, [])).toEqual([null, 'A', null, 'A', null, 'B', null, 'B']);
  });

  it('starts again at A in each section, split by blank lines and headings', () => {
    const lyrics = ['[Verse]', 'A light in the night', 'A heart in the dark', 'Same as the day', 'Just like the night', '', 'Cold in the rain', 'Warm as the flame', 'Gone like the pain'].join('\n');
    expect(rhymeScheme(lyrics, [])).toEqual([null, 'A', null, null, 'A', null, 'A', 'A', 'A']);
  });

  it('counts M and N as one sound, so then and them rhyme', () => {
    expect(rhymeScheme(['I think I have to stay and then', 'Can I find something to say to them', 'Oh no'].join('\n'), [])).toEqual(['A', 'A', null]);
    expect(rhymeScheme(['I can never run away again', 'I think I have to stay and then'].join('\n'), [])).toEqual(['A', 'A']);
  });

  it('does not rhyme words that only share a vowel', () => {
    expect(rhymeScheme(['The sight of mine', 'In the time'].join('\n'), [])).toEqual(['A', 'A']);
    expect(rhymeScheme(['Under the sight', 'Over the mine'].join('\n'), [])).toEqual([null, null]);
  });

  it('ignores chords, and lines with no words', () => {
    expect(rhymeScheme(['[G]Leave the porch light [Em]on for me', '[C]All the roads I [G]know by the star', '...', '[Am]Lead me back to [D]where you are'].join('\n'), [])).toEqual([null, 'A', null, 'A']);
  });

  it('rhymes a word the dictionary lacks for a word it lacks', () => {
    expect(rhymeScheme(['Everybody wants a boomer', 'Everyone I meet is a zoomer'].join('\n'), [])).toEqual(['A', 'A']);
  });

  it('passes over an ad-lib in brackets at the end of a line', () => {
    expect(rhymeScheme(['I see the light (yeah)', 'Burning through the night', 'We keep on going (oh, oh)'].join('\n'), [])).toEqual(['A', 'A', null]);
  });

  it("rhymes a word with its g dropped as the word with it", () => {
    expect(rhymeScheme(["I keep runnin'", "The sun is comin'"].join('\n'), [])).toEqual(['A', 'A']);
    expect(rhymeScheme(["We were lovin'", 'Out there shoving'].join('\n'), [])).toEqual(['A', 'A']);
  });

  it('is empty for no lyrics', () => {
    expect(rhymeScheme('', [])).toEqual([null]);
  });
});

describe('rhymeScheme corrected by hand', () => {
  const lyrics = ['I walk the line', 'Beneath the moon', 'It will be fine', 'Not very soon', 'Under the sun'].join('\n');
  const line = (text: string, w: string | null) => ({ id: text, line: text, with: w });

  it('sets a line to rhyme with another the dictionary does not link', () => {
    expect(rhymeScheme(lyrics, [])).toEqual(['A', 'B', 'A', 'B', null]);
    expect(rhymeScheme(lyrics, [line('Under the sun', 'Beneath the moon')])).toEqual(['A', 'B', 'A', 'B', 'B']);
  });

  it('takes a line out of its rhyme with no rhyme', () => {
    expect(rhymeScheme(lyrics, [line('It will be fine', null)])).toEqual([null, 'A', null, 'A', null]);
  });

  it('pairs two lines the dictionary cannot place', () => {
    const odd = ['Zorp the glarb', 'Wibble the plonk', 'Flim the snarg'].join('\n');
    expect(rhymeScheme(odd, [line('Wibble the plonk', 'Zorp the glarb')])).toEqual(['A', 'A', null]);
  });

  it('ignores a correction whose line was reworded or whose target is in another section', () => {
    expect(rhymeScheme(lyrics, [line('Under the stars', 'Beneath the moon')])).toEqual(['A', 'B', 'A', 'B', null]);
    const split = ['One two', 'Three four', '', 'Five six'].join('\n');
    expect(rhymeScheme(split, [line('Five six', 'One two')])).toEqual([null, null, null, null]);
  });

  it('finds a line by its words, chords left out', () => {
    expect(rhymeScheme(['[G]I walk the line', 'Beneath the moon', 'Under the [C]sun'].join('\n'), [line('Under the sun', 'Beneath the moon')])).toEqual([null, 'A', 'A']);
  });
});
