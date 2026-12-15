import { isChord, plainAccidentals, transposeChord } from './chords';

/**
 * How to finger a chord on a guitar in standard tuning, as data: a handful of open shapes, and the
 * E and A barre shapes moved up the neck for every other root. Only the kinds of chord below have
 * a diagram; for anything else `chordDiagram` says so and why, and never draws a guess. Every diagram
 * is checked against the chord's own notes (tests/core/chordShapes.test.ts).
 */

/** The strings' open notes as pitch classes (C is 0), lowest first: E A D G B E. */
export const OPEN_STRINGS = [4, 9, 2, 7, 11, 4];

export interface ChordDiagram {
  /** The fret held on each string, lowest string first: 0 is open, null is not played. */
  frets: (number | null)[];
  /** The lowest fret the diagram starts at: 1 for a shape near the nut, higher for one moved up the neck. */
  baseFret: number;
  /** The fret a finger lays across the strings, from the lowest string played to the highest; null when none does. */
  barre: number | null;
}

/** The kinds of chord with a diagram, by name, and the semitones above the root that make each. */
export const QUALITY_TONES = {
  major: [0, 4, 7],
  minor: [0, 3, 7],
  '7': [0, 4, 7, 10],
  maj7: [0, 4, 7, 11],
  m7: [0, 3, 7, 10],
  sus2: [0, 2, 7],
  sus4: [0, 5, 7],
  '6': [0, 4, 7, 9],
  m6: [0, 3, 7, 9],
  add9: [0, 2, 4, 7],
  dim: [0, 3, 6],
  dim7: [0, 3, 6, 9],
  m7b5: [0, 3, 6, 10],
  aug: [0, 4, 8],
} as const;

export type Quality = keyof typeof QUALITY_TONES;

const QUALITY_NAMES: Record<string, Quality> = {
  '': 'major', maj: 'major', M: 'major',
  m: 'minor', min: 'minor', '-': 'minor',
  '7': '7', dom7: '7',
  maj7: 'maj7', M7: 'maj7', 'Δ': 'maj7', 'Δ7': 'maj7',
  m7: 'm7', min7: 'm7', '-7': 'm7',
  sus2: 'sus2', sus4: 'sus4', sus: 'sus4',
  '6': '6', m6: 'm6', min6: 'm6',
  add9: 'add9',
  dim: 'dim', '°': 'dim', dim7: 'dim7', '°7': 'dim7',
  m7b5: 'm7b5', 'ø': 'm7b5', 'ø7': 'm7b5',
  aug: 'aug', '+': 'aug',
};

const NOTES: Record<string, number> = { C: 0, 'C#': 1, Db: 1, D: 2, 'D#': 3, Eb: 3, E: 4, F: 5, 'F#': 6, Gb: 6, G: 7, 'G#': 8, Ab: 8, A: 9, 'A#': 10, Bb: 10, B: 11 };

/** A shape as frets from its root fret: the E shape is rooted on the lowest string, the A shape on the next. X is not played. */
const X = null;
const E_SHAPES: Partial<Record<Quality, (number | null)[]>> = {
  major: [0, 2, 2, 1, 0, 0],
  minor: [0, 2, 2, 0, 0, 0],
  '7': [0, 2, 0, 1, 0, 0],
  maj7: [0, 2, 1, 1, 0, 0],
  m7: [0, 2, 0, 0, 0, 0],
  sus2: [0, 2, 4, 4, 0, 0],
  sus4: [0, 2, 2, 2, 0, 0],
  '6': [0, 2, 2, 1, 2, 0],
  m6: [0, 2, 2, 0, 2, 0],
  add9: [0, 2, 2, 1, 0, 2],
  dim7: [0, 1, 2, 0, 2, 0],
  aug: [0, 3, 2, 1, 1, 0],
};
const A_SHAPES: Partial<Record<Quality, (number | null)[]>> = {
  major: [X, 0, 2, 2, 2, 0],
  minor: [X, 0, 2, 2, 1, 0],
  '7': [X, 0, 2, 0, 2, 0],
  maj7: [X, 0, 2, 1, 2, 0],
  m7: [X, 0, 2, 0, 1, 0],
  sus2: [X, 0, 2, 2, 0, 0],
  sus4: [X, 0, 2, 2, 3, 0],
  '6': [X, 0, 2, 2, 2, 2],
  m6: [X, 0, 2, 2, 1, 2],
  add9: [X, 0, 2, 4, 2, 0],
  dim: [X, 0, 1, 2, 1, X],
  dim7: [X, 0, 1, 2, 1, 2],
  m7b5: [X, 0, 1, 0, 1, X],
  aug: [X, 0, 3, 2, 2, 1],
};

/** The open shapes people play instead of a barre, by root and kind of chord. */
const OPEN_BY_NAME: Record<string, (number | null)[]> = {
  'C:major': [X, 3, 2, 0, 1, 0],
  'C:7': [X, 3, 2, 3, 1, 0],
  'C:maj7': [X, 3, 2, 0, 0, 0],
  'C:add9': [X, 3, 2, 0, 3, 0],
  'D:major': [X, X, 0, 2, 3, 2],
  'D:minor': [X, X, 0, 2, 3, 1],
  'D:7': [X, X, 0, 2, 1, 2],
  'D:maj7': [X, X, 0, 2, 2, 2],
  'D:m7': [X, X, 0, 2, 1, 1],
  'D:sus2': [X, X, 0, 2, 3, 0],
  'D:sus4': [X, X, 0, 2, 3, 3],
  'F:maj7': [X, X, 3, 2, 1, 0],
  'G:major': [3, 2, 0, 0, 0, 3],
  'G:7': [3, 2, 0, 0, 0, 1],
  'G:maj7': [3, 2, 0, 0, 0, 2],
  'G:6': [3, 2, 0, 0, 0, 0],
};

/** The same, keyed by the root's pitch class and kind ("0:major" is C). */
const OPEN: Record<string, (number | null)[]> = Object.fromEntries(Object.entries(OPEN_BY_NAME).map(([key, shape]) => [`${NOTES[key.split(':')[0]]}:${key.split(':')[1]}`, shape]));

/** Open shapes for the slash chords played most, by chord as written (the bass is the lowest note sounded). */
const SLASH_BY_NAME: Record<string, (number | null)[]> = {
  'C/E': [0, 3, 2, 0, 1, 0],
  'C/G': [3, 3, 2, 0, 1, 0],
  'D/F#': [2, X, 0, 2, 3, 2],
  'D/A': [X, 0, 0, 2, 3, 2],
  'G/B': [X, 2, 0, 0, 0, 3],
  'G/D': [X, X, 0, 0, 0, 3],
  'A/C#': [X, 4, 2, 2, 2, X],
  'E/G#': [4, 2, 2, 1, 0, 0],
  'Am/G': [3, 0, 2, 2, 1, 0],
};

/** The same, keyed by root, kind and bass as pitch classes ("2:major/6" is D/F#). */
const SLASH: Record<string, (number | null)[]> = Object.fromEntries(
  Object.entries(SLASH_BY_NAME).map(([name, shape]) => {
    const [root, bass] = name.split('/');
    const m = /^([A-G][#b]?)(m?)$/.exec(root)!;
    return [`${NOTES[m[1]]}:${m[2] ? 'minor' : 'major'}/${NOTES[bass]}`, shape];
  }),
);

export interface ChordName {
  root: number;
  quality: Quality;
  /** The bass note when it isn't the root, as a pitch class. */
  bass: number | null;
}

/** What a chord can't be drawn for, in words that finish "No diagram yet for this chord: ...". */
export type NoDiagram = { chord: string; reason: string };

/** The chord read as a root and a kind, or the reason it has no diagram. */
export function chordName(chord: string): ChordName | NoDiagram {
  const text = plainAccidentals(chord.trim());
  if (!isChord(text)) return { chord, reason: 'it is not a chord Tinpan can read' };
  const m = /^([A-G][#b]?)(.*?)(?:\/([A-G][#b]?))?$/.exec(text);
  if (!m) return { chord, reason: 'it is not a chord Tinpan can read' };
  const quality = QUALITY_NAMES[m[2]];
  if (!quality) return { chord, reason: `the app has no shape for "${m[2]}" chords` };
  const bass = m[3] && NOTES[m[3]] !== NOTES[m[1]] ? NOTES[m[3]] : null;
  return { root: NOTES[m[1]], quality, bass };
}

function shapeAt(template: (number | null)[], fret: number): ChordDiagram {
  if (fret === 0) return { frets: template, baseFret: 1, barre: null };
  return { frets: template.map((f) => (f === null ? null : f + fret)), baseFret: fret, barre: fret };
}

/**
 * The diagram for a chord: an open shape when there is one, otherwise the E or A barre shape that sits
 * lowest on the neck. A chord the app has no diagram for comes back as `{ chord, reason }`.
 */
export function chordDiagram(chord: string): ChordDiagram | NoDiagram {
  const name = chordName(chord);
  if ('reason' in name) return name;
  if (name.bass !== null) {
    const slash = SLASH[`${name.root}:${name.quality}/${name.bass}`];
    return slash ? { frets: slash, baseFret: 1, barre: null } : { chord, reason: 'it has a different bass note' };
  }
  const open = OPEN[`${name.root}:${name.quality}`];
  if (open) return { frets: open, baseFret: 1, barre: null };
  const candidates: { fret: number; diagram: ChordDiagram }[] = [];
  const e = E_SHAPES[name.quality];
  const a = A_SHAPES[name.quality];
  if (e) candidates.push({ fret: (name.root - 4 + 12) % 12, diagram: shapeAt(e, (name.root - 4 + 12) % 12) });
  if (a) candidates.push({ fret: (name.root - 9 + 12) % 12, diagram: shapeAt(a, (name.root - 9 + 12) % 12) });
  if (candidates.length === 0) return { chord, reason: 'the app has no shape for it' };
  // Lowest on the neck; the E shape when they tie.
  candidates.sort((x, y) => x.fret - y.fret);
  return candidates[0].diagram;
}

export function hasDiagram(result: ChordDiagram | NoDiagram): result is ChordDiagram {
  return 'frets' in result;
}

/** The pitch classes a diagram sounds, lowest string first. */
export function soundedNotes(diagram: ChordDiagram): number[] {
  return diagram.frets.flatMap((f, i) => (f === null ? [] : [(OPEN_STRINGS[i] + f) % 12]));
}

/**
 * What to show for a chord tapped in a song: the diagram for the chord as written, and, when the song
 * has a capo, for the shape the fingers make with the capo on (`transposeChord` down by the capo's fret,
 * the same as the Capo shapes view). Frets in that diagram count from the capo.
 */
export function songChordDiagrams(chord: string, capo: number): { chord: string; diagram: ChordDiagram | NoDiagram; capo: { fret: number; shape: string; diagram: ChordDiagram | NoDiagram } | null } {
  const shape = capo > 0 ? transposeChord(chord, -capo) : null;
  return {
    chord,
    diagram: chordDiagram(chord),
    capo: shape !== null ? { fret: capo, shape, diagram: chordDiagram(shape) } : null,
  };
}
