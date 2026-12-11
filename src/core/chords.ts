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

function shiftNote(note: string, steps: number): string {
  const i = noteIndex(note);
  if (i < 0) return note;
  const j = (((i + steps) % 12) + 12) % 12;
  // Keep the spelling the writer used: a flat stays a flat.
  return (note.includes('b') ? FLATS : SHARPS)[j];
}

/** "F#m7/C#" up 2 is "G#m7/D#". Anything that isn't a chord comes back unchanged. */
export function transposeChord(chord: string, steps: number): string {
  if (!isChord(chord)) return chord;
  return chord.replace(/^([A-G][#b]?)(.*?)(?:\/([A-G][#b]?))?$/, (_all, root: string, rest: string, bass?: string) =>
    shiftNote(root, steps) + rest + (bass ? '/' + shiftNote(bass, steps) : ''),
  );
}

/** Moves every chord in the lyrics by `steps` semitones (negative is down). */
export function transposeLyrics(lyrics: string, steps: number): string {
  return lyrics.replace(/\[([^\]]*)\]/g, (whole, inner: string) => (isChord(inner) ? `[${transposeChord(inner.trim(), steps)}]` : whole));
}

/** The song's key moved too: "G" up 2 is "A", "F#m" down 1 is "Fm". Blank stays blank. */
export function transposeKey(key: string, steps: number): string {
  return key.trim() ? transposeChord(key.trim(), steps) : key;
}
