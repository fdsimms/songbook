/**
 * Chords in lyrics, written the ChordPro way: in brackets right before the syllable they fall on,
 * "[G]Hello [C]there". A bracketed line that isn't a chord ("[Chorus]"), or one letter alone in lyrics that letter their sections ("[A]", "[B]"), is a section heading.
 * The lyrics are always stored as that plain text; these only read it for display.
 */

// One alteration or added note: "b9", "#11", "add9", "sus4", "maj7".
const EXTRA = '(?:maj|sus|add|b|#|-|\\+)\\d+';
// A root, what kind of chord, its number ("7", or "6/9"), alterations loose or in brackets ("7b9",
// "7(b9)", "7(b9,#11)"), and a bass note.
const CHORD = new RegExp(`^[A-G][#b]?(?:maj|min|m|M|dim|aug|sus|add|\\+|°|ø)?(?:6\\/9|\\d*)(?:${EXTRA}|\\(${EXTRA}(?:,\\s?${EXTRA})*\\))*(?:\\/[A-G][#b]?)?$`);

/**
 * A chord or key with "♭" and "♯" written as "b" and "#", which is how every function here reads one.
 * A phone's keyboard offers the real signs, and a chord typed with one is still a chord.
 */
export function plainAccidentals(text: string): string {
  return text.replace(/♭/g, 'b').replace(/♯/g, '#');
}

/**
 * The reverse, for display only: a note or key with "b" and "#" written as "♭" and "♯" ("Bbm" as "B♭m",
 * "F# minor" as "F♯ minor"). Only a note letter A to G followed by the sign counts, and not when more
 * letters follow it but "m" ("Abstract" stays), so it is safe on a sentence that names a key. What is
 * stored and typed stays plain: this is never written back, and `plainAccidentals` undoes it.
 */
export function prettyAccidentals(text: string): string {
  return text.replace(/\b([A-G])([#b])(?=$|[^A-Za-z]|[mM])/g, (_, letter: string, sign: string) => letter + (sign === 'b' ? '♭' : '♯'));
}

export function isChord(text: string): boolean {
  return CHORD.test(plainAccidentals(text.trim()));
}

/**
 * Every "[...]" in a line or in the lyrics, its inside captured. A bracket never holds another bracket
 * or runs past the end of its line: an unclosed "[G" used to reach to the next chord's "]" and take
 * that chord with it, so neither was read as one.
 */
function brackets(): RegExp {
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

/** The lyrics with each chord mark replaced by what `to` makes of it, lettered section headings left alone. */
function replaceChords(lyrics: string, to: (inner: string) => string): string {
  const lettered = letteredSections(lyrics);
  return lyrics
    .split('\n')
    .map((line) => (lettered && LETTER_HEADING.test(line) ? line : line.replace(brackets(), (whole, inner: string) => (isChord(inner) ? to(inner) : whole))))
    .join('\n');
}

export interface Segment {
  /** The chord over the start of `text`, or null for words before the first chord. */
  chord: string | null;
  text: string;
}

export type Line =
  | { kind: 'section'; name: string }
  | { kind: 'lyric'; segments: Segment[] }
  | { kind: 'blank' };

/**
 * One line of the lyrics. `lettered` is whether these lyrics letter their sections
 * (`letteredSections`), which decides what a lone "[A]" is.
 */
export function parseLine(line: string, lettered: boolean): Line {
  const trimmed = line.trim();
  if (!trimmed) return { kind: 'blank' };
  const heading = /^\[([^\]]+)\]$/.exec(trimmed);
  if (heading && (!isChord(heading[1]) || (lettered && LETTER_HEADING.test(trimmed)))) return { kind: 'section', name: heading[1].trim() };
  const segments: Segment[] = [];
  let chord: string | null = null;
  let text = '';
  const re = brackets();
  let last = 0;
  for (let m = re.exec(line); m; m = re.exec(line)) {
    if (!isChord(m[1])) continue;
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
    return line.kind === 'lyric' && line.segments.some((s) => s.chord !== null);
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
  // In a key with sharps or flats, the key's; otherwise the spelling the writer used (a flat stays a flat).
  return ((spelling ?? (note.includes('b') ? 'b' : '#')) === 'b' ? FLATS : SHARPS)[j];
}

/**
 * "F#m7/C#" up 2 is "G#m7/D#". Anything that isn't a chord comes back unchanged. With a `spelling`
 * (the key's, `keySpelling`), every note off the white keys is written that way.
 */
export function transposeChord(chord: string, steps: number, spelling: Spelling | null = null): string {
  if (!isChord(chord)) return chord;
  return plainAccidentals(chord).replace(/^([A-G][#b]?)(.*?)(?:\/([A-G][#b]?))?$/, (_all, root: string, rest: string, bass?: string) =>
    shiftNote(root, steps, spelling) + rest + (bass ? '/' + shiftNote(bass, steps, spelling) : ''),
  );
}

/**
 * Moves every chord in the lyrics by `steps` semitones (negative is down), spelled the way `toKey`
 * (the song's key once moved, `transposeKey`) is written: in Ab, Bbm and Eb rather than A#m and D#.
 * With no key, or one with no sharps or flats, each chord keeps the spelling it was written with.
 */
export function transposeLyrics(lyrics: string, steps: number, toKey: string): string {
  const spelling = keySpelling(toKey);
  return replaceChords(lyrics, (inner) => `[${transposeChord(inner.trim(), steps, spelling)}]`);
}

// Each key by its tonic (C is 0) as it's usually written: Db and Ab, not C# and G#; F# but Ebm.
const MAJOR_KEYS = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B'];
const MINOR_KEYS = ['C', 'C#', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'G#', 'A', 'Bb', 'B'];
const FLAT_MAJORS = new Set(['F', 'Bb', 'Eb', 'Ab', 'Db', 'Gb', 'Cb']);
const FLAT_MINORS = new Set(['D', 'G', 'C', 'F', 'Bb', 'Eb']);

/**
 * A key as people write one: its tonic, then nothing, "m", "min", "minor", "maj" or "major", with or
 * without a space ("Am", "A minor", "G major"). `mark` is that second part exactly as written.
 */
const KEY = /^([A-G][#b]?)(\s*(?:m|M|[Mm]in(?:or)?|MIN(?:OR)?|[Mm]aj(?:or)?|MAJ(?:OR)?))?$/;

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
 * "Bbmin" and "A minor" all do. Anything else ("F#m7", "Dorian", blank) is null, and the picker shows
 * it as written and leaves it alone until something is picked.
 */
export function keyChoice(key: string): { tonic: number; minor: boolean } | null {
  const k = plainAccidentals(key.trim());
  const m = KEY.exec(k);
  if (!m) return null;
  const tonic = noteIndex(m[1]);
  return tonic < 0 ? null : { tonic, minor: isMinorKey(k) };
}

/** Whether `key` is a minor one: "Am", "F#m", "Bbmin", "A minor". A capital M alone ("AM") is major. */
export function isMinorKey(key: string): boolean {
  const mark = plainAccidentals(key.trim()).replace(/^[A-G][#b]?\s*/, '');
  return /^m(?!aj)/.test(mark) || /^min/i.test(mark);
}

/** Whether the key is written with sharps or flats: G and E with sharps, F and Bb with flats; null for C, Am or no key. */
export function keySpelling(key: string): Spelling | null {
  const m = /^([A-G][#b]?)/.exec(plainAccidentals(key.trim()));
  if (!m) return null;
  const root = m[1];
  if (root === 'C' && !isMinorKey(key)) return null;
  if (root === 'A' && isMinorKey(key)) return null;
  return (isMinorKey(key) ? FLAT_MINORS : FLAT_MAJORS).has(root) ? 'b' : '#';
}

/**
 * The song's key moved too, written the usual way for its tonic: "G" up 2 is "A", up 1 is "Ab" (not
 * "G#"), "F#m" down 1 is "Fm". Blank stays blank.
 */
export function transposeKey(key: string, steps: number): string {
  const k = plainAccidentals(key.trim());
  if (!k) return key;
  // Written out ("G major", "A minor"): the tonic moves and the rest stays as it was typed.
  const written = KEY.exec(k);
  if (written) return (isMinorKey(k) ? MINOR_KEYS : MAJOR_KEYS)[(((noteIndex(written[1]) + steps) % 12) + 12) % 12] + (written[2] ?? '');
  const moved = transposeChord(k, steps);
  const tonic = keyTonic(moved);
  if (tonic === null) return moved;
  return moved.replace(/^[A-G][#b]?/, (isMinorKey(moved) ? MINOR_KEYS : MAJOR_KEYS)[tonic]);
}

// ==== Chord buttons ====

/** What the editor offers when the song has no key and no chords yet. */
const STARTER_CHORDS = ['C', 'G', 'Am', 'F', 'D', 'Em'];

// The seven chords of a key by their step in semitones from the tonic, and each one's kind.
const MAJOR_SCALE_CHORDS: [number, string][] = [[0, ''], [2, 'm'], [4, 'm'], [5, ''], [7, ''], [9, 'm'], [11, 'dim']];
const MINOR_SCALE_CHORDS: [number, string][] = [[0, 'm'], [2, 'dim'], [3, ''], [5, 'm'], [7, 'm'], [8, ''], [10, '']];

/** The seven chords of the song's key (G: G, Am, Bm, C, D, Em, F#dim), spelled the way the key is; empty when the key isn't set or can't be read. */
export function keyChords(key: string): string[] {
  const tonic = keyTonic(key);
  if (tonic === null) return [];
  const spelling = keySpelling(key) ?? '#';
  return (isMinorKey(key) ? MINOR_SCALE_CHORDS : MAJOR_SCALE_CHORDS).map(([step, kind]) => shiftNote('C', tonic + step, spelling) + kind);
}

/** The chords written in the lyrics, most used first (the first written wins a tie), each once. */
export function usedChords(lyrics: string): string[] {
  const lettered = letteredSections(lyrics);
  const counts = new Map<string, number>();
  for (const raw of lyrics.split('\n')) {
    const line = parseLine(raw, lettered);
    if (line.kind !== 'lyric') continue;
    for (const seg of line.segments) if (seg.chord) counts.set(seg.chord, (counts.get(seg.chord) ?? 0) + 1);
  }
  return [...counts.keys()].sort((a, b) => counts.get(b)! - counts.get(a)!);
}

/**
 * The chords the editor puts on a button: the key's seven, then up to six others the song already
 * uses (a borrowed Bb is one tap the second time). With no key, the song's own chords come first,
 * and a song with neither gets a few common ones.
 */
export function offeredChords(key: string, lyrics: string): { inKey: string[]; others: string[] } {
  const used = usedChords(lyrics);
  const inKey = keyChords(key);
  if (inKey.length === 0) return { inKey: used.length > 0 ? used.slice(0, 8) : STARTER_CHORDS, others: [] };
  return { inKey, others: used.filter((c) => !inKey.includes(c)).slice(0, 6) };
}

/** The notes the "More" picker offers as a chord's root, spelled the way the key is (C to B, flats when the key has none). */
export function chordRoots(key: string): string[] {
  const spelling = keySpelling(key) ?? 'b';
  return [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11].map((i) => shiftNote('C', i, spelling));
}

/** The kinds of chord the "More" picker offers after a root, as they follow it ("m7" makes Em7). */
export const CHORD_KINDS = ['', 'm', '7', 'maj7', 'm7', 'sus4', 'dim', 'aug'];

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
 * shape), and `numbers` shows each as its step in the key, Nashville style (in G, C is 4 and Em is 6m).
 */
export type ChordView = 'chords' | 'shapes' | 'numbers';

/** The capo's fret: 0 for none, at most 11. */
export function capoOf(capo: number | undefined): number {
  return capo && Number.isFinite(capo) ? Math.max(0, Math.min(11, Math.round(capo))) : 0;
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
  if (!isChord(chord)) return chord;
  return plainAccidentals(chord).replace(/^([A-G][#b]?)(.*?)(?:\/([A-G][#b]?))?$/, (_all, root: string, rest: string, bass?: string) =>
    degreeOf(root, tonic) + rest + (bass ? '/' + degreeOf(bass, tonic) : ''),
  );
}

/** The views that make sense for a song: shapes only with a capo, numbers only with a key. */
export function chordViews(song: { key: string; capo?: number }): ChordView[] {
  return ['chords', ...(capoOf(song.capo) > 0 ? (['shapes'] as const) : []), ...(keyTonic(song.key) !== null ? (['numbers'] as const) : [])];
}

/** The view to use: the one asked for when it makes sense for this song, the chords as written otherwise. */
export function usableView(view: ChordView, song: { key: string; capo?: number }): ChordView {
  return chordViews(song).includes(view) ? view : 'chords';
}

/** A chord as the sheet shows it in `view` (see `ChordView`). */
export function showChord(chord: string, view: ChordView, song: { key: string; capo?: number }): string {
  const v = usableView(view, song);
  if (v === 'shapes') return transposeChord(chord, -capoOf(song.capo));
  if (v === 'numbers') return chordNumber(chord, keyTonic(song.key)!);
  return chord;
}
