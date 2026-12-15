import { letteredSections, parseLine } from './chords';
import { lastWord, rhymePart, soundsLike, soundsOf } from './words';

/**
 * The rhyme scheme of lyrics, one letter per line (A, B, C...), worked out from the last word of each
 * line with the same dictionary as the rhyme panel (src/core/words.ts). It is never stored, so
 * editing a line changes it.
 *
 * A section is the lines between blank lines and [headings], and each starts again at A. Lines that
 * share an ending sound share a letter, lettered in the order the sounds first appear. A line that
 * rhymes with nothing else in its section has no letter (null), and so does a line with no words,
 * a blank, a heading, and a last word the dictionary can't place.
 */
export function rhymeScheme(lyrics: string): (string | null)[] {
  const lines = lyrics.split('\n');
  const lettered = letteredSections(lyrics);
  const out: (string | null)[] = lines.map(() => null);
  let section: { at: number; key: string }[] = [];

  const close = () => {
    const counts = new Map<string, number>();
    for (const l of section) counts.set(l.key, (counts.get(l.key) ?? 0) + 1);
    const letters = new Map<string, string>();
    for (const l of section) {
      if ((counts.get(l.key) ?? 0) < 2) continue;
      if (!letters.has(l.key)) letters.set(l.key, LETTERS[letters.size % LETTERS.length]);
      out[l.at] = letters.get(l.key)!;
    }
    section = [];
  };

  lines.forEach((raw, i) => {
    const line = parseLine(raw, lettered);
    if (line.kind !== 'lyric') return close();
    const key = rhymeKey(lastWord(raw));
    if (key !== null) section.push({ at: i, key });
  });
  close();
  return out;
}

const LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';

/**
 * What a word has to share to rhyme: its sounds from the last stressed vowel on, with M, N and the
 * "ng" of "sing" counted as one sound ("then" and "them" are the rhyme people sing). A word the
 * dictionary doesn't have is placed like the known word that ends the same way. Null when neither works.
 */
function rhymeKey(word: string): string | null {
  const sounds = soundsOf(word) ?? soundsOf(soundsLike(word) ?? '');
  if (sounds === null) return null;
  // In the dictionary's encoding a consonant is a capital letter: M is K, N is L and NG is M.
  return rhymePart(sounds).replace(/[KM]/g, 'L');
}
