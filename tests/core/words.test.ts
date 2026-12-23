import { describe, expect, it } from 'vitest';
import { decode, guessSyllables, lastWord, lineStresses, lineSyllables, lyricWords, normalizeWord, rhymePart, rhymesFor, soundsLike, soundsOf, spelledOut, syllables, wordStresses } from '../../src/core/words';

describe('pronunciations', () => {
  it('reads a word back from the compact form', () => {
    expect(decode(soundsOf('light')!)).toBe('L AY1 T');
    expect(decode(soundsOf('ocean')!)).toBe('OW1 SH AH0 N');
  });

  it('finds a word whatever its case, punctuation or apostrophe', () => {
    expect(normalizeWord('Don’t,')).toBe("don't");
    expect(normalizeWord("Runnin',")).toBe('running');
    expect(normalizeWord("in'")).toBe('in');
    expect(soundsOf('Don’t,')).not.toBeNull();
    expect(soundsOf('zorblet')).toBeNull();
  });

  it('takes the rhyming part from the last stressed vowel', () => {
    expect(decode(rhymePart(soundsOf('tonight')!).replace(/([a-o])/g, '$10'))).toBe('AY0 T');
    expect(rhymePart(soundsOf('light')!)).toBe(rhymePart(soundsOf('tonight')!));
  });
});

describe('words with accents', () => {
  it('counts them as they are said', () => {
    expect(['Beyoncé', 'naïve', 'café,', 'Zoë', 'cœur'].map((w) => syllables(w))).toEqual([3, 2, 2, 2, 1]);
    expect(lineSyllables('Beyoncé in a [G]café')).toBe(7);
    expect(lineStresses('Beyoncé in a [G]café')).toHaveLength(7);
  });

  it('reads them as the dictionary spells them', () => {
    expect(normalizeWord('Naïve')).toBe('naive');
    expect(normalizeWord('Smørrebrød')).toBe('smorrebrod');
    expect(lyricWords('au [C]café')).toEqual(['au', 'cafe']);
  });
});

describe('syllables', () => {
  it('counts from the dictionary', () => {
    expect(syllables('fire')).toBe(2);
    expect(syllables('beautiful')).toBe(3);
    expect(syllables('love')).toBe(1);
  });

  it('guesses words the dictionary lacks from their spelling', () => {
    expect(guessSyllables('tinpan')).toBe(2);
    expect(guessSyllables('slayer')).toBe(2);
    expect(guessSyllables('slayed')).toBe(1);
    expect(guessSyllables('strummed')).toBe(1);
    expect(guessSyllables('cascade')).toBe(2);
    expect(guessSyllables('a')).toBe(1);
    expect(guessSyllables('')).toBe(0);
    expect(syllables('zorblet')).toBe(2);
  });

  it('counts a lyric line with its chords and punctuation left out', () => {
    expect(lyricWords('[G]Porch light [C]burning, all-night')).toEqual(['porch', 'light', 'burning', 'all', 'night']);
    expect(lineSyllables('[G]Porch light [C]burning, all night')).toBe(6);
    expect(lineSyllables('[G] [C]')).toBe(0);
  });

  it('finds the last word of a line', () => {
    expect(lastWord('Leave the porch light on,  [D]')).toBe('on');
    expect(lastWord('')).toBe('');
    expect(lastWord("I'm on fire (yeah)")).toBe('fire');
    expect(lastWord('[G]Hold on (oh, oh) [D]')).toBe('on');
    expect(lastWord('(yeah)')).toBe('yeah');
  });
});

describe('rhymes', () => {
  it('lists perfect rhymes, most common first, without the word itself', () => {
    const r = rhymesFor('light')!;
    expect(r.perfect.slice(0, 3)).toEqual(['right', 'night', 'might']);
    expect(r.perfect).toContain('tonight');
    expect(r.perfect).not.toContain('light');
  });

  it('lists near rhymes with the same vowels and other consonants', () => {
    const r = rhymesFor('time')!;
    expect(r.near).toContain('find');
    expect(r.near).not.toContain('crime');
    expect(r.perfect).toContain('crime');
  });

  it('puts the most alike near rhymes first, and leaves out a perfect rhyme with an ending added', () => {
    const near = rhymesFor('heart', 200)!.near;
    expect(near.slice(0, 30)).toContain('hard');
    expect(near.slice(0, 30)).not.toContain('not');
    expect(near).not.toContain('hearts');
    expect(near).not.toContain('starts');
  });

  it("doesn't offer abbreviations that are said letter by letter", () => {
    const offered = rhymesFor('star', 500)!;
    for (const word of ['pr', 'hr', 'npr', 'ussr']) {
      expect(offered.perfect).not.toContain(word);
      expect(offered.near).not.toContain(word);
    }
    expect(offered.perfect).toContain('guitar');
    // Still looked up when it's the word asked about.
    expect(rhymesFor('tv')!.perfect).toContain('me');
    expect(spelledOut('tv', soundsOf('tv')!)).toBe(true);
    expect(spelledOut('idea', soundsOf('idea')!)).toBe(false);
    expect(spelledOut('a', soundsOf('a')!)).toBe(false);
  });

  it('keeps to the limit', () => {
    const r = rhymesFor('day', 5)!;
    expect(r.perfect).toHaveLength(5);
  });

  it('finds nothing for an empty word', () => {
    expect(rhymesFor('')).toBeNull();
  });

  describe('a word the dictionary does not have', () => {
    it('stands in the most common known word that ends with the most of the same letters', () => {
      expect(soundsLike('zoomer')).toBe('boomer');
      expect(soundsOf("runnin'")).toBe(soundsOf('running'));
      expect(soundsOf('lovin’')).toBe(soundsOf('loving'));
      expect(soundsLike("runnin'")).toBeNull();
      expect(rhymesFor("lovin'")?.perfect).toEqual(rhymesFor('loving')?.perfect);
      expect(soundsLike('doomscroll')).toBe('scroll');
    });

    it('leaves a known word, or one with no vowel to go on, alone', () => {
      expect(soundsLike('light')).toBeNull();
      expect(soundsLike('skrrt')).toBeNull();
      expect(rhymesFor('light')!.soundsLike).toBeUndefined();
    });

    it('rhymes it from the stand-in, and says which word that was', () => {
      const r = rhymesFor('zoomer')!;
      expect(r.word).toBe('zoomer');
      expect(r.soundsLike).toBe('boomer');
      expect(r.perfect).toContain('rumor');
      expect(r.perfect).toContain('boomer');
    });

    it('finds nothing only when nothing ends the same way', () => {
      expect(rhymesFor('skrrt')).toBeNull();
    });
  });
});

describe('stresses', () => {
  it('reads each syllable from the dictionary, little words light', () => {
    expect(wordStresses('tonight')).toEqual(['weak', 'strong']);
    expect(wordStresses('understand')).toEqual(['strong', 'weak', 'strong']);
    expect(wordStresses('the')).toEqual(['weak']);
    expect(wordStresses('light')).toEqual(['strong']);
    expect(wordStresses('zorblaxian')).toEqual(['unknown', 'unknown', 'unknown']);
  });

  it('reads a whole line, chords ignored', () => {
    const line = '[G]Leave the porch light [Em]on for me';
    expect(lineStresses(line)).toEqual(['strong', 'weak', 'strong', 'strong', 'weak', 'weak', 'weak']);
    expect(lineStresses(line)).toHaveLength(lineSyllables(line));
  });
});
