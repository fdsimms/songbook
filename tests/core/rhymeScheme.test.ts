import { describe, expect, it } from 'vitest';
import { rhymeScheme } from '../../src/core/rhymeScheme';

describe('rhymeScheme', () => {
  it('letters lines that rhyme and leaves out the rest', () => {
    const lyrics = ['I know you love', "Me when I'm around", 'There was a sight', 'There was a sound', 'I reach for your hand', 'I take it in mine', 'I pull you to me', "Everything's fine"].join('\n');
    expect(rhymeScheme(lyrics)).toEqual([null, 'A', null, 'A', null, 'B', null, 'B']);
  });

  it('starts again at A in each section, split by blank lines and headings', () => {
    const lyrics = ['[Verse]', 'A light in the night', 'A heart in the dark', 'Same as the day', 'Just like the night', '', 'Cold in the rain', 'Warm as the flame', 'Gone like the pain'].join('\n');
    expect(rhymeScheme(lyrics)).toEqual([null, 'A', null, null, 'A', null, 'A', 'A', 'A']);
  });

  it('counts M and N as one sound, so then and them rhyme', () => {
    expect(rhymeScheme(['I think I have to stay and then', 'Can I find something to say to them', 'Oh no'].join('\n'))).toEqual(['A', 'A', null]);
    expect(rhymeScheme(['I can never run away again', 'I think I have to stay and then'].join('\n'))).toEqual(['A', 'A']);
  });

  it('does not rhyme words that only share a vowel', () => {
    expect(rhymeScheme(['The sight of mine', 'In the time'].join('\n'))).toEqual(['A', 'A']);
    expect(rhymeScheme(['Under the sight', 'Over the mine'].join('\n'))).toEqual([null, null]);
  });

  it('ignores chords, and lines with no words', () => {
    expect(rhymeScheme(['[G]Leave the porch light [Em]on for me', '[C]All the roads I [G]know by the star', '...', '[Am]Lead me back to [D]where you are'].join('\n'))).toEqual([null, 'A', null, 'A']);
  });

  it('rhymes a word the dictionary lacks for a word it lacks', () => {
    expect(rhymeScheme(['Everybody wants a boomer', 'Everyone I meet is a zoomer'].join('\n'))).toEqual(['A', 'A']);
  });

  it('is empty for no lyrics', () => {
    expect(rhymeScheme('')).toEqual([null]);
  });
});
