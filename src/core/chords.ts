import { uniformShift } from './tuning';

/**
 * Chords in lyrics, written the ChordPro way: in brackets right before the syllable they fall on,
 * "[G]Hello [C]there". A bracketed line that isn't a chord ("[Chorus]"), or one letter alone in lyrics that letter their sections ("[A]", "[B]"), is a section heading.
 * The lyrics are always stored as that plain text; these only read it for display.
 */

// What kind of chord, after the root: minor-major first, then the words and signs for major, minor,
// diminished and augmented ("Cmi7", "Cma7", "CΔ7", "C-7", "C°", "Cø7").
const KIND = '(?:mMaj|mmaj|mM|maj|Maj|MAJ|ma|min|mi|m|M|Δ|-|dim|°|ø|aug|\\+)';
// Its number: "7", "13", or "6/9".
const NUMBER = '(?:6\\/9|\\d{1,2})';
// One alteration or added note: "b9", "#11", "add9", "sus4", "maj7", "alt".
const EXTRA = '(?:(?:maj|Maj|M|Δ|add|b|#|-|\\+)\\d+|sus\\d*|alt)';
// Alterations loose or in brackets ("7b9", "7(b9)", "7(b9,#11)").
const EXTRAS = `(?:${EXTRA}|\\(${EXTRA}(?:,\\s?${EXTRA})*\\))*`;
// A chord with a capital root and anything after it, and a bass note.
const CHORD = new RegExp(`^[A-G][#b]?${KIND}?${NUMBER}?${EXTRAS}(?:\\/[A-G][#b]?)?$`);
// A minor chord written with a small letter ("am", "f#m7"): only with its "m", since "a" alone is
// A major to some and A minor to others, and "amaj7" could be either.
const LOWER_MINOR = new RegExp(`^[a-g][#b]?(?:min|mi|m)(?![aM])${NUMBER}?${EXTRAS}(?:\\/[A-Ga-g][#b]?)?$`);

/**
 * "No chord": a bar with nothing played, written "[N.C.]", "[NC]" or "[N/C]". It stands where a chord
 * would, so it isn't a word of the lyrics or a section heading, but it has no notes to move or finger.
 */
const NO_CHORD = /^n(?:\.?\s?|\/)c\.?$/i;

/**
 * A chord or key with "♭" and "♯" written as "b" and "#", which is how every function here reads one.
 * A phone's keyboard offers the real signs, and a chord typed with one is still a chord.
 */
export function plainAccidentals(text: string): string {
  return text.replace(/♭/g, 'b').replace(/♯/g, '#');
}

export function isChord(text: string): boolean {
  const t = plainAccidentals(text.trim());
  return CHORD.test(t) || LOWER_MINOR.test(t);
}

/** Whether a bracket's inside is "no chord" (`NO_CHORD`). */
export function isNoChord(text: string): boolean {
  return NO_CHORD.test(text.trim());
}

/** Whether a bracket's inside stands where a chord does: a chord, or "no chord". */
export function isChordMark(text: string): boolean {
  return isChord(text) || isNoChord(text);
}

/** A chord's parts as written: its root (capitalized, so "am" is read as A), what follows it, and its bass note. */
export interface ChordParts {
  root: string;
  /** Everything between the root and the bass, as written: "m7b5", "maj7", "mi". */
  suffix: string;
  bass: string | null;
  /** Whether the root was written with a small letter ("am"), so a moved chord is written the same way. */
  lower: boolean;
}

/** The chord's parts (`ChordParts`), or null when it isn't a chord. */
export function chordParts(chord: string): ChordParts | null {
  const t = plainAccidentals(chord.trim());
  if (!isChord(t)) return null;
  const m = /^([A-Ga-g][#b]?)(.*?)(?:\/([A-Ga-g][#b]?))?$/.exec(t)!;
  const cap = (n: string) => n[0].toUpperCase() + n.slice(1);
  return { root: cap(m[1]), suffix: m[2], bass: m[3] ? cap(m[3]) : null, lower: m[1][0] !== m[1][0].toUpperCase() };
}

/**
 * Whether what follows a chord's root makes it minor: "m", "mi", "min", "-", "m7", "mMaj7", "madd9";
 * not "maj7", "ma7" or "M7".
 */
export function minorSuffix(suffix: string): boolean {
  return /^(?:m(?!aj|a(?![a-z]))|-)/.test(suffix);
}

/**
 * Every "[...]" in a line or in the lyrics, its inside captured. A bracket never holds another bracket
 * or runs past the end of its line: an unclosed "[G" used to reach to the next chord's "]" and take
 * that chord with it, so neither was read as one.
 */
export function brackets(): RegExp {
  return /\[([^\[\]\n]*)\]/g;
}

const LETTER_HEADING = /^\s*\[\s*([A-G])\s*\]\s*$/;

/**
 * Whether the lyrics name their sections by letter ("[A]", "[B]"), the way a chart letters its parts:
 * the lines that are one bracketed letter and nothing else, in the order they first appear, run A, B,
 * C and on, and there are at least two. Then such a line is a section heading. Otherwise it's a chord
 * alone on its line, as "[G]" over a bar with no words is, and stays one.
 */
export function letteredSections(lyrics: string): boolean {
  const seen: string[] = [];
  for (const line of lyrics.split('\n')) {
    const letter = LETTER_HEADING.exec(line)?.[1];
    if (letter && !seen.includes(letter)) seen.push(letter);
  }
  return seen.length >= 2 && seen.every((letter, i) => letter === 'ABCDEFG'[i]);
}

/** The lyrics with each chord mark ("no chord" too) replaced by what `to` makes of it, lettered section headings left alone. */
function replaceChords(lyrics: string, to: (inner: string, line: number) => string): string {
  const lettered = letteredSections(lyrics);
  return lyrics
    .split('\n')
    .map((line, i) => (lettered && LETTER_HEADING.test(line) ? line : line.replace(brackets(), (whole, inner: string) => (isChordMark(inner) ? to(inner, i) : whole))))
    .join('\n');
}

/**
 * A key change, written on a line of its own: "{key: A}", ChordPro's own directive. From that line on the
 * song is in that key (src/core/keyChanges.ts). It is not a lyric, and a key that can't be read isn't
 * one either, so it stays text the writer can see and fix.
 */
const KEY_LINE = /^\{\s*key\s*:\s*([^{}]+?)\s*\}$/i;

/** The key a line changes to, or null when the line isn't a key change. */
export function keyLineKey(line: string): string | null {
  const key = KEY_LINE.exec(line.trim())?.[1];
  return key && keyTonic(key) !== null ? key : null;
}

export interface Segment {
  /** The chord over the start of `text` ("N.C." included, `isNoChord`), or null for words before the first chord. */
  chord: string | null;
  text: string;
}

export type Line =
  | { kind: 'section'; name: string }
  | { kind: 'key'; key: string }
  | { kind: 'lyric'; segments: Segment[] }
  | { kind: 'blank' };

/**
 * One line of the lyrics. `lettered` is whether these lyrics letter their sections
 * (`letteredSections`), which decides what a lone "[A]" is.
 */
export function parseLine(line: string, lettered: boolean): Line {
  const trimmed = line.trim();
  if (!trimmed) return { kind: 'blank' };
  const changed = keyLineKey(trimmed);
  if (changed) return { kind: 'key', key: changed };
  const heading = /^\[([^\]]+)\]$/.exec(trimmed);
  if (heading && (!isChordMark(heading[1]) || (lettered && LETTER_HEADING.test(trimmed)))) return { kind: 'section', name: heading[1].trim() };
  const segments: Segment[] = [];
  let chord: string | null = null;
  let text = '';
  const re = brackets();
  let last = 0;
  for (let m = re.exec(line); m; m = re.exec(line)) {
    if (!isChordMark(m[1])) continue;
    text += line.slice(last, m.index);
    if (chord !== null || text) segments.push({ chord, text });
    chord = m[1].trim();
    text = '';
    last = m.index + m[0].length;
  }
  text += line.slice(last);
  if (chord !== null || text) segments.push({ chord, text });
  return { kind: 'lyric', segments };
}

/**
 * Puts a section heading ("[Chorus]") into the lyrics at the cursor, on a line of its own: a line break
 * goes before it unless the cursor is at the start of a line, and one after it unless the cursor is
 * already at the end of one. Returns the new lyrics and the cursor, at the start of the line below the
 * heading, ready for its first line.
 */
export function insertSection(lyrics: string, cursor: number, name: string): { lyrics: string; cursor: number } {
  const at = Math.max(0, Math.min(lyrics.length, cursor));
  const before = at > 0 && lyrics[at - 1] !== '\n' ? '\n' : '';
  const heading = `[${name.trim()}]`;
  const endsLine = at >= lyrics.length || lyrics[at] === '\n';
  // At the very end there is no line below yet, so one is added; before an existing line break, that one is used.
  const after = '\n';
  const rest = lyrics.slice(at);
  const tail = endsLine && at < lyrics.length ? rest.slice(1) : rest;
  return { lyrics: lyrics.slice(0, at) + before + heading + after + tail, cursor: at + before.length + heading.length + after.length };
}

/** The lyrics with chord marks taken out (section headings stay). */
export function stripChords(lyrics: string): string {
  return replaceChords(lyrics, () => '');
}

/**
 * Whether any line of the lyrics has a chord on it. Read the way the lines are (`parseLine`), so a
 * section heading that starts with a note's letter ("[Chorus]", "[Bridge]") isn't taken for one.
 */
export function lyricsHaveChords(lyrics: string): boolean {
  const lettered = letteredSections(lyrics);
  return lyrics.split('\n').some((raw) => {
    const line = parseLine(raw, lettered);
    return line.kind === 'lyric' && line.segments.some((s) => s.chord !== null && isChord(s.chord));
  });
}

/** The first line with words in it, chords out, skipping section headings. */
export function firstLyricLine(lyrics: string): string {
  return lyricTextLines(lyrics)[0] ?? '';
}

/** Every sung line of the lyrics with its chords taken out: no blank lines, no section names. */
export function lyricTextLines(lyrics: string): string[] {
  const out: string[] = [];
  const lettered = letteredSections(lyrics);
  for (const raw of lyrics.split('\n')) {
    const line = parseLine(raw, lettered);
    if (line.kind !== 'lyric') continue;
    const words = line.segments.map((s) => s.text).join('').replace(/\s+/g, ' ').trim();
    if (words) out.push(words);
  }
  return out;
}

const SHARPS = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
const FLATS = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B'];
// Each note off the white keys the way it's most often written with no key to go by: Bb, Eb, Ab and Db, but F#.
const USUAL = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B'];

// The notes written as a sharp or flat of a white key's neighbor: the fourth of Gb is Cb, not B.
const OTHER_NAMES: Record<string, number> = { 'B#': 0, 'E#': 5, Fb: 4, Cb: 11 };

function noteIndex(note: string): number {
  const i = SHARPS.indexOf(note);
  if (i >= 0) return i;
  const j = FLATS.indexOf(note);
  return j >= 0 ? j : OTHER_NAMES[note] ?? -1;
}

/** Sharps or flats: how a note off the white keys is written. */
export type Spelling = '#' | 'b';

function shiftNote(note: string, steps: number, spelling: Spelling | null): string {
  const i = noteIndex(note);
  if (i < 0) return note;
  const j = (((i + steps) % 12) + 12) % 12;
  // In a key with sharps or flats, the key's. Otherwise the spelling the writer used (a flat stays a
  // flat, a sharp a sharp), and a note written plain moves to the usual name (C up 1 is Db, not C#).
  if (spelling) return (spelling === 'b' ? FLATS : SHARPS)[j];
  if (note.includes('b')) return FLATS[j];
  if (note.includes('#')) return SHARPS[j];
  return USUAL[j];
}

/**
 * "F#m7/C#" up 2 is "G#m7/D#". Anything that isn't a chord comes back unchanged ("N.C." too). With a
 * `spelling` (the key's, `keySpelling`), every note off the white keys is written that way. Only the root
 * and bass move: what follows the root stays as written ("Cmi7" up 2 is "Dmi7"), and so does a small
 * letter ("am" up 2 is "bm").
 */
export function transposeChord(chord: string, steps: number, spelling: Spelling | null = null): string {
  const parts = chordParts(chord);
  if (!parts) return chord;
  const bassWritten = /\/([A-Ga-g])[#b]?$/.exec(plainAccidentals(chord.trim()))?.[1];
  const small = (note: string, lower: boolean) => (lower ? note[0].toLowerCase() + note.slice(1) : note);
  const root = small(shiftNote(parts.root, steps, spelling), parts.lower);
  const bass = parts.bass ? '/' + small(shiftNote(parts.bass, steps, spelling), !!bassWritten && bassWritten !== bassWritten.toUpperCase()) : '';
  return root + parts.suffix + bass;
}

/**
 * Moves every chord in the lyrics by `steps` semitones (negative is down), spelled the way `toKey`
 * (the song's key once moved, `transposeKey`) is written: in Ab, Bbm and Eb rather than A#m and D#.
 * With no key, the key the chords themselves are in (`chordsKey`) decides; when they don't say, each
 * chord keeps the spelling it was written with, and a plain note moves to its usual name. For a piece of
 * a song (one line of it), `whole` is the lyrics it belongs to, whose chords decide instead: a line's own
 * few can point to another key, and it would come out spelled unlike the same line in the lyrics. `near`
 * is the line it stands for there, when it isn't in the lyrics itself (another version of a line).
 *
 * After a key change the chords are spelled for that key, moved too: a last chorus lifted into Ab is
 * written with flats whatever the verses before it are in.
 */
export function transposeLyrics(lyrics: string, steps: number, toKey: string, whole = lyrics, near = lyrics): string {
  const guessed = toKey.trim() ? null : chordsKey(whole);
  const start = keySpelling(guessed ? transposeKey(guessed, steps) : toKey);
  const spellings = (text: string) => {
    let spelling = start;
    return text.split('\n').map((line) => {
      const key = keyLineKey(line);
      if (key) spelling = keySpelling(transposeKey(key, steps));
      return spelling;
    });
  };
  // One line of the lyrics is spelled as it is where it stands in them.
  const at = whole !== lyrics && !lyrics.includes('\n') ? whole.split('\n').findIndex((line) => line.trim() === near.trim()) : -1;
  const by = at >= 0 ? [spellings(whole)[at]] : spellings(lyrics);
  const moved = replaceChords(lyrics, (inner, line) => `[${transposeChord(inner.trim(), steps, by[line])}]`);
  // A key change moves with the chords.
  return moved.split('\n').map((line) => { const key = keyLineKey(line); return key ? `{key: ${transposeKey(key, steps)}}` : line; }).join('\n');
}

// Each key by its tonic (C is 0) as it's usually written: Db and Ab, not C# and G#; F# but Ebm.
const MAJOR_KEYS = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B'];
const MINOR_KEYS = ['C', 'C#', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'G#', 'A', 'Bb', 'B'];
const FLAT_MAJORS = new Set(['F', 'Bb', 'Eb', 'Ab', 'Db', 'Gb', 'Cb']);
const FLAT_MINORS = new Set(['D', 'G', 'C', 'F', 'Bb', 'Eb']);

/**
 * The modes a key can be named in, each by how far its tonic sits above the major scale it shares its
 * notes with: D dorian is C major's notes from D, so 2.
 */
const MODES: Record<string, number> = { major: 0, ionian: 0, dorian: 2, phrygian: 4, lydian: 5, mixolydian: 7, aeolian: 9, minor: 9, locrian: 11 };
/** The modes with a minor third, which get a minor key's treatment where only major and minor exist (a harmony's scale, the chord buttons' spelling). */
const MINOR_MODES = new Set(['minor', 'aeolian', 'dorian', 'phrygian', 'locrian']);

/** The mode a word names: three letters or more of one ("min", "Mixo", "dorian", "MAJOR"), or null. */
function modeWord(word: string): string | null {
  const w = word.toLowerCase();
  if (w.length < 3) return null;
  return Object.keys(MODES).find((m) => m.startsWith(w)) ?? null;
}

/**
 * A key as people write one: its tonic, then nothing, "m", "M", or a mode's name, with or without a
 * space ("Am", "A minor", "G major", "D dorian", "G Mixolydian"). `mark` is that second part exactly as
 * written; `mode` is what it names ("major" for nothing or "M", "minor" for "m").
 */
function keyParts(key: string): { tonic: string; mark: string; mode: string } | null {
  const m = /^([A-G][#b]?)(\s*([A-Za-z]*))$/.exec(plainAccidentals(key.trim()));
  if (!m || noteIndex(m[1]) < 0) return null;
  const word = m[3];
  const mode = word === '' || word === 'M' ? 'major' : word === 'm' ? 'minor' : modeWord(word);
  return mode ? { tonic: m[1], mark: m[2], mode } : null;
}

/** A key's mode: "major", "minor" or one of the church modes ("dorian"); a key that isn't written as one ("F#m7") is major or minor by `isMinorKey`. */
export function keyMode(key: string): string {
  return keyParts(key)?.mode ?? (isMinorKey(key) ? 'minor' : 'major');
}

/**
 * A key as the Key field keeps it while it's typed: the note's letter capitalized and the rest left
 * alone, so "am" is "Am" and "bb" is "Bb". The keyboard can't do it: capitalizing every letter turned
 * those into "AM" and "BB", which read as A major and nothing at all.
 */
export function typedKey(text: string): string {
  return text.replace(/^[a-g]/, (letter) => letter.toUpperCase());
}

/** The twelve tonics as the key picker offers them, in order from C, written the usual way for a major or a minor key. */
export function keyNames(minor: boolean): readonly string[] {
  return minor ? MINOR_KEYS : MAJOR_KEYS;
}

/** The key the picker writes for a tonic (C is 0): "G", "Bb", "F#m". The same short form the Key field has always kept. */
export function pickedKey(tonic: number, minor: boolean): string {
  return keyNames(minor)[tonic] + (minor ? 'm' : '');
}

/**
 * Which tonic and mode a key already written names, for the picker to show it picked: "G", "Am",
 * "Bbmin" and "A minor" all do. Anything else ("F#m7", "Dorian", "D dorian", blank) is null, and the
 * picker shows it as written and leaves it alone until something is picked.
 */
export function keyChoice(key: string): { tonic: number; minor: boolean } | null {
  const parts = keyParts(key);
  if (!parts || (parts.mode !== 'major' && parts.mode !== 'minor')) return null;
  return { tonic: noteIndex(parts.tonic), minor: parts.mode === 'minor' };
}

/**
 * Whether `key` is a minor one: "Am", "F#m", "Bbmin", "A minor", and the modes with a minor third
 * ("D dorian", "E phrygian"). A capital M alone ("AM") is major, and so is "G mixolydian".
 */
export function isMinorKey(key: string): boolean {
  const parts = keyParts(key);
  if (parts) return MINOR_MODES.has(parts.mode);
  const mark = plainAccidentals(key.trim()).replace(/^[A-G][#b]?\s*/, '');
  return minorSuffix(mark) || /^min/i.test(mark);
}

/** The tonic (C is 0) of the major scale whose notes the key uses: C for C, Am and D dorian. Null when the key isn't set or can't be read. */
export function sharedMajorTonic(key: string): number | null {
  const tonic = keyTonic(key);
  return tonic === null ? null : (((tonic - MODES[keyMode(key)]) % 12) + 12) % 12;
}

const MAJOR_STEPS = [0, 2, 4, 5, 7, 9, 11];

/** The seven notes of a key's mode as semitones above its tonic: D dorian is 0, 2, 3, 5, 7, 9, 10. */
export function modeSteps(key: string): number[] {
  const offset = MODES[keyMode(key)];
  return MAJOR_STEPS.map((s) => (((s - offset) % 12) + 12) % 12).sort((x, y) => x - y);
}

/** How a mode's tonic is spelled when it isn't written with a sharp or flat of its own: as the major scale it shares its notes with is. */
function parentSpelling(tonic: number, mode: string): Spelling | null {
  const parent = (((tonic - MODES[mode]) % 12) + 12) % 12;
  if (parent === 0) return null;
  return FLAT_MAJORS.has(MAJOR_KEYS[parent]) ? 'b' : '#';
}

/** Whether the key is written with sharps or flats: G and E with sharps, F and Bb with flats; null for C, Am, D dorian or no key. */
export function keySpelling(key: string): Spelling | null {
  const m = /^([A-G][#b]?)/.exec(plainAccidentals(key.trim()));
  if (!m) return null;
  const root = m[1];
  const mode = keyMode(key);
  if (mode === 'major' || mode === 'ionian') return root === 'C' ? null : FLAT_MAJORS.has(root) ? 'b' : '#';
  if (mode === 'minor' || mode === 'aeolian') return root === 'A' ? null : FLAT_MINORS.has(root) ? 'b' : '#';
  if (root.includes('b')) return 'b';
  if (root.includes('#')) return '#';
  return parentSpelling(noteIndex(root), mode);
}

/** A key's tonic (C is 0) written the usual way for its mode: "Ab" major but "G#" minor, "Ab mixolydian", "C# dorian". */
function tonicName(tonic: number, mode: string): string {
  if (mode === 'major' || mode === 'ionian') return MAJOR_KEYS[tonic];
  if (mode === 'minor' || mode === 'aeolian') return MINOR_KEYS[tonic];
  return (parentSpelling(tonic, mode) === 'b' ? FLATS : SHARPS)[tonic];
}

/**
 * The song's key moved too, written the usual way for its tonic: "G" up 2 is "A", up 1 is "Ab" (not
 * "G#"), "F#m" down 1 is "Fm", "G mixolydian" up 1 is "Ab mixolydian". Blank stays blank.
 */
export function transposeKey(key: string, steps: number): string {
  const k = plainAccidentals(key.trim());
  if (!k) return key;
  // Written out ("G major", "A minor", "D dorian"): the tonic moves and the rest stays as it was typed.
  const parts = keyParts(k);
  if (parts) return tonicName((((noteIndex(parts.tonic) + steps) % 12) + 12) % 12, parts.mode) + parts.mark;
  const moved = transposeChord(k, steps);
  const tonic = keyTonic(moved);
  if (tonic === null) return moved;
  return moved.replace(/^[A-G][#b]?/, (isMinorKey(moved) ? MINOR_KEYS : MAJOR_KEYS)[tonic]);
}

// ==== The key the chords are in ====

/** The chords of the lyrics with how often each is written, and the first and last. */
function chordCounts(lyrics: string): { counts: Map<string, number>; first: string | null; last: string | null } {
  const lettered = letteredSections(lyrics);
  const counts = new Map<string, number>();
  let first: string | null = null;
  let last: string | null = null;
  for (const raw of lyrics.split('\n')) {
    const line = parseLine(raw, lettered);
    if (line.kind !== 'lyric') continue;
    for (const seg of line.segments) {
      if (!seg.chord || !isChord(seg.chord)) continue;
      counts.set(seg.chord, (counts.get(seg.chord) ?? 0) + 1);
      first ??= seg.chord;
      last = seg.chord;
    }
  }
  return { counts, first, last };
}

/** A chord as the triad it's built on: its root (C is 0) and whether it's major, minor or diminished. */
function triadOf(chord: string): { root: number; kind: '' | 'm' | 'dim' } | null {
  const parts = chordParts(chord);
  if (!parts) return null;
  const kind = /^(?:dim|°|ø|m7b5|m7-5)/.test(parts.suffix) ? 'dim' : minorSuffix(parts.suffix) ? 'm' : '';
  return { root: noteIndex(parts.root), kind };
}

/**
 * The key the lyrics' chords are most likely in, for spelling them when the song has no key: of the
 * twelve major and twelve minor keys, the one whose seven chords take in the most of them (each chord
 * as often as it's written), with its home chord first or last breaking a tie. Null when no key takes
 * in three in four of them, or when the keys tied for it are written differently (Bb's flats against
 * F#'s sharps), since then the chords don't say.
 */
export function chordsKey(lyrics: string): string | null {
  const { counts, first, last } = chordCounts(lyrics);
  let total = 0;
  const triads: { root: number; kind: string; n: number }[] = [];
  for (const [chord, n] of counts) {
    total += n;
    const t = triadOf(chord);
    if (t) triads.push({ ...t, n });
  }
  if (total === 0) return null;
  const firstTriad = first ? triadOf(first) : null;
  const lastTriad = last ? triadOf(last) : null;
  const scored: { key: string; covered: number; score: number }[] = [];
  for (const minor of [false, true]) {
    for (let tonic = 0; tonic < 12; tonic++) {
      const key = pickedKey(tonic, minor);
      const home = { root: tonic, kind: minor ? 'm' : '' };
      const inKey = new Set(keyChords(key).map((c) => { const t = triadOf(c)!; return `${t.root}:${t.kind}`; }));
      const covered = triads.reduce((sum, t) => sum + (inKey.has(`${t.root}:${t.kind}`) ? t.n : 0), 0);
      const isHome = (t: { root: number; kind: string } | null) => !!t && t.root === home.root && t.kind === home.kind;
      scored.push({ key, covered, score: covered + (isHome(firstTriad) ? 0.5 : 0) + (isHome(lastTriad) ? 0.5 : 0) });
    }
  }
  const best = Math.max(...scored.map((s) => s.score));
  const top = scored.filter((s) => s.score === best);
  if (top[0].covered < total * 0.75) return null;
  return new Set(top.map((s) => keySpelling(s.key))).size === 1 ? top[0].key : null;
}

// ==== Chord buttons ====

/** What the editor offers when the song has no key and no chords yet. */
const STARTER_CHORDS = ['C', 'G', 'Am', 'F', 'D', 'Em'];

// The seven chords of a major key by their step in semitones from the tonic, and each one's kind.
// Every other mode's are the same chords from its own step: A minor's are C major's from A.
const MAJOR_SCALE_CHORDS: [number, string][] = [[0, ''], [2, 'm'], [4, 'm'], [5, ''], [7, ''], [9, 'm'], [11, 'dim']];

/**
 * The seven chords of the song's key (G: G, Am, Bm, C, D, Em, F#dim; G mixolydian: G, Am, Bdim, C, Dm,
 * Em, F), spelled the way the key is; empty when the key isn't set or can't be read.
 */
export function keyChords(key: string): string[] {
  const tonic = keyTonic(key);
  if (tonic === null) return [];
  const spelling = keySpelling(key) ?? '#';
  const offset = MODES[keyMode(key)];
  const start = MAJOR_SCALE_CHORDS.findIndex(([step]) => step === offset);
  return MAJOR_SCALE_CHORDS.map((_, i) => {
    const [step, kind] = MAJOR_SCALE_CHORDS[(start + i) % 7];
    return shiftNote('C', tonic - offset + step, spelling) + kind;
  });
}

/** The chords written in the lyrics, most used first (the first written wins a tie), each once. */
export function usedChords(lyrics: string): string[] {
  const lettered = letteredSections(lyrics);
  const counts = new Map<string, number>();
  for (const raw of lyrics.split('\n')) {
    const line = parseLine(raw, lettered);
    if (line.kind !== 'lyric') continue;
    for (const seg of line.segments) if (seg.chord && isChord(seg.chord)) counts.set(seg.chord, (counts.get(seg.chord) ?? 0) + 1);
  }
  return [...counts.keys()].sort((a, b) => counts.get(b)! - counts.get(a)!);
}

/**
 * Chords outside the key's seven that songs in it use all the time. A minor key gets its major V from
 * the harmonic minor (E in A minor), the chord that pulls back to the tonic; other modes get none.
 */
export function borrowedChords(key: string): string[] {
  const tonic = keyTonic(key);
  if (tonic === null || keyMode(key) !== 'minor') return [];
  return [shiftNote('C', tonic + 7, keySpelling(key) ?? '#')];
}

/**
 * The chords the editor puts on a button: the key's seven, then up to six others: a minor key's major V,
 * then the ones the song already uses (a borrowed Bb is one tap the second time). With no key, the
 * song's own chords come first, and a song with neither gets a few common ones.
 */
export function offeredChords(key: string, lyrics: string): { inKey: string[]; others: string[] } {
  const used = usedChords(lyrics);
  const inKey = keyChords(key);
  if (inKey.length === 0) return { inKey: used.length > 0 ? used.slice(0, 8) : STARTER_CHORDS, others: [] };
  return { inKey, others: [...new Set([...borrowedChords(key), ...used])].filter((c) => !inKey.includes(c)).slice(0, 6) };
}

/** The notes the "More" picker offers as a chord's root, spelled the way the key is (C to B, flats when the key has none). */
export function chordRoots(key: string): string[] {
  const spelling = keySpelling(key) ?? 'b';
  return [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11].map((i) => shiftNote('C', i, spelling));
}

/** The kinds of chord the "More" picker offers after a root, as they follow it ("m7" makes Em7). */
export const CHORD_KINDS = ['', 'm', '7', 'maj7', 'm7', '9', '6', 'add9', 'sus2', 'sus4', '7sus4', 'm7b5', 'dim', 'aug'];

/** Puts a chord ("[G]") into the lyrics at the cursor, with no line break, and returns the cursor just after it. */
export function insertChord(lyrics: string, cursor: number, chord: string): { lyrics: string; cursor: number } {
  const at = Math.max(0, Math.min(lyrics.length, cursor));
  const mark = `[${chord.trim()}]`;
  return { lyrics: lyrics.slice(0, at) + mark + lyrics.slice(at), cursor: at + mark.length };
}

// ==== Capo shapes and numbers ====

/**
 * How the chord sheet shows chords. The lyrics always hold the chords as they sound (in the song's
 * key); `shapes` shows them as played with the song's capo on (a capo on 2 turns a sounding A into a G
 * shape) and in a tuning moved as a whole (tuned a half step down, a sounding Eb is an E shape), and `numbers` shows each as its step in the key, Nashville style (in G, C is 4 and Em is 6m).
 */
export type ChordView = 'chords' | 'shapes' | 'numbers';

/** The highest fret a capo goes on. */
export const MOST_CAPO = 11;

/** The capo's fret: 0 for none, at most `MOST_CAPO`. */
export function capoOf(capo: number | undefined): number {
  return capo && Number.isFinite(capo) ? Math.max(0, Math.min(MOST_CAPO, Math.round(capo))) : 0;
}

/** The key's tonic as a pitch class (C is 0), or null when the key isn't set or can't be read. */
export function keyTonic(key: string): number | null {
  const m = /^([A-G][#b]?)/.exec(plainAccidentals(key.trim()));
  if (!m) return null;
  const i = noteIndex(m[1]);
  return i >= 0 ? i : null;
}

/** The twelve steps of a key from its tonic, by semitone, as the numbers view writes them. */
export const DEGREES = ['1', 'b2', '2', 'b3', '3', '4', 'b5', '5', 'b6', '6', 'b7', '7'];

function degreeOf(note: string, tonic: number): string {
  const i = noteIndex(note);
  return i < 0 ? note : DEGREES[(((i - tonic) % 12) + 12) % 12];
}

/** The chord as its step in the key: "Em7" in G is "6m7", "D/F#" is "5/7". Anything that isn't a chord comes back unchanged. */
export function chordNumber(chord: string, tonic: number): string {
  const parts = chordParts(chord);
  if (!parts) return chord;
  return degreeOf(parts.root, tonic) + parts.suffix + (parts.bass ? '/' + degreeOf(parts.bass, tonic) : '');
}

/** What the views need to know of a song: its key, its capo and its tuning (`Song.tuning`). */
export interface ChordViewSong {
  key: string;
  capo?: number;
  tuning?: unknown;
}

/**
 * How far the shapes the fingers make are from the chords they sound: the capo's fret, plus how far a
 * tuning with every string moved the same way (a half step down) is from standard. In a half step down
 * with a capo on 2, a sounding E is fingered as an Eb shape; with no capo, an Eb is an E shape. A tuning
 * with strings moved by different amounts (Drop D, DADGAD) has shapes of its own, so only its capo counts.
 */
export function shapeOffset(song: ChordViewSong): number {
  return capoOf(song.capo) + (uniformShift(song.tuning) ?? 0);
}

/** The views that make sense for a song: shapes only when they differ from the chords (a capo, or a tuning moved as a whole), numbers only with a key. */
export function chordViews(song: ChordViewSong): ChordView[] {
  return ['chords', ...(shapeOffset(song) !== 0 ? (['shapes'] as const) : []), ...(keyTonic(song.key) !== null ? (['numbers'] as const) : [])];
}

/** The view to use: the one asked for when it makes sense for this song, the chords as written otherwise. */
export function usableView(view: ChordView, song: ChordViewSong): ChordView {
  return chordViews(song).includes(view) ? view : 'chords';
}

/** A chord as the sheet shows it in `view` (see `ChordView`). Shapes are spelled for the key the fingers are in: C#m over a capo on 3 in Em, not Dbm. */
export function showChord(chord: string, view: ChordView, song: ChordViewSong): string {
  const v = usableView(view, song);
  if (v === 'shapes') return transposeChord(chord, -shapeOffset(song), keySpelling(transposeKey(song.key, -shapeOffset(song))));
  if (v === 'numbers') return chordNumber(chord, keyTonic(song.key)!);
  return chord;
}
