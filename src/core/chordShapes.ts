import { chordParts, transposeChord } from './chords';
import { STANDARD_TUNING, uniformShift, type Tuning } from './tuning';

/**
 * How to finger a chord on a guitar, as data. In standard tuning: a handful of open shapes, and the
 * E and A barre shapes moved up the neck for every other root. A tuning that moves every string the same
 * amount (a half step down) plays those same shapes for the chord moved by that much. Any other tuning
 * (Drop D, DADGAD, one set string by string), and a chord those shapes don't cover in any tuning (a slash
 * chord, a 9th), has its fingering found by `searchedDiagram`. Only the
 * kinds of chord below have a diagram; for anything else `chordDiagram` says so and why, and never
 * draws a guess. Every diagram is checked against the chord's own notes (tests/core/chordShapes.test.ts).
 */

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
  '5': [0, 7],
  '9': [0, 4, 7, 10, 2],
  m9: [0, 3, 7, 10, 2],
  maj9: [0, 4, 7, 11, 2],
  '7sus4': [0, 5, 7, 10],
  '6/9': [0, 4, 7, 9, 2],
  '7b9': [0, 4, 7, 10, 1],
  '7#9': [0, 4, 7, 10, 3],
} as const;

export type Quality = keyof typeof QUALITY_TONES;

const QUALITY_NAMES: Record<string, Quality> = {
  '': 'major', maj: 'major', Maj: 'major', ma: 'major', M: 'major',
  m: 'minor', min: 'minor', mi: 'minor', '-': 'minor',
  '7': '7', dom7: '7',
  maj7: 'maj7', Maj7: 'maj7', ma7: 'maj7', M7: 'maj7', 'Δ': 'maj7', 'Δ7': 'maj7',
  m7: 'm7', min7: 'm7', mi7: 'm7', '-7': 'm7',
  sus2: 'sus2', sus4: 'sus4', sus: 'sus4',
  '6': '6', m6: 'm6', min6: 'm6', mi6: 'm6',
  add9: 'add9', add2: 'add9',
  dim: 'dim', '°': 'dim', dim7: 'dim7', '°7': 'dim7',
  m7b5: 'm7b5', mi7b5: 'm7b5', 'm7-5': 'm7b5', 'ø': 'm7b5', 'ø7': 'm7b5',
  aug: 'aug', '+': 'aug',
  '5': '5',
  '9': '9',
  m9: 'm9', min9: 'm9', mi9: 'm9', '-9': 'm9',
  maj9: 'maj9', Maj9: 'maj9', ma9: 'maj9', M9: 'maj9', 'Δ9': 'maj9',
  '7sus4': '7sus4', '7sus': '7sus4',
  '6/9': '6/9', '69': '6/9',
  '7b9': '7b9', '7(b9)': '7b9',
  '7#9': '7#9', '7(#9)': '7#9',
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
  const parts = chordParts(chord);
  if (!parts || NOTES[parts.root] === undefined) return { chord, reason: 'it is not a chord Tinpan can read' };
  const quality = QUALITY_NAMES[parts.suffix];
  if (!quality) return { chord, reason: `the app has no shape for "${parts.suffix}" chords` };
  const bass = parts.bass && NOTES[parts.bass] !== undefined && NOTES[parts.bass] !== NOTES[parts.root] ? NOTES[parts.bass] : null;
  return { root: NOTES[parts.root], quality, bass };
}

function shapeAt(template: (number | null)[], fret: number): ChordDiagram {
  if (fret === 0) return { frets: template, baseFret: 1, barre: null };
  return { frets: template.map((f) => (f === null ? null : f + fret)), baseFret: fret, barre: fret };
}

/** The standard-tuning diagram: an open shape when there is one, otherwise the E or A barre shape that sits lowest on the neck. */
function standardDiagram(chord: string): ChordDiagram | NoDiagram {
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

const searched = new Map<string, ChordDiagram | null>();

/**
 * A fingering for a chord in a tuning the shapes above don't fit, found by looking at every way to
 * hold the strings within four frets: each string sounds a note of the chord or is left out, every note
 * of the chord but its fifth is there, the lowest string sounded plays the root (or the slash chord's
 * bass), four strings at least ring, and four fingers are enough (a barre is one). The easiest wins:
 * fewest fingers and muted strings, lowest on the neck. Strings are read lowest first, as they are in
 * every tuning the app offers. Null when no fingering fits.
 */
function searchedDiagram(name: ChordName, tuning: Tuning): ChordDiagram | null {
  const key = `${tuning.join(',')}|${name.root}|${name.quality}|${name.bass}`;
  const cached = searched.get(key);
  if (cached !== undefined) return cached;
  const tones = QUALITY_TONES[name.quality].map((t) => (name.root + t) % 12);
  const bassNote = name.bass ?? name.root;
  const allowed = new Set([...tones, bassNote]);
  // A fifth may be left out, which is what keeps a big shape playable; every other note of the chord is
  // needed. A power chord is its root and fifth, so it keeps both.
  const required = new Set([...tones.filter((_, i) => tones.length === 2 || QUALITY_TONES[name.quality][i] !== 7), bassNote]);
  const best: { diagram: ChordDiagram | null; score: number } = { diagram: null, score: Infinity };

  for (let base = 1; base <= 9; base++) {
    // The first window reaches the nut, so it has open strings; a higher one is played with fretted strings only.
    const low = base === 1 ? 0 : base;
    const options = tuning.map((open) => {
      const frets: (number | null)[] = [null];
      for (let f = low; f <= base + 3 && f <= 12; f++) if (allowed.has((open + f) % 12)) frets.push(f);
      return frets;
    });
    const frets: (number | null)[] = [];
    const visit = (i: number): void => {
      if (i < tuning.length) {
        for (const f of options[i]) {
          frets[i] = f;
          visit(i + 1);
        }
        return;
      }
      const played = frets.flatMap((f, s) => (f === null ? [] : [s]));
      if (played.length < 4) return;
      const notes = played.map((s) => (tuning[s] + frets[s]!) % 12);
      if (notes[0] !== bassNote || ![...required].every((n) => notes.includes(n))) return;
      const fretted = played.filter((s) => frets[s]! > 0);
      const lowest = Math.min(...fretted.map((s) => frets[s]!));
      // A higher window starts at its lowest held fret, so each shape is found once.
      if (base > 1 && lowest !== base) return;
      const atLowest = fretted.filter((s) => frets[s] === lowest);
      // The bar is drawn from the lowest string played to the highest, so it needs no open string under it and the top string held.
      const canBar = atLowest.length >= 2 && played.every((s) => frets[s]! >= lowest) && frets[tuning.length - 1] !== null;
      const barre = canBar ? lowest : null;
      const fingers = barre !== null ? 1 + fretted.filter((s) => frets[s]! > lowest).length : fretted.length;
      if (fingers > 4) return;
      const interiorMutes = played[played.length - 1] - played[0] + 1 - played.length;
      const opens = played.length - fretted.length;
      const score = fingers * 2 + interiorMutes * 6 + (tuning.length - played.length) * 1.5 + (base - 1) * 1.2 + Math.max(...fretted.map((s) => frets[s]!), 0) * 0.4 - opens * 0.5;
      if (score < best.score) {
        best.score = score;
        best.diagram = { frets: [...frets], baseFret: base, barre };
      }
    };
    visit(0);
  }
  searched.set(key, best.diagram);
  return best.diagram;
}

/**
 * The diagram for a chord in a tuning. Standard tuning has its own shapes, a tuning with every string
 * moved the same amount uses them for the chord moved the other way (when they have it), and anything
 * else is searched: another tuning, and a chord the shapes don't have (a slash chord, a 9th) in any.
 * A chord the app has no diagram for comes back as `{ chord, reason }`.
 */
export function chordDiagram(chord: string, tuning: Tuning): ChordDiagram | NoDiagram {
  const shift = uniformShift(tuning);
  if (shift !== null) {
    // Strings a half step lower sound a half step lower for the same frets, so the chord a half step higher is held.
    const moved = standardDiagram(shift === 0 ? chord : transposeChord(chord, -shift));
    if (hasDiagram(moved)) return moved;
  }
  const name = chordName(chord);
  if ('reason' in name) return name;
  const found = searchedDiagram(name, tuning);
  return found ?? { chord, reason: shift === 0 ? 'no fingering of it fits in four frets' : 'no fingering of it fits this tuning' };
}

export function hasDiagram(result: ChordDiagram | NoDiagram): result is ChordDiagram {
  return 'frets' in result;
}

/** The pitch classes a diagram sounds in a tuning, lowest string first. */
export function soundedNotes(diagram: ChordDiagram, tuning: Tuning): number[] {
  return diagram.frets.flatMap((f, i) => (f === null ? [] : [(tuning[i] + f) % 12]));
}

/**
 * What to show for a chord tapped in a song: the diagram for the chord as written, and, when the song
 * has a capo or a tuning with every string moved the same way (a half step down), for the shape the
 * fingers make (the same shape the Capo shapes view names, `shapeOffset`). Frets in that diagram count
 * from the capo. A shape in a tuning moved as a whole is the standard fingering of that shape: a half
 * step down with a capo on 2, a sounding E is held as an Eb shape, drawn as Eb is in standard tuning. In
 * a tuning with strings moved by different amounts (Drop D), the shape is fingered in that tuning.
 * `capo.fret` is 0 for a tuning moved as a whole with no capo.
 */
export function songChordDiagrams(chord: string, capo: number, tuning: Tuning): { chord: string; diagram: ChordDiagram | NoDiagram; capo: { fret: number; shape: string; diagram: ChordDiagram | NoDiagram } | null } {
  const shift = uniformShift(tuning);
  const shape = capo > 0 || (shift ?? 0) !== 0 ? transposeChord(chord, -(capo + (shift ?? 0))) : null;
  return {
    chord,
    diagram: chordDiagram(chord, tuning),
    capo: shape !== null ? { fret: capo, shape, diagram: chordDiagram(shape, shift === null ? tuning : STANDARD_TUNING) } : null,
  };
}
