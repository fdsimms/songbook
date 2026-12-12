/**
 * Chords in lyrics, written the ChordPro way: in brackets right before the syllable they fall on,
 * "[G]Hello [C]there". A bracketed line that isn't a chord ("[Chorus]") is a section heading.
 * The lyrics are always stored as that plain text; these only read it for display.
 */

const CHORD = /^[A-G][#b]?(?:maj|min|m|M|dim|aug|sus|add|\+|°|ø)?\d*(?:(?:maj|sus|add|b|#|-|\+)\d+)*(?:\/[A-G][#b]?)?$/;

export function isChord(text: string): boolean {
  return CHORD.test(text.trim());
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

export function parseLine(line: string): Line {
  const trimmed = line.trim();
  if (!trimmed) return { kind: 'blank' };
  const heading = /^\[([^\]]+)\]$/.exec(trimmed);
  if (heading && !isChord(heading[1])) return { kind: 'section', name: heading[1].trim() };
  const segments: Segment[] = [];
  let chord: string | null = null;
  let text = '';
  const re = /\[([^\]]*)\]/g;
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

/** The lyrics with chord marks taken out (section headings stay). */
export function stripChords(lyrics: string): string {
  return lyrics.replace(/\[([^\]]*)\]/g, (whole, inner: string) => (isChord(inner) ? '' : whole));
}

/** The first line with words in it, chords out, skipping section headings. */
export function firstLyricLine(lyrics: string): string {
  return lyricTextLines(lyrics)[0] ?? '';
}

/** Every sung line of the lyrics with its chords taken out: no blank lines, no section names. */
export function lyricTextLines(lyrics: string): string[] {
  const out: string[] = [];
  for (const raw of lyrics.split('\n')) {
    const line = parseLine(raw);
    if (line.kind !== 'lyric') continue;
    const words = line.segments.map((s) => s.text).join('').replace(/\s+/g, ' ').trim();
    if (words) out.push(words);
  }
  return out;
}

const SHARPS = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
const FLATS = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B'];

function noteIndex(note: string): number {
  const i = SHARPS.indexOf(note);
  return i >= 0 ? i : FLATS.indexOf(note);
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
  return chord.replace(/^([A-G][#b]?)(.*?)(?:\/([A-G][#b]?))?$/, (_all, root: string, rest: string, bass?: string) =>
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
  return lyrics.replace(/\[([^\]]*)\]/g, (whole, inner: string) => (isChord(inner) ? `[${transposeChord(inner.trim(), steps, spelling)}]` : whole));
}

// Each key by its tonic (C is 0) as it's usually written: Db and Ab, not C# and G#; F# but Ebm.
const MAJOR_KEYS = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B'];
const MINOR_KEYS = ['C', 'C#', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'G#', 'A', 'Bb', 'B'];
const FLAT_MAJORS = new Set(['F', 'Bb', 'Eb', 'Ab', 'Db', 'Gb']);
const FLAT_MINORS = new Set(['D', 'G', 'C', 'F', 'Bb', 'Eb']);

/** Whether `key` is a minor one: "Am", "F#m", "A minor". */
export function isMinorKey(key: string): boolean {
  return /^[A-G][#b]?m(?!aj)/.test(key.trim());
}

/** Whether the key is written with sharps or flats: G and E with sharps, F and Bb with flats; null for C, Am or no key. */
export function keySpelling(key: string): Spelling | null {
  const m = /^([A-G][#b]?)/.exec(key.trim());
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
  const k = key.trim();
  if (!k) return key;
  const moved = transposeChord(k, steps);
  const tonic = keyTonic(moved);
  if (tonic === null) return moved;
  return moved.replace(/^[A-G][#b]?/, (isMinorKey(moved) ? MINOR_KEYS : MAJOR_KEYS)[tonic]);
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
  const m = /^([A-G][#b]?)/.exec(key.trim());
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
  return chord.replace(/^([A-G][#b]?)(.*?)(?:\/([A-G][#b]?))?$/, (_all, root: string, rest: string, bass?: string) =>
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
