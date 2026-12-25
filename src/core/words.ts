import { stripChords } from './chords';
import { WORDS } from './wordsData';

/**
 * Syllable counts and rhymes, from the CMU Pronouncing Dictionary (src/core/wordsData.ts, built by
 * scripts/build-words.mjs). Everything here works offline; nothing is looked up anywhere else.
 *
 * Each word's pronunciation is stored one character per phoneme: a vowel is a lowercase letter
 * (`VOWELS[i]` is letter `a` + i) followed by its stress (1 primary, 2 secondary, 0 none), and a
 * consonant is an uppercase letter (`CONSONANTS[i]` is `A` + i). So "light" (L AY1 T) is "Jf1R".
 */

export const VOWELS = ['AA', 'AE', 'AH', 'AO', 'AW', 'AY', 'EH', 'ER', 'EY', 'IH', 'IY', 'OW', 'OY', 'UH', 'UW'];
export const CONSONANTS = ['B', 'CH', 'D', 'DH', 'F', 'G', 'HH', 'JH', 'K', 'L', 'M', 'N', 'NG', 'P', 'R', 'S', 'SH', 'T', 'TH', 'V', 'W', 'Y', 'Z', 'ZH'];

/**
 * Words written one way and said two, where the dictionary's one pronunciation isn't the one a song nearly always
 * means: it has "wind" as what's done to a clock, "tears" as rips, "lead" as the metal, "wound" as what was done to the
 * clock and "live" as in a live show. So "tears" rhymes with "years" here, and "wind" with "pinned".
 */
const AS_SUNG: Record<string, string> = { wind: 'Uj1LC', tear: 'Rj1O', tears: 'Rj1OW', lead: 'Jk1C', wound: 'Uo1LC', live: 'Jj1T' };

/** The ones a song means either way about as often: "I read" and "I'll read", "a bow" and "take a bow", "our lives" and "she lives". */
const EITHER_WAY = new Set(['read', 'bow', 'bows', 'lives']);

/** Whether a word is said two ways that rhyme with different words, with nothing in its spelling to say which. */
export function saidEitherWay(word: string): boolean {
  return EITHER_WAY.has(normalizeWord(word));
}

interface Dictionary {
  /** Word to its encoded pronunciation. */
  sounds: Map<string, string>;
  /** Every word, most common first. */
  order: string[];
  rank: Map<string, number>;
}

let dictionary: Dictionary | null = null;

/** Parsed on first use, so opening the app doesn't pay for it. */
function dict(): Dictionary {
  if (dictionary) return dictionary;
  const sounds = new Map<string, string>();
  const order: string[] = [];
  const rank = new Map<string, number>();
  for (const line of WORDS.split('\n')) {
    const space = line.indexOf(' ');
    if (space <= 0) continue;
    const word = line.slice(0, space);
    sounds.set(word, line.slice(space + 1));
    rank.set(word, order.length);
    order.push(word);
  }
  for (const [word, said] of Object.entries(AS_SUNG)) sounds.set(word, said);
  dictionary = { sounds, order, rank };
  return dictionary;
}

/** Letters that are not a plain one with an accent on it, as English spells them. */
const PLAIN: Record<string, string> = { æ: 'ae', œ: 'oe', ø: 'o', ß: 'ss', ł: 'l' };

/**
 * The word as the dictionary spells it: lowercase, curly apostrophes straightened, punctuation off,
 * accents off the letters they're on ("naïve" is "naive", "café" is "cafe"), and a g that was dropped put back ("runnin'" is "running", "lovin’" is "loving"), so it's said,
 * counted and rhymed as the word it is rather than as a name ("Lovin") or the nearest spelling ("Lenin").
 */
export function normalizeWord(word: string): string {
  return word
    .toLowerCase()
    .replace(/[‘’]/g, "'")
    .normalize('NFD')
    .replace(/[æœøßł]/g, (ch) => PLAIN[ch])
    .replace(/[^a-z']/g, '')
    .replace(/([a-z])in'$/, '$1ing')
    .replace(/^'+|'+$/g, '');
}

/** The encoded pronunciation, or null when the dictionary doesn't have the word. */
export function soundsOf(word: string): string | null {
  return dict().sounds.get(normalizeWord(word)) ?? null;
}

/** The pronunciation in ARPAbet ("L AY1 T"), for showing or testing. */
export function decode(sounds: string): string {
  const out: string[] = [];
  for (let i = 0; i < sounds.length; i++) {
    const ch = sounds[i];
    if (ch >= 'a' && ch <= 'z') {
      out.push(VOWELS[ch.charCodeAt(0) - 97] + sounds[i + 1]);
      i++;
    } else out.push(CONSONANTS[ch.charCodeAt(0) - 65]);
  }
  return out.join(' ');
}

const isVowel = (ch: string) => ch >= 'a' && ch <= 'z';

/**
 * Syllables in a word the dictionary doesn't have, from its spelling: groups of vowels, less a silent
 * final "e" or "-es"/"-ed" that adds no syllable. A last "é" is said ("Beyoncé"), and a "y" between
 * vowels starts a syllable ("Be-yon-cé"). Right for most English words, never below 1.
 */
export function guessSyllables(word: string): number {
  let w = normalizeWord(word.normalize('NFC').replace(/é(?=s?[^\p{L}]*$)/iu, 'ay')).replace(/'/g, '');
  if (!w) return 0;
  if (w.length <= 3) return 1;
  w = w.replace(/(?:[^laeiouy]es|[^laeiouyt]ed|[^laeiouy]e)$/, (m) => m[0]).replace(/^y/, '');
  const groups = w.replace(/([aeiou])y(?=[aeiou])(?!e[sd]?$)/g, '$1 y').match(/[aeiouy]+/g);
  return Math.max(1, groups ? groups.length : 0);
}

/** Syllables in one word: from the dictionary when it has the word, else guessed from the spelling. */
export function syllables(word: string): number {
  const s = soundsOf(word);
  if (s === null) return guessSyllables(word);
  let n = 0;
  for (const ch of s) if (isVowel(ch)) n++;
  return n;
}

/** Splits a lyric line into words: chords out, hyphens and slashes between words. */
export function lyricWords(line: string): string[] {
  return writtenWords(line).map(normalizeWord);
}

/** `lyricWords` as they're written, accents and all, which a syllable count needs. */
function writtenWords(line: string): string[] {
  return stripChords(line)
    .split(/[\s\-–—/]+/)
    .filter((w) => /[a-z]/.test(normalizeWord(w)));
}

/** Syllables in a line of lyrics (chords ignored). */
export function lineSyllables(line: string): number {
  return writtenWords(line).reduce((n, w) => n + syllables(w), 0);
}

/** An ad-lib in brackets at the end of a line ("(yeah)", "(oh, oh)"), with any punctuation after it. */
export const TRAILING_AD_LIB = /\s*\([^()]*\)[\s.,!?;:]*$/;

/**
 * The last word of a line of lyrics, the one a rhyme is usually wanted for. An ad-lib in brackets at
 * the end ("I'm on fire (yeah)") is passed over for the word before it. Empty when there's none.
 */
export function lastWord(line: string): string {
  const sung = stripChords(line);
  const before = sung.replace(TRAILING_AD_LIB, '');
  const words = lyricWords(lyricWords(before).length > 0 ? before : sung);
  return words[words.length - 1] ?? '';
}

/**
 * The part of a pronunciation that rhymes: from the last stressed vowel to the end ("light" and
 * "tonight" share "AY T"). Stress marks are dropped, so "into" and "do" can rhyme.
 */
export function rhymePart(sounds: string): string {
  let at = -1;
  for (const mark of ['1', '2', '0']) {
    for (let i = sounds.length - 2; i >= 0; i--) {
      if (isVowel(sounds[i]) && sounds[i + 1] === mark) {
        at = i;
        break;
      }
    }
    if (at >= 0) break;
  }
  if (at < 0) return sounds;
  return sounds.slice(at).replace(/[012]/g, '');
}

/** Just the vowels of the rhyming part: "time", "mine" and "find" all have "AY". */
export function rhymeVowels(part: string): string {
  return [...part].filter(isVowel).join('');
}

/** Whether a rhyming part ends on a consonant: "bay" and "bait" are a weaker pair than "bait" and "made". */
function endsOpen(part: string): boolean {
  return isVowel(part[part.length - 1] ?? 'a');
}

/**
 * How alike two rhyming parts' consonants are, in order: consonants matching from the vowel forward
 * count 1 each, and from the end backward a half each, so "heart" is nearer "hard" (R) and "car" than
 * "not" (only the final T).
 */
function consonantLikeness(a: string, b: string): number {
  const x = [...a].filter((ch) => !isVowel(ch) && !/[012]/.test(ch));
  const y = [...b].filter((ch) => !isVowel(ch) && !/[012]/.test(ch));
  let forward = 0;
  while (forward < x.length && forward < y.length && x[forward] === y[forward]) forward++;
  let backward = 0;
  while (backward < x.length - forward && backward < y.length - forward && x[x.length - 1 - backward] === y[y.length - 1 - backward]) backward++;
  return forward + backward / 2;
}

/**
 * Whether the dictionary says this word letter by letter ("ussr", "npr", "tv"): as many syllables as
 * it has letters, which no word read as a word has past one letter. They rhyme with half the language
 * ("pr" with "car", "star", "guitar") and are never what a line was reaching for, so they're looked up
 * like any word but not offered as a rhyme.
 */
export function spelledOut(word: string, sounds: string): boolean {
  const letters = word.replace(/[^a-z]/g, '').length;
  return letters >= 2 && (sounds.match(/\d/g)?.length ?? 0) >= letters;
}

let byPart: Map<string, string[]> | null = null;
let byVowels: Map<string, string[]> | null = null;

function indexes(): { byPart: Map<string, string[]>; byVowels: Map<string, string[]> } {
  if (byPart && byVowels) return { byPart, byVowels };
  byPart = new Map();
  byVowels = new Map();
  const d = dict();
  for (const word of d.order) {
    if (spelledOut(word, d.sounds.get(word)!)) continue;
    const part = rhymePart(d.sounds.get(word)!);
    const a = byPart.get(part);
    if (a) a.push(word);
    else byPart.set(part, [word]);
    const v = rhymeVowels(part) + (endsOpen(part) ? '' : '+');
    const b = byVowels.get(v);
    if (b) b.push(word);
    else byVowels.set(v, [word]);
  }
  return { byPart, byVowels };
}

export interface Rhymes {
  word: string;
  /**
   * Set when the dictionary doesn't have `word`: the known word whose spelling ends the same way
   * ("zoomer" takes "boomer"), whose sounds the rhymes were found from. The screen says so.
   */
  soundsLike?: string;
  /** Words ending in the same sounds, most common first: "light", "night", "tonight". */
  perfect: string[];
  /** Words with the same vowels but other consonants: "light", "time", "ride". */
  near: string[];
}

/** Longest spelling ending looked up for a word the dictionary doesn't have. */
const MAX_ENDING = 6;
let byEnding: Map<string, string> | null = null;

/** The most common word for each spelling ending of 2 to `MAX_ENDING` letters. */
function endings(): Map<string, string> {
  if (byEnding) return byEnding;
  byEnding = new Map();
  for (const word of dict().order) {
    const letters = word.replace(/'/g, '');
    for (let k = 2; k <= Math.min(MAX_ENDING, letters.length); k++) {
      const end = letters.slice(-k);
      if (!byEnding.has(end)) byEnding.set(end, word);
    }
  }
  return byEnding;
}

/**
 * For a word the dictionary doesn't have (a name, slang, a made-up word), the most common known word
 * that ends with the most of the same letters, at least two of them and a vowel: "zoomer" gives
 * "boomer", "brexit" gives "exit". Its sounds stand in for the word's own. Null when nothing ends the
 * same way, or the word is in the dictionary.
 */
export function soundsLike(word: string): string | null {
  const w = normalizeWord(word).replace(/'/g, '');
  if (!w || soundsOf(w) !== null) return null;
  const ends = endings();
  for (let k = Math.min(MAX_ENDING, w.length - 1); k >= 2; k--) {
    const end = w.slice(-k);
    if (!/[aeiouy]/.test(end)) continue;
    const match = ends.get(end);
    if (match) return match;
  }
  return null;
}

/**
 * Rhymes for a word, most common first: perfect rhymes and near rhymes, each up to `limit`. A word
 * the dictionary doesn't have is rhymed from the known word that ends the same way (`soundsLike`).
 * Null only when nothing can be found to go on, so the screen can say so rather than show nothing.
 */
export function rhymesFor(word: string, limit = 60): Rhymes | null {
  const w = normalizeWord(word);
  if (!w) return null;
  const known = soundsOf(w);
  const stand = known === null ? soundsLike(w) : null;
  const s = known ?? (stand ? soundsOf(stand) : null);
  if (s === null) return null;
  const part = rhymePart(s);
  const { byPart, byVowels } = indexes();
  const perfectAll = (byPart.get(part) ?? []).filter((x) => x !== w);
  const perfectSet = new Set(perfectAll);
  const d = dict();
  // A perfect rhyme with an ending added ("hearts", "parted") is left out: it's the same rhyme again.
  // The rest come most alike first ("heart": "hard" before "not"), then most common.
  const near = (byVowels.get(rhymeVowels(part) + (endsOpen(part) ? '' : '+')) ?? [])
    .map((x, i) => ({ x, i, p: rhymePart(d.sounds.get(x)!) }))
    .filter((n) => n.x !== w && !perfectSet.has(n.x) && !n.p.startsWith(part))
    .map((n) => ({ ...n, score: consonantLikeness(part, n.p) }))
    .sort((a, b) => b.score - a.score || a.i - b.i)
    .map((n) => n.x);
  const result: Rhymes = { word: w, perfect: perfectAll.slice(0, limit), near: near.slice(0, limit) };
  if (stand) result.soundsLike = stand;
  return result;
}

// ==== Stressed syllables ====

/** One syllable's weight in a line: stressed, unstressed, or not known (a word the dictionary lacks). */
export type Stress = 'strong' | 'weak' | 'unknown';

/**
 * Short words that are almost never sung on the beat (articles, pronouns, little prepositions and
 * helpers). The dictionary gives many of them a full stress, read on their own, which would make every
 * line look heavier than it sounds.
 */
const LIGHT = new Set(
  'a an the and or but nor of to in on at by for from with as than that this these those is am are was were be been it its i me my you your he him his she her we us our they them their if so do does did has have had can could will would shall should may might must just'.split(
    ' ',
  ),
);

/** The stress of each syllable of a word: primary and secondary stress count as stressed. */
export function wordStresses(word: string): Stress[] {
  const w = normalizeWord(word);
  const s = soundsOf(w);
  if (s === null) return Array.from({ length: guessSyllables(word) }, () => 'unknown' as const);
  const out: Stress[] = [];
  for (let i = 0; i < s.length; i++) if (isVowel(s[i])) out.push(s[i + 1] === '0' ? 'weak' : 'strong');
  if (out.length === 1 && LIGHT.has(w)) return ['weak'];
  return out;
}

/** The stress of every syllable in a line of lyrics, in order (chords ignored). */
export function lineStresses(line: string): Stress[] {
  return writtenWords(line).flatMap(wordStresses);
}
