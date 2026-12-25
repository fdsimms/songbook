import { brackets, isChordMark, letteredSections, parseLine } from './chords';
import { rhymeKey } from './rhymeScheme';
import { normalizeWord, rhymePart, saidEitherWay, soundsLike, soundsOf, TRAILING_AD_LIB, wordStresses } from './words';

/**
 * The words of the lyrics that sound alike, for Sounds, one of the writing tools, which colors them as they're written: the
 * same vowel, stressed, anywhere in the line, and which of those rhyme outright. Read from the same dictionary as the
 * rhyme letters (src/core/rhymeScheme.ts) and in the same sections, the lines between blank lines and headings, each
 * starting over. A whole song shares every vowel English has, so marking it as one would color nearly every word.
 *
 * Only words that carry the line count: one with a stressed syllable, and the last of each line. A word the page can't
 * know the sound of ("read", `saidEitherWay`) is left alone, since a guess would be wrong half the time.
 */

export interface SoundMark {
  /** Where the word is in its line, as written. A chord inside it ("lo[G]ve") splits it in two. */
  pieces: { from: number; to: number }[];
  /** The vowel it shares, as `SoundFamily.sound`. */
  sound: string;
  /** Which of the colors, 0 to `SOUND_COLORS` - 1. */
  color: number;
  /** Whether it rhymes with another word of its section, not only shares the vowel. */
  rhymes: boolean;
}

export interface SoundFamily {
  sound: string;
  color: number;
  /** Its words, each once, in the order they come. */
  words: string[];
}

export interface Sounds {
  /** The marks on each line, by its index in the lyrics; a line with none is left out. */
  lines: Map<number, SoundMark[]>;
  /** The sounds that repeat in the section line `index` is in, or right under, where its next line would go. The most words first. */
  familiesAt(index: number): SoundFamily[];
}

/** How many colors there are (`trackColors` in src/ui/theme.ts). A section with more sounds that repeat shows the ones with the most words. */
export const SOUND_COLORS = 6;

interface Found {
  line: number;
  word: string;
  pieces: SoundMark['pieces'];
  sound: string;
  rhyme: string;
}

export function soundMarks(lyrics: string): Sounds {
  const lettered = letteredSections(lyrics);
  const sections: { from: number; to: number; found: Found[] }[] = [];
  let open: (typeof sections)[number] | null = null;
  lyrics.split('\n').forEach((raw, i) => {
    if (parseLine(raw, lettered).kind !== 'lyric') return void (open = null);
    if (!open) sections.push((open = { from: i, to: i, found: [] }));
    open.to = i;
    open.found.push(...soundingWords(raw).map((w) => ({ ...w, line: i })));
  });

  // Each vowel has a color it takes wherever it's free, so a sound is mostly the same color all through the song.
  const usual = new Map<string, number>();
  for (const s of sections) for (const f of s.found) if (!usual.has(f.sound)) usual.set(f.sound, usual.size % SOUND_COLORS);

  const lines = new Map<number, SoundMark[]>();
  const families = sections.map((s) => {
    const bySound = distinct(s.found, (f) => f.sound);
    const byRhyme = distinct(s.found, (f) => f.rhyme);
    const repeated = [...bySound].filter(([, words]) => words.length > 1).sort((a, b) => b[1].length - a[1].length).slice(0, SOUND_COLORS);
    const taken = new Set<number>();
    const out = repeated.map(([sound, words]): SoundFamily => {
      let color = usual.get(sound)!;
      while (taken.has(color)) color = (color + 1) % SOUND_COLORS;
      taken.add(color);
      return { sound, color, words };
    });
    for (const f of s.found) {
      const family = out.find((x) => x.sound === f.sound);
      if (!family) continue;
      const mark = { pieces: f.pieces, sound: f.sound, color: family.color, rhymes: byRhyme.get(f.rhyme)!.length > 1 };
      lines.set(f.line, [...(lines.get(f.line) ?? []), mark]);
    }
    return out;
  });
  return { lines, familiesAt: (index) => families[sections.findIndex((s) => index >= s.from && index <= s.to + 1)] ?? [] };
}

function distinct(found: readonly Found[], by: (f: Found) => string): Map<string, string[]> {
  const out = new Map<string, string[]>();
  for (const f of found) {
    const words = out.get(by(f)) ?? [];
    if (!words.includes(f.word)) words.push(f.word);
    out.set(by(f), words);
  }
  return out;
}

/** The words of a line that carry it and can be placed by sound, each with where it's written. */
function soundingWords(raw: string): Omit<Found, 'line'>[] {
  const words = placedWords(raw);
  return words.flatMap(({ word, pieces, last }) => {
    if (saidEitherWay(word)) return [];
    const rhyme = rhymeKey(word);
    const sounds = soundsOf(word) ?? soundsOf(soundsLike(word) ?? '');
    if (rhyme === null || sounds === null) return [];
    if (!last && !wordStresses(word).includes('strong')) return [];
    return [{ word, pieces, sound: rhymePart(sounds)[0], rhyme }];
  });
}

/** Every word of a line with where it is in the line as written, chords passed over, and whether it ends the line (before an ad-lib in brackets, or in one). */
function placedWords(raw: string): { word: string; pieces: SoundMark['pieces']; last: boolean }[] {
  // The line without its chords, and where each character left is in the line as written.
  let sung = '';
  const at: number[] = [];
  let from = 0;
  const keep = (to: number) => {
    for (; from < to; from++) {
      sung += raw[from];
      at.push(from);
    }
  };
  for (const m of raw.matchAll(brackets())) {
    if (!isChordMark(m[1])) continue;
    keep(m.index);
    from = m.index + m[0].length;
  }
  keep(raw.length);

  const adLib = TRAILING_AD_LIB.exec(sung)?.index ?? sung.length;
  const found = [...sung.matchAll(/[\p{L}\p{N}'’]+/gu)].map((m) => ({ start: m.index, end: m.index + m[0].length, word: normalizeWord(m[0]) })).filter((w) => /[a-z]/.test(w.word));
  const before = found.filter((w) => w.end <= adLib).pop();
  return found.map((w, i) => {
    const pieces: SoundMark['pieces'] = [];
    for (let k = w.start; k < w.end; k++) {
      const open = pieces[pieces.length - 1];
      if (open && open.to === at[k]) open.to = at[k] + 1;
      else pieces.push({ from: at[k], to: at[k] + 1 });
    }
    return { word: w.word, pieces, last: i === found.length - 1 || w === before };
  });
}

/** A line cut where its marks start and stop, for drawing it. `only` is the one sound to show, or null for all of them. */
export function soundPieces(text: string, marks: readonly SoundMark[], only: string | null): { text: string; mark: SoundMark | null }[] {
  const cuts = marks.filter((m) => only === null || m.sound === only).flatMap((mark) => mark.pieces.map((p) => ({ ...p, mark })));
  const out: { text: string; mark: SoundMark | null }[] = [];
  let at = 0;
  for (const cut of cuts) {
    if (cut.from > at) out.push({ text: text.slice(at, cut.from), mark: null });
    out.push({ text: text.slice(cut.from, cut.to), mark: cut.mark });
    at = cut.to;
  }
  if (at < text.length) out.push({ text: text.slice(at), mark: null });
  return out;
}
