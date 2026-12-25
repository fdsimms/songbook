import { letteredSections, parseLine } from './chords';
import { rhymeLineKey } from './rhymeOverrides';
import type { RhymeOverride } from './types';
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
 *
 * `overrides` are letters corrected by hand (src/core/rhymeOverrides.ts): a line set to rhyme with
 * another line of its section shares that line's letter, and one set to no rhyme has none, whatever
 * the dictionary says. A correction whose line or target isn't in the section is ignored. It is
 * required so that every caller decides whether the person's corrections apply.
 */
export function rhymeScheme(lyrics: string, overrides: readonly RhymeOverride[]): (string | null)[] {
  const lines = lyrics.split('\n');
  const lettered = letteredSections(lyrics);
  const out: (string | null)[] = lines.map(() => null);
  const byLine = new Map(overrides.map((o) => [o.line, o]));
  let section: { at: number; key: string | null; text: string }[] = [];

  const close = () => {
    // What each line shares to rhyme: what it was set to, else its sounds. A line the dictionary can't
    // place still rhymes with a line that was set to rhyme with it, through its words.
    const own = (l: { key: string | null; text: string }) => l.key ?? `text:${l.text}`;
    const pointedAt = new Set(section.flatMap((l) => (byLine.get(l.text)?.with ? [byLine.get(l.text)!.with] : [])));
    const keyed = section.map((l) => {
      const o = byLine.get(l.text);
      if (o?.with === null) return { at: l.at, key: null };
      const target = o ? section.find((x) => x.text === o.with && x !== l) : undefined;
      if (target) return { at: l.at, key: own(target) };
      return { at: l.at, key: l.key ?? (pointedAt.has(l.text) ? own(l) : null) };
    });
    const placed = keyed.flatMap((l) => (l.key !== null ? [{ at: l.at, key: l.key }] : []));
    const counts = new Map<string, number>();
    for (const l of placed) counts.set(l.key, (counts.get(l.key) ?? 0) + 1);
    const letters = new Map<string, string>();
    for (const l of placed) {
      if ((counts.get(l.key) ?? 0) < 2) continue;
      if (!letters.has(l.key)) letters.set(l.key, LETTERS[letters.size % LETTERS.length]);
      out[l.at] = letters.get(l.key)!;
    }
    section = [];
  };

  lines.forEach((raw, i) => {
    const line = parseLine(raw, lettered);
    if (line.kind !== 'lyric') return close();
    if (!lastWord(raw)) return;
    section.push({ at: i, key: rhymeKey(lastWord(raw)), text: rhymeLineKey(raw) });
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
export function rhymeKey(word: string): string | null {
  const sounds = soundsOf(word) ?? soundsOf(soundsLike(word) ?? '');
  if (sounds === null) return null;
  // In the dictionary's encoding a consonant is a capital letter: M is K, N is L and NG is M.
  return rhymePart(sounds).replace(/[KM]/g, 'L');
}
