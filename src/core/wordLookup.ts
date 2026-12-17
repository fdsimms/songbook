import { lyricWords, soundsOf, wordStresses } from './words';

/**
 * Looking up one word of the lyrics: the word a selection covers while writing, and how it's said (its
 * syllables and which one is stressed), shown above its rhymes. Lookup only: nothing here writes a lyric.
 */

/** The one word a selection covers in `text`, or null when it covers none, several, or nothing is selected. */
export function selectedWord(text: string, start: number, end: number): string | null {
  if (end <= start) return null;
  const words = lyricWords(text.slice(start, end));
  return words.length === 1 ? words[0] : null;
}

const ORDINALS = ['first', 'second', 'third', 'fourth', 'fifth', 'sixth', 'seventh', 'eighth'];

/**
 * How a word is said, in a sentence: "2 syllables, stressed on the first." A word the dictionary lacks
 * has its syllables guessed and no stress. Null for no word.
 */
export function howSaid(word: string): string | null {
  const stresses = wordStresses(word);
  const n = stresses.length;
  if (n === 0) return null;
  const count = n === 1 ? '1 syllable' : `${n} syllables`;
  if (soundsOf(word) === null) return `About ${count}. Tinpan doesn't know where its stress falls.`;
  if (n === 1) return `${count}.`;
  const strong = stresses.indexOf('strong');
  if (strong < 0) return `${count}, none stressed.`;
  return `${count}, stressed on the ${ORDINALS[strong] ?? `syllable ${strong + 1}`}.`;
}
