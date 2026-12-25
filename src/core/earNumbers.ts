import { askedSound, chordNumberLabel, keyName, parseChordNumber, resolutionText, semitonesOf, stepsOf, tonicMidi, USUAL_OUTSIDE, type EarMode, type Quality, type Scale, type Sound } from './ear';
import { bassOf, COLUMNS, isFlat, numberOf } from './earStairs';
import { DEGREES } from './chords';
import type { EarHintId, Hint, HintId } from './hints';
import { spokenChord } from './spoken';

/**
 * What ear training's numbers mean, in words: which note or chord "b3" is in this key, the notes shown the first
 * time they come up, and what "What the numbers mean" lists (src/ui/ear/NumbersHelp.tsx draws it).
 */

const LETTERS = ['C', 'D', 'E', 'F', 'G', 'A', 'B'];
const NATURALS = [0, 2, 4, 5, 7, 9, 11];
/** What's written after a chord's letter. The three plain kinds as a word, since "C" alone doesn't say it's major; "dim" short, which fits beside another chord on the narrowest phone. */
const KIND: Record<Quality, string> = { major: ' major', minor: ' minor', dim: ' dim', seven: '7', maj7: 'maj7', m7: 'm7', sus4: 'sus4', sus2: 'sus2' };

/**
 * The note `semitones` above the tonic, by the letter its number has in the key: b3 in G is Bb, not A#, though G is
 * written with sharps (`keySpelling`, src/core/chords.ts). A note that's a plain letter is always written as one: b6 in Eb is B, not Cb.
 */
function noteName(tonic: number, scale: Scale, label: string): string {
  const pc = (((tonic + semitonesOf(label)) % 12) + 12) % 12;
  const plain = NATURALS.indexOf(pc);
  if (plain >= 0) return LETTERS[plain];
  const letter = (LETTERS.indexOf(keyName(tonic, scale)[0]) + numberOf(label) - 1) % 7;
  return LETTERS[letter] + ((pc - NATURALS[letter] + 12) % 12 === 1 ? '#' : 'b');
}

/** A number as the note or chord it is in this key: in A, "b3" is "C" as a note and "C major" as a chord, "5⁷" is "E7", and "1/3" is "A/C#". */
export function numberName(mode: EarMode, label: string, tonic: number, scale: Scale): string {
  if (mode === 'notes') return noteName(tonic, scale, label);
  const chord = parseChordNumber(label);
  if (!chord) return label;
  const root = noteName(tonic, scale, DEGREES[chord.root]);
  if (chord.bass === chord.root) return root + KIND[chord.quality];
  // As it's written on a chart, where the slash leaves no room for a word.
  const kind = chord.quality === 'major' ? '' : chord.quality === 'minor' ? 'm' : KIND[chord.quality].trim();
  return `${root}${kind}/${noteName(tonic, scale, DEGREES[chord.bass])}`;
}

/** `numberName` as VoiceOver should say it: "C sharp minor", "A over C sharp". */
export function spokenName(name: string): string {
  const [chord, ...kind] = name.split(' ');
  return [spokenChord(chord), ...kind.map((k) => (k === 'dim' ? 'diminished' : k))].join(' ');
}

/** What a kind of chord does to the plain one: a note added, or one in place of its middle note, as semitones above the root. */
const CHANGES: Partial<Record<Quality, { from: Quality; adds: number; insteadOf?: number }>> = {
  seven: { from: 'major', adds: 10 },
  maj7: { from: 'major', adds: 11 },
  m7: { from: 'minor', adds: 10 },
  sus4: { from: 'major', adds: 5, insteadOf: 4 },
  sus2: { from: 'major', adds: 2, insteadOf: 4 },
};

/**
 * What's different about a number that isn't one of the key's own plain chords or notes, in the words its step says it in
 * (`EarStep.detail`): which note an inversion has at the bottom, what a 7th or a sus chord changes, how far down a flat is, or
 * a chord on the key's own note of the other kind. Null for the rest.
 */
export function numberNote(mode: EarMode, scale: Scale, label: string): string | null {
  const chord = mode === 'chords' ? parseChordNumber(label) : null;
  if (chord && bassOf(label)) return `${chordNumberLabel({ ...chord, bass: chord.root })} with ${bassOf(label)} at the bottom`;
  const change = chord ? CHANGES[chord.quality] : undefined;
  if (chord && change) {
    const degree = (above: number) => DEGREES[(chord.root + above) % 12];
    const plain = chordNumberLabel({ ...chord, quality: change.from });
    return change.insteadOf === undefined ? `${plain} with a ${degree(change.adds)} added` : `${plain} with ${degree(change.adds)} in place of ${degree(change.insteadOf)}`;
  }
  if (isFlat(label)) return `A half step below ${numberOf(label)}`;
  return chord && !COLUMNS.chords[scale].includes(label) ? `The ${numberOf(label)} chord, but${KIND[chord.quality]}` : null;
}

/** The same under a chord just answered, where a flat's "b" is said in words too: "Flat 3: a half step below 3." */
export function answerNote(scale: Scale, label: string): string | undefined {
  const note = numberNote('chords', scale, label);
  if (!note) return undefined;
  return note.startsWith('A half step') ? `Flat ${numberOf(label)}: a${note.slice(1)}.` : `${note}.`;
}

/** The lines beside Play or the answer, at the top of a question (`DrillHead`, src/ui/ear/parts.tsx). */
export interface HeadWords {
  over: string;
  title: string;
  under?: string;
}

interface InKey {
  mode: EarMode;
  tonic: number;
  scale: Scale;
}

/** What's said once a question is answered: what `label` is in this key, how it went (`cheer`, or what was picked instead, `wrong`) and more about it. */
export function answerWords({ mode, tonic, scale }: InKey, label: string, wrong: string | null, cheer: string): HeadWords {
  return {
    over: `In ${keyName(tonic, scale)}, ${label} is ${numberName(mode, label, tonic, scale)}`,
    title: wrong === null ? cheer : `That was ${label}. You picked ${wrong}.`,
    under: mode === 'notes' ? resolutionText(label, scale) : answerNote(scale, label),
  };
}

const longest = (texts: readonly string[]) => texts.reduce((a, b) => (b.length > a.length ? b : a), '');

/** The longest of each line over every answer in `choices`, never the one asked for: a head made to fit the answer would give it away. */
export function headRoom(key: InKey, choices: readonly string[]): HeadWords {
  const every = choices.map((label) => answerWords(key, label, longest(choices), ''));
  return { over: longest(every.map((w) => w.over)), title: longest(every.map((w) => w.title)), under: longest(every.map((w) => w.under ?? '')) };
}

/** One number alone, as a question that asked it would play it. */
export function numberSound(mode: EarMode, label: string, tonic: number, scale: Scale): Sound {
  return askedSound({ mode, step: 0, tonic, scale, answer: [label], midis: mode === 'notes' ? [tonicMidi(tonic) + semitonesOf(label)] : [], context: -1 });
}

// ==== What the numbers mean ====

export interface NumbersHelp {
  intro: string;
  /** What a mark on a number means, each beside a number that has it. */
  marks: { label: string; text: string }[];
  inKey: readonly string[];
  /** The rest under their headings, each explained by `numberNote`. */
  others: { name: string; labels: readonly string[] }[];
  /** What else this way of writing them is called, for looking it up. */
  footer: string;
}

const IN_MINOR = ' A minor key has b3, b6 and b7 in place of 3, 6 and 7.';
const OUTSIDE = 'Outside the key';
const EVERY_KEY = ' The numbers work the same way in every key.';

/** What kind of chord a number is, null for an inversion of any. */
const kindOf = (label: string) => (bassOf(label) ? null : (parseChordNumber(label)?.quality ?? null));

/** The kinds of chord that come up later, under the headings their steps have, and what's new in how they're written. */
const LATER: { name: string; has: (label: string) => boolean; mark: { label: string; text: string } }[] = [
  { name: 'Inversions', has: (l) => !!bassOf(l), mark: { label: '1/3', text: 'The number after / is the note at the bottom.' } },
  { name: '7ths', has: (l) => ['seven', 'maj7', 'm7'].includes(kindOf(l) ?? ''), mark: { label: '5⁷', text: 'A 7 or maj7 after the number adds a fourth note.' } },
  { name: 'Sus chords', has: (l) => ['sus4', 'sus2'].includes(kindOf(l) ?? ''), mark: { label: '5sus4', text: 'sus swaps the middle note for another.' } },
];

/** Every answer the steps have asked for by `step`, in its kind of key. */
export function answersReached(mode: EarMode, step: number): string[] {
  const steps = stepsOf(mode);
  return [...new Set(steps.slice(0, step + 1).flatMap((s) => (s.scale === steps[step].scale ? s.choices : [])))];
}

/**
 * What "What the numbers mean" lists. The key's own and the usual ones from outside it are always there; inversions, 7ths, sus
 * chords and anything else only when they're among `asked`, so someone new to this isn't met with all of it at once.
 */
export function numbersHelp(mode: EarMode, scale: Scale, asked: readonly string[]): NumbersHelp {
  const minor = scale === 'minor';
  const inKey = COLUMNS[mode][scale];
  const flat = { label: 'b3', text: 'b means flat: a half step lower.' };
  if (mode === 'notes') {
    const outside = minor ? [] : DEGREES.filter((d) => !inKey.includes(d));
    return {
      intro: `Each number is a note. 1 is the key's home note, and the others count up the scale from it.${minor ? IN_MINOR : ''}${EVERY_KEY}`,
      marks: [flat],
      inKey,
      others: outside.length ? [{ name: OUTSIDE, labels: outside }] : [],
      footer: 'Music theory calls these numbers scale degrees.',
    };
  }
  const usual = USUAL_OUTSIDE[scale];
  const more = [...new Set(asked)].filter((l) => !inKey.includes(l) && !usual.includes(l));
  const later = LATER.map((k) => ({ ...k, labels: more.filter(k.has) })).filter((k) => k.labels.length > 0);
  return {
    intro: `Each number is a chord. ${inKey[0]} is the key's home chord, and the others count up the scale from it.${minor ? IN_MINOR : ''}${EVERY_KEY}`,
    marks: [
      { label: minor ? '5' : '4', text: 'A number alone is a major chord.' },
      { label: minor ? '4m' : '6m', text: 'm means minor.' },
      flat,
      { label: minor ? '2dim' : '7dim', text: 'dim means diminished.' },
      ...later.map((k) => k.mark),
    ],
    inKey,
    others: [{ name: OUTSIDE, labels: [...usual, ...more.filter((l) => !LATER.some((k) => k.has(l)))] }, ...later.map(({ name, labels }) => ({ name, labels }))],
    footer: 'This is the Nashville Number System, which many session musicians use. Music theory writes the same chords in Roman numerals: 4 is IV, 6m is vi and b3 is ♭III.',
  };
}

// ==== The notes shown once ====

/** "In A, 1 is A, 4 is D and 5 is E." A major chord is only its letter, as it's written. */
function example(mode: EarMode, labels: readonly string[], tonic: number, scale: Scale): string {
  const said = labels.map((l) => `${l} is ${numberName(mode, l, tonic, scale).replace(/ major$/, '')}`);
  return `In ${keyName(tonic, scale)}, ${said.slice(0, -1).join(', ')} and ${said[said.length - 1]}.`;
}

/**
 * The note to show over a question, if any: what the numbers are, the first time someone opens Notes or Chords, then what
 * a flat is, on the first step that has one. Never two at once. None on a step where finding the key is the question, since
 * both give an example in it.
 */
export function earHint(mode: EarMode, step: number, tonic: number, seen: readonly HintId[]): { id: EarHintId; hint: Hint } | null {
  const s = stepsOf(mode)[step];
  if (!s || s.context === 'song') return null;
  const minor = s.scale === 'minor';
  const more = { text: 'Tap ⓘ beside the key to read more.' };
  const first: EarHintId = mode === 'notes' ? 'earNotes' : 'earChords';
  if (!seen.includes(first)) {
    const what = mode === 'notes' ? 'note' : 'chord';
    const home = mode === 'notes' ? ['1', minor ? 'b3' : '3', '5'] : minor ? ['1m', '4m', '5'] : ['1', '4', '5'];
    return {
      id: first,
      hint: {
        title: `The numbers are ${what}s`,
        lines: [{ text: `${home[0]} is the key's home ${what}. The others count up the scale from it.` }, { text: example(mode, home, tonic, s.scale) }, more],
      },
    };
  }
  const flat = s.choices.find(isFlat);
  if (!flat || seen.includes('earFlats')) return null;
  const n = String(numberOf(flat));
  return {
    id: 'earFlats',
    hint: {
      title: 'b means flat',
      lines: [
        { text: mode === 'notes' ? `${flat} is the note a half step below ${n}.` : `${flat} is a major chord, a half step below ${n}.` },
        // As notes in either drill: what the b moves is where the chord starts.
        { text: example('notes', [n, flat], tonic, s.scale) },
        more,
      ],
    },
  };
}
