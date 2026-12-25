import { DEGREES, chordParts, isMinorKey, keyTonic, letteredSections, minorSuffix, parseLine } from './chords';
import { FRAME, HIGHEST_NOTE, HOP, LOWEST_NOTE, OUTPUT_RATE, ANALYSIS_RATE, frameTime, playNotes } from './synth';
import type { Song } from './types';

/**
 * Ear training: hearing which step of the key a note is, and which chord, after something sets the key
 * (a short chord pattern, or chords like a song's). Everything is decided here and played on the synth
 * (src/core/synth.ts `playNotes`, through `toFrames`); src/state/earAudio.ts only plays the result.
 *
 * Steps are written the way the chord sheet's numbers view writes them (src/core/chords.ts `DEGREES`):
 * "1" to "7" with "b" for a flat step, and a chord as its root's step with "m" for minor, "6m" in a major
 * key. A minor key counts from its own tonic, so its 3 is "b3", as the numbers view does for a song in Em. A chord with
 * another of its notes at the bottom has that after a slash, "1/3", and a 7th or a sus chord its kind after the number,
 * "4maj7", "2m7", "5sus4". The 7 of a major chord is raised, "5⁷", since "57" reads as fifty-seven.
 */

export type EarMode = 'notes' | 'chords';
export type Scale = 'major' | 'minor';
export type Quality = 'major' | 'minor' | 'dim' | 'seven' | 'maj7' | 'm7' | 'sus4' | 'sus2';

/** What sets the key before a question: the usual 1 4 5 1 pattern, or chords like a song's. */
export type Context = 'cadence' | 'song';

/** Steps that go together, under one heading in the list. */
export interface StepGroup {
  name: string;
  /** What their titles end with to stand on their own, which the heading says already (`listedTitle`). */
  after: string;
}

export interface EarStep {
  /** What the progress file calls it, so steps can be added between others. Never changed once it's out. */
  id: string;
  /**
   * Where it was among the eight steps for notes and seven for chords there were at first, or which of those it's
   * closest to. An older Tinpan sharing the file knows only those (`parseProgress`). Never goes down from one step to the next.
   */
  was: number;
  title: string;
  detail: string;
  group: StepGroup;
  scale: Scale;
  /** The answers this step asks about. */
  choices: readonly string[];
  /** The one of `choices` that's new here, asked more than the rest (`makeQuestion`). */
  adds?: string;
  /** Notes or chords in each question. */
  length: number;
  context: Context;
}

type StepWords = Pick<EarStep, 'id' | 'was' | 'title' | 'detail'>;

const ONE_ANSWER = { length: 1, context: 'cadence' } as const;

const GROUPS = {
  key: { name: 'In the key', after: '' },
  row: { name: 'In a row', after: ' in a row' },
  outside: { name: 'Outside the key', after: ' from outside the key' },
  inversions: { name: 'Inversions', after: '' },
  sevenths: { name: '7ths', after: '' },
  sus: { name: 'Sus chords', after: '' },
  minor: { name: 'Minor keys', after: ' in minor keys' },
  find: { name: 'No key given', after: '' },
} satisfies Record<string, StepGroup>;

/** One step for each of `adds`, on top of `known` and of those before it, so only one thing is ever new at a time. */
function addingOne(group: StepGroup, scale: Scale, known: readonly string[], adds: readonly (StepWords & { adds: string })[]): EarStep[] {
  return adds.map((s, i) => ({ ...s, ...ONE_ANSWER, group, scale, choices: [...known, ...adds.slice(0, i + 1).map((a) => a.adds)] }));
}

const MAJOR_NOTES = ['1', '2', '3', '4', '5', '6', '7'];

export const NOTE_STEPS: readonly EarStep[] = [
  { id: '1-3-5', was: 0, title: '1, 3 and 5', detail: 'The notes of the 1 chord', group: GROUPS.key, scale: 'major', choices: ['1', '3', '5'], ...ONE_ANSWER },
  ...addingOne(GROUPS.key, 'major', ['1', '3', '5'], [
    { id: '2', was: 1, adds: '2', title: 'Adds 2', detail: 'Between 1 and 3' },
    { id: '4', was: 1, adds: '4', title: 'Adds 4', detail: 'A half step above 3' },
    { id: '6', was: 2, adds: '6', title: 'Adds 6', detail: 'A whole step above 5' },
    { id: '7', was: 2, adds: '7', title: 'Adds 7', detail: 'A half step below 1. Now it’s the whole major scale' },
  ]),
  { id: 'two', was: 3, title: 'Two notes in a row', detail: 'Name both', group: GROUPS.row, scale: 'major', choices: MAJOR_NOTES, length: 2, context: 'cadence' },
  { id: 'three', was: 4, title: 'Three notes in a row', detail: 'A short tune to name', group: GROUPS.row, scale: 'major', choices: MAJOR_NOTES, length: 3, context: 'cadence' },
  ...addingOne(GROUPS.minor, 'minor', ['1', '2', '4', '5'], [
    { id: 'minor-b3', was: 5, adds: 'b3', title: 'Adds b3 in minor keys', detail: 'The first five notes of a minor key' },
    { id: 'minor-b6', was: 5, adds: 'b6', title: 'Adds b6 in minor keys', detail: 'A half step above 5' },
    { id: 'minor-b7', was: 5, adds: 'b7', title: 'Adds b7 in minor keys', detail: 'A whole step below 1. Now it’s the whole minor scale' },
  ]),
  ...addingOne(GROUPS.outside, 'major', MAJOR_NOTES, [
    { id: 'b7', was: 6, adds: 'b7', title: 'Adds b7 from outside the key', detail: 'Back in major keys. Between 6 and 7' },
    { id: 'b3', was: 6, adds: 'b3', title: 'Adds b3 from outside the key', detail: 'Between 2 and 3' },
    { id: 'b6', was: 6, adds: 'b6', title: 'Adds b6 from outside the key', detail: 'Between 5 and 6' },
    { id: 'b5', was: 6, adds: 'b5', title: 'Adds b5 from outside the key', detail: 'Between 4 and 5' },
    { id: 'b2', was: 6, adds: 'b2', title: 'Adds b2 from outside the key', detail: 'Between 1 and 2. Now it’s all twelve' },
  ]),
  { id: 'find', was: 7, title: 'Find 1 yourself', detail: 'The chords are like a song’s, so you work out the key yourself', group: GROUPS.find, scale: 'major', choices: MAJOR_NOTES, length: 1, context: 'song' },
];

const MAJOR_CHORDS = ['1', '2m', '3m', '4', '5', '6m'];

export const CHORD_STEPS: readonly EarStep[] = [
  { id: '1-4-5', was: 0, title: '1, 4 and 5', detail: 'The three main chords', group: GROUPS.key, scale: 'major', choices: ['1', '4', '5'], ...ONE_ANSWER },
  ...addingOne(GROUPS.key, 'major', ['1', '4', '5'], [
    { id: '6m', was: 1, adds: '6m', title: 'Adds 6m', detail: 'The minor chord most songs use' },
    { id: '2m', was: 2, adds: '2m', title: 'Adds 2m', detail: 'Shares two notes with 4' },
    { id: '3m', was: 2, adds: '3m', title: 'Adds 3m', detail: 'Now it’s all six chords in the key' },
  ]),
  { id: 'two', was: 2, title: 'Two chords in a row', detail: 'Name both', group: GROUPS.row, scale: 'major', choices: MAJOR_CHORDS, length: 2, context: 'cadence' },
  { id: 'four', was: 3, title: 'Four chords in a row', detail: 'Name each one', group: GROUPS.row, scale: 'major', choices: MAJOR_CHORDS, length: 4, context: 'cadence' },
  ...addingOne(GROUPS.outside, 'major', MAJOR_CHORDS, [
    { id: 'b7', was: 4, adds: 'b7', title: 'Adds b7 from outside the key', detail: 'A major chord a whole step below 1' },
    { id: '4m', was: 4, adds: '4m', title: 'Adds 4m from outside the key', detail: 'The 4 chord made minor' },
    { id: 'b6', was: 4, adds: 'b6', title: 'Adds b6 from outside the key', detail: 'A major chord a half step above 5' },
    { id: 'b3', was: 4, adds: 'b3', title: 'Adds b3 from outside the key', detail: 'A major chord between 2m and 3m' },
  ]),
  // Each has the same note at the bottom as another chord in the key, so the bass alone never says which it is. 7dim is here for 5/7.
  ...addingOne(GROUPS.inversions, 'major', MAJOR_CHORDS, [
    { id: '1/3', was: 4, adds: '1/3', title: 'Adds 1/3', detail: '1 with 3 at the bottom, like 3m' },
    { id: '7dim', was: 4, adds: '7dim', title: 'Adds 7dim', detail: 'The last chord in the key, a diminished one' },
    { id: '5/7', was: 4, adds: '5/7', title: 'Adds 5/7', detail: '5 with 7 at the bottom, like 7dim' },
    { id: '4/6', was: 4, adds: '4/6', title: 'Adds 4/6', detail: '4 with 6 at the bottom, like 6m' },
    { id: '1/5', was: 4, adds: '1/5', title: 'Adds 1/5', detail: '1 with 5 at the bottom, like 5' },
  ]),
  ...addingOne(GROUPS.sevenths, 'major', MAJOR_CHORDS, [
    { id: '5-7', was: 4, adds: '5⁷', title: 'Adds 5⁷', detail: '5 with a 4 added' },
    { id: '4maj7', was: 4, adds: '4maj7', title: 'Adds 4maj7', detail: '4 with a 3 added' },
    { id: '1maj7', was: 4, adds: '1maj7', title: 'Adds 1maj7', detail: '1 with a 7 added' },
    { id: '2m7', was: 4, adds: '2m7', title: 'Adds 2m7', detail: '2m with a 1 added' },
    { id: '6m7', was: 4, adds: '6m7', title: 'Adds 6m7', detail: '6m with a 5 added' },
  ]),
  ...addingOne(GROUPS.sus, 'major', MAJOR_CHORDS, [
    { id: '5sus4', was: 4, adds: '5sus4', title: 'Adds 5sus4', detail: '5 with 1 in place of 7' },
    { id: '1sus4', was: 4, adds: '1sus4', title: 'Adds 1sus4', detail: '1 with 4 in place of 3' },
    { id: '1sus2', was: 4, adds: '1sus2', title: 'Adds 1sus2', detail: '1 with 2 in place of 3' },
  ]),
  { id: 'minor-1-4-5', was: 5, title: '1m, 4m and 5 in minor keys', detail: 'Counted from the minor chord', group: GROUPS.minor, scale: 'minor', choices: ['1m', '4m', '5'], ...ONE_ANSWER },
  ...addingOne(GROUPS.minor, 'minor', ['1m', '4m', '5'], [
    { id: 'minor-b6', was: 5, adds: 'b6', title: 'Adds b6 in minor keys', detail: 'Shares two notes with 1m' },
    { id: 'minor-b7', was: 5, adds: 'b7', title: 'Adds b7 in minor keys', detail: 'A major chord a whole step below 1m' },
    { id: 'minor-b3', was: 5, adds: 'b3', title: 'Adds b3 in minor keys', detail: 'Shares two notes with 1m, too' },
    { id: 'minor-5m', was: 5, adds: '5m', title: 'Adds 5m in minor keys', detail: 'The 5 chord made minor' },
  ]),
  { id: 'find', was: 6, title: 'Find the key yourself', detail: 'The chords are like a song’s. Find the key, then name four', group: GROUPS.find, scale: 'major', choices: MAJOR_CHORDS, length: 4, context: 'song' },
];

export function stepsOf(mode: EarMode): readonly EarStep[] {
  return mode === 'notes' ? NOTE_STEPS : CHORD_STEPS;
}

/** The steps under their headings, in order, each with its index. */
export function stepGroups(mode: EarMode): { name: string; steps: { index: number; step: EarStep }[] }[] {
  const out: { name: string; steps: { index: number; step: EarStep }[] }[] = [];
  stepsOf(mode).forEach((step, index) => {
    if (out[out.length - 1]?.name !== step.group.name) out.push({ name: step.group.name, steps: [] });
    out[out.length - 1].steps.push({ index, step });
  });
  return out;
}

/** The step's title under its heading, without what the heading says already: "Adds b7", not "Adds b7 from outside the key". */
export function listedTitle(step: EarStep): string {
  const { after } = step.group;
  return after && step.title.endsWith(after) ? step.title.slice(0, -after.length) : step.title;
}

/** The step's index kept within the steps there are. */
export function clampStep(mode: EarMode, step: number): number {
  const n = stepsOf(mode).length;
  return Number.isFinite(step) ? Math.max(0, Math.min(n - 1, Math.round(step))) : 0;
}

// ==== Numbers ====

/** A note's step ("b3") as semitones above the tonic, or null when it isn't one. */
export function degreeOffset(label: string): number | null {
  const i = DEGREES.indexOf(label);
  return i < 0 ? null : i;
}

/** A chord by number: its root and its lowest note as semitones above the tonic (the same one, unless it's an inversion), and its kind. */
export interface EarChord {
  root: number;
  quality: Quality;
  bass: number;
}

/** Each kind of chord: what's written after its root's step, and its notes as semitones above the root. */
const KINDS: Record<Quality, { written: string; notes: readonly number[] }> = {
  major: { written: '', notes: [0, 4, 7] },
  minor: { written: 'm', notes: [0, 3, 7] },
  dim: { written: 'dim', notes: [0, 3, 6] },
  seven: { written: '⁷', notes: [0, 4, 7, 10] },
  maj7: { written: 'maj7', notes: [0, 4, 7, 11] },
  m7: { written: 'm7', notes: [0, 3, 7, 10] },
  sus4: { written: 'sus4', notes: [0, 5, 7] },
  sus2: { written: 'sus2', notes: [0, 2, 7] },
};
const QUALITIES = Object.keys(KINDS) as Quality[];

/** "6m" is a minor chord on 6; "b7" a major one on b7; "5⁷" a 5 with a 7th; "1/3" the 1 chord with 3 at the bottom. Null when it isn't a chord number. */
export function parseChordNumber(label: string): EarChord | null {
  const m = /^(b?\d)([^/]*)(?:\/(b?\d))?$/.exec(label);
  if (!m) return null;
  const root = degreeOffset(m[1]);
  const quality = QUALITIES.find((q) => KINDS[q].written === m[2]);
  const bass = m[3] ? degreeOffset(m[3]) : root;
  if (root === null || bass === null || !quality) return null;
  return { root, quality, bass };
}

/** How far above the lower 1 a note's step or a chord's root is. */
export function semitonesOf(label: string): number {
  return degreeOffset(label) ?? parseChordNumber(label)?.root ?? 0;
}

const pitchClass = (n: number) => ((n % 12) + 12) % 12;

/** The chord as its number (`parseChordNumber` the other way). */
export function chordNumberLabel(c: EarChord): string {
  const [root, bass] = [pitchClass(c.root), pitchClass(c.bass)];
  return DEGREES[root] + KINDS[c.quality].written + (bass === root ? '' : `/${DEGREES[bass]}`);
}

/**
 * A chord as written ("Em7", "D/F#", "Bbmaj7") as the number ear training asks for: its root's step in
 * the key and whether it's major, minor or diminished, and with `inversions` its bass note when that's another note of
 * the chord ("5/7"). A 7, a sus, an add and any other bass note are left out. Null when it isn't a chord.
 */
export function earChordNumber(chord: string, tonic: number, inversions: boolean): string | null {
  const parts = chordParts(chord);
  const root = parts ? keyTonic(parts.root) : null;
  if (!parts || root === null) return null;
  const rest = parts.suffix;
  const quality: Quality = /^(dim|°|ø|m7b5|m7-5)/.test(rest) ? 'dim' : minorSuffix(rest) ? 'minor' : 'major';
  const low = inversions && parts.bass ? keyTonic(parts.bass) : null;
  const bass = low !== null && shapeOf(quality).includes(pitchClass(low - root)) ? low : root;
  return chordNumberLabel({ root: root - tonic, quality, bass: bass - tonic });
}

/** Whether a song's key ("Em", "F#m", "Bbmin", "A minor") is a minor one, as `isMinorKey` reads it. */
export function keyScale(key: string): Scale {
  return isMinorKey(key) ? 'minor' : 'major';
}

const MAJOR_NAMES = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B'];
const MINOR_NAMES = ['C', 'C#', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'G#', 'A', 'Bb', 'B'];

/** "D", "F# minor": the key as a person would say it. */
export function keyName(tonic: number, scale: Scale): string {
  const i = ((tonic % 12) + 12) % 12;
  return scale === 'minor' ? `${MINOR_NAMES[i]} minor` : MAJOR_NAMES[i];
}

const SCALE: Record<Scale, readonly number[]> = { major: [0, 2, 4, 5, 7, 9, 11], minor: [0, 2, 3, 5, 7, 8, 10] };

/** The notes of a chord as semitones above its root. */
function shapeOf(quality: Quality): readonly number[] {
  return KINDS[quality].notes;
}

// ==== Sounds ====

/** One note on the synth: a MIDI note number, when it starts and how long it lasts in seconds, and how loud (0 to 1). */
export interface Tone {
  midi: number;
  at: number;
  length: number;
  level: number;
}

/**
 * A stretch of a sound to show as it plays: the step of the staircase it is (src/core/earStairs.ts `Stair`), and the place
 * in a run of answers it belongs to, as what was picked there or what it was. Null when it's only a step.
 */
export interface Part {
  at: number;
  length: number;
  step: { label: string; semitones: number };
  place: number | null;
}

export interface Sound {
  tones: Tone[];
  /** Seconds, with room for the last note to fall away. */
  duration: number;
  /** What to light as it plays, only on a sound for after the answer: on one from before it, this would give the answer away. */
  parts?: Part[];
}

/** The tonic is put between F#3 and F4, so the notes above it sit where a voice does. */
export function tonicMidi(tonic: number): number {
  const pc = ((tonic % 12) + 12) % 12;
  const m = 60 + pc;
  return m > 65 ? m - 12 : m;
}

/** Chords sit between G3 and E5, their bass between G2 and F#3. */
const CHORD_LOW = 55;
const CHORD_HIGH = 76;
const BASS_LOW = 43;

/** A gap left at the end of every note, so the same note played twice is heard as two. */
const GAP = 0.07;
const TAIL = 0.5;

/**
 * A chord on `root` (a pitch class) voiced close to `previous` so the chords move smoothly, as a
 * keyboard player would; the first one sits around middle C. The bass plays `low` (a pitch class: the root, unless
 * it's an inversion), lower down.
 */
export function voiceChord(root: number, quality: Quality, low: number, previous: readonly number[] | null): { notes: number[]; bass: number } {
  const pcs = shapeOf(quality).map((s) => (((root + s) % 12) + 12) % 12);
  const anchor = previous && previous.length ? previous.reduce((a, b) => a + b, 0) / previous.length : 64;
  const notes = pcs
    .map((pc) => {
      let best = -1;
      for (let m = CHORD_LOW; m <= CHORD_HIGH; m++) if (m % 12 === pc && (best < 0 || Math.abs(m - anchor) < Math.abs(best - anchor))) best = m;
      return best;
    })
    .sort((a, b) => a - b);
  const pc = ((low % 12) + 12) % 12;
  let bass = BASS_LOW + ((pc - (BASS_LOW % 12) + 12) % 12);
  if (bass >= notes[0]) bass -= 12;
  return { notes, bass };
}

/** Chords one after another from `at`, `each` seconds apart. */
export function chordTones(tonic: number, chords: readonly EarChord[], at: number, each: number, opts: { bassOnly?: boolean } = {}): { tones: Tone[]; end: number; last: number[] | null } {
  const tones: Tone[] = [];
  let previous: number[] | null = null;
  let t = at;
  for (const ch of chords) {
    const v = voiceChord(tonic + ch.root, ch.quality, tonic + ch.bass, previous);
    if (!opts.bassOnly) for (const midi of v.notes) tones.push({ midi, at: t, length: each - GAP, level: 0.45 });
    tones.push({ midi: v.bass, at: t, length: each - GAP, level: 0.6 });
    previous = v.notes;
    t += each;
  }
  return { tones, end: t, last: previous };
}

const CADENCE: Record<Scale, readonly string[]> = { major: ['1', '4', '5', '1'], minor: ['1m', '4m', '5', '1m'] };

/** Chords like a song's, for the steps where the usual pattern doesn't set the key. Each starts somewhere other than 1 4 5 1. */
export const SONG_CONTEXTS: Record<Scale, readonly (readonly string[])[]> = {
  major: [
    ['1', '5', '6m', '4'],
    ['6m', '4', '1', '5'],
    ['1', '6m', '4', '5'],
    ['4', '1', '5', '6m'],
    ['2m', '5', '1', '6m'],
    ['1', '4', '6m', '5'],
  ],
  minor: [
    ['1m', 'b6', 'b3', 'b7'],
    ['1m', '4m', 'b7', 'b3'],
    ['1m', 'b7', 'b6', '5'],
  ],
};

function numbers(labels: readonly string[]): EarChord[] {
  return labels.map((l) => parseChordNumber(l)).filter((c): c is EarChord => !!c);
}

/** `tones` as something to play, with room for the last to fall away. */
export function sound(tones: Tone[], parts?: Part[]): Sound {
  const end = tones.reduce((e, t) => Math.max(e, t.at + t.length), 0);
  return { tones, duration: end + TAIL, ...(parts ? { parts } : {}) };
}

// ==== Questions ====

export interface Question {
  mode: EarMode;
  step: number;
  /** The key's tonic as a pitch class (C is 0). */
  tonic: number;
  scale: Scale;
  /** The right answers, one per note or chord. */
  answer: string[];
  /** For notes: each note's MIDI number, since a step can be in more than one octave. */
  midis: number[];
  /** Which of `SONG_CONTEXTS` sets the key, for the steps that use one; -1 for the usual pattern. */
  context: number;
}

/** A random number from 0 up to (not including) 1, so a test can pass a seeded one. */
export type Random = () => number;

const pick = <T>(xs: readonly T[], rand: Random): T => xs[Math.min(xs.length - 1, Math.floor(rand() * xs.length))];

/** A new key for the next run of questions, never the one just used. */
export function nextKey(rand: Random, previous: number | null): number {
  const options = Array.from({ length: 12 }, (_, i) => i).filter((k) => k !== previous);
  return pick(options, rand);
}

/**
 * How often a question is about what the step is for: its new answer (`EarStep.adds`), or a chord already known with the
 * same note at the bottom (3m for 1/3), since telling those two apart is the only way to know the new one by more than
 * its bass. Picked as often as the rest, the new one would come up twice in twenty on the longer steps, and someone who
 * never got it right would still move on.
 */
const ASK_NEW = 0.5;
/**
 * Each of those is asked next once this many questions have gone by without it. That puts at least three of each in any
 * `RECENT`, one more than can be wrong for `TO_MOVE_ON`, so always missing one of them never moves anyone on.
 */
const NEW_WITHIN = 4;

/** How many of the last answers `makeQuestion` looks back over on the longest step. */
export const RECENT_ASKED = 40;

/**
 * A question for `step` of `mode` in the key of `tonic`. No note or chord follows itself, and a
 * one-answer question doesn't ask the same as `previous` (the last question's answer) when it can help it.
 * `recent` is what the last questions asked, newest last, at least `RECENT_ASKED` of them: one left out for
 * a while comes up next, so pure luck can't leave one out of a whole run. Otherwise it's any but the last
 * few, half of the step's at most: leaving out all but the oldest made the questions the same order over and
 * over, which could be learned instead of the sounds. What the step is for comes up more than the rest (`ASK_NEW`).
 */
export function makeQuestion(mode: EarMode, step: number, tonic: number, rand: Random, previous: readonly string[], recent: readonly string[]): Question {
  const s = stepsOf(mode)[clampStep(mode, step)];
  const low = s.adds ? parseChordNumber(s.adds)?.bass : undefined;
  // A note's number reads as the major chord on it, so no two of a step's notes have the same bass and this is only the new one.
  const newOnes = low === undefined ? [] : s.choices.filter((c) => parseChordNumber(c)?.bass === low);
  const known = s.choices.filter((c) => !newOnes.includes(c));
  const answer: string[] = [];
  for (let i = 0; i < s.length; i++) {
    const before = i > 0 ? answer[i - 1] : s.length === 1 ? previous[previous.length - 1] : undefined;
    const lately = [...recent, ...answer].slice(-NEW_WITHIN);
    const due = newOnes.filter((c) => !lately.includes(c));
    const next = due.length ? due : rand() < ASK_NEW ? newOnes.filter((c) => c !== before) : [];
    if (next.length) {
      answer.push(pick(next, rand));
      continue;
    }
    const options = known.filter((c) => c !== before);
    const asked = [...recent, ...answer].filter((c) => !newOnes.includes(c));
    const notInLast = (n: number) => options.filter((c) => !asked.slice(-n).includes(c));
    const overdue = notInLast(Math.round(known.length * 1.5));
    const fresh = overdue.length ? overdue : notInLast(Math.max(1, Math.floor(known.length / 2)));
    answer.push(pick(fresh.length ? fresh : options, rand));
  }
  const base = tonicMidi(tonic);
  const midis: number[] = [];
  if (mode === 'notes') {
    for (const label of answer) {
      const at = base + (degreeOffset(label) ?? 0);
      if (!midis.length) {
        // The same step in another octave now and then, so it's the step that's heard and not one note.
        midis.push(at >= 64 && rand() < 0.35 ? at - 12 : at);
        continue;
      }
      const last = midis[midis.length - 1];
      midis.push([at - 12, at, at + 12].reduce((a, b) => (Math.abs(b - last) < Math.abs(a - last) ? b : a)));
    }
  }
  const context = s.context === 'song' ? Math.floor(rand() * SONG_CONTEXTS[s.scale].length) : -1;
  return { mode, step: clampStep(mode, step), tonic, scale: s.scale, answer, midis, context };
}

/** The chords that set the key for `q`, from `at`; returns where they end. */
function keyTones(q: Pick<Question, 'tonic' | 'scale' | 'context'>, at: number): { tones: Tone[]; end: number } {
  const labels = q.context >= 0 ? SONG_CONTEXTS[q.scale][q.context % SONG_CONTEXTS[q.scale].length] : CADENCE[q.scale];
  const { tones, end } = chordTones(tonicMidi(q.tonic), numbers(labels), at, q.context >= 0 ? 0.55 : 0.6);
  return { tones, end };
}

/** Seconds each note or chord asked about lasts: one alone, and each of several. */
const EACH: Record<EarMode, { alone: number; several: number }> = { notes: { alone: 1.2, several: 0.6 }, chords: { alone: 1.4, several: 1 } };
const eachOf = (q: Pick<Question, 'mode' | 'answer'>) => (q.answer.length > 1 ? EACH[q.mode].several : EACH[q.mode].alone);

/** Only the notes or chords asked about, from `at`. */
function askedTones(q: Question, at: number): Tone[] {
  const each = eachOf(q);
  if (q.mode === 'notes') return q.midis.map((midi, i) => ({ midi, at: at + i * each, length: each - GAP, level: 0.9 }));
  return chordTones(tonicMidi(q.tonic), numbers(q.answer), at, each).tones;
}

/** When what's asked starts, after the key and a breath. */
const askedAt = (q: Question) => keyTones(q, 0).end + 0.45;

/** What plays when a question comes up: the key, a breath, then what's asked. */
export function questionSound(q: Question): Sound {
  return sound([...keyTones(q, 0).tones, ...askedTones(q, askedAt(q))]);
}

/** Only what's asked, again. */
export function askedSound(q: Question): Sound {
  return sound(askedTones(q, 0));
}

/** What was asked, again, once it's answered, on its own or after the key: each note or chord lights as it sounds. */
export function answerSound(q: Question, afterKey: boolean): Sound {
  const each = eachOf(q);
  const from = afterKey ? askedAt(q) : 0;
  return sound(
    (afterKey ? questionSound(q) : askedSound(q)).tones,
    q.answer.map((label, i) => ({ at: from + i * each, length: each - GAP, step: stepOf(label), place: i })),
  );
}

const stepOf = (label: string): Part['step'] => ({ label, semitones: semitonesOf(label) });

/** The note `picked` would have been at `place`, in the octave of the one that was asked there. */
const pickedMidi = (q: Pick<Question, 'midis' | 'answer'>, picked: string, place: number) => q.midis[place] - semitonesOf(q.answer[place]) + semitonesOf(picked);

/**
 * One step of the staircase on its own, for hearing it once the question is answered: a chord in the question's key,
 * or a note counted from the 1 under the last note asked, so that note's own step plays the very note that was asked.
 */
export function stepSound(q: Question, step: { label: string; semitones: number }): Sound {
  const length = EACH[q.mode].alone - GAP;
  const parts: Part[] = [{ at: 0, length, step: { label: step.label, semitones: step.semitones }, place: null }];
  if (q.mode === 'chords') return sound(chordTones(tonicMidi(q.tonic), numbers([step.label]), 0, EACH.chords.alone).tones, parts);
  const last = q.answer.length - 1;
  return sound([{ midi: pickedMidi(q, '1', last) + step.semitones, at: 0, length, level: 0.9 }], parts);
}

/**
 * What was picked at `place` in a run, or what it was, on its own and held as long as one alone. The right one has the same
 * notes it had in the run.
 */
export function placeSound(q: Question, place: number, label: string): Sound {
  const length = EACH[q.mode].alone - GAP;
  const parts: Part[] = [{ at: 0, length, step: stepOf(label), place }];
  if (q.mode === 'notes') return sound([{ midi: pickedMidi(q, label, place), at: 0, length, level: 0.9 }], parts);
  if (label !== q.answer[place]) return sound(chordTones(tonicMidi(q.tonic), numbers([label]), 0, EACH.chords.alone).tones, parts);
  const tones = askedTones(q, 0)
    .filter((t) => Math.round(t.at / eachOf(q)) === place)
    .map((t) => ({ ...t, at: 0, length }));
  return sound(tones, parts);
}

/** Only the chords that set the key, again. */
export function keySound(q: Pick<Question, 'tonic' | 'scale' | 'context'>): Sound {
  return sound(keyTones(q, 0).tones);
}

/**
 * The way from the note at `midi` (the `label` step) home to 1, by the steps of the scale: down from 1
 * to 5, up from b6 to 7, as a singer would let it fall or rise. A note outside the key moves to the next
 * one in it first.
 */
export function resolution(label: string, midi: number, scale: Scale): { labels: string[]; midis: number[] } {
  const offset = degreeOffset(label) ?? 0;
  const tonic = midi - offset;
  if (offset === 0) return { labels: ['1'], midis: [midi] };
  const up = offset >= 8;
  const scaleNotes = SCALE[scale];
  const labels = [label];
  const midis = [midi];
  let o = offset;
  for (;;) {
    const next = up ? (scaleNotes.find((s) => s > o) ?? 12) : [...scaleNotes].reverse().find((s) => s < o) ?? 0;
    o = next;
    labels.push(DEGREES[o % 12]);
    midis.push(tonic + o);
    if (o === 0 || o === 12) break;
  }
  return { labels, midis };
}

/** Seconds from one note of the way home to the next. */
export const HOME_EACH = 0.45;

/** The last note asked about walking home to 1 (`resolution`), after the key. */
export function resolutionSound(q: Question): Sound {
  const i = q.answer.length - 1;
  const r = resolution(q.answer[i], q.midis[i], q.scale);
  const tones = r.midis.map((midi, j) => ({ midi, at: j * HOME_EACH, length: (j === r.midis.length - 1 ? 1 : HOME_EACH) - GAP, level: 0.9 }));
  return sound(tones);
}

/** Seconds from one note of a finished step's run to the next. */
export const DONE_EACH = 0.14;

/** A step finished: a quick run up the 1 chord to the high 1, then the chord itself, in the key just asked in so it stays in the ear. */
export function doneSound(q: Pick<Question, 'tonic' | 'scale'>): Sound {
  const base = tonicMidi(q.tonic);
  const quality: Quality = q.scale === 'minor' ? 'minor' : 'major';
  const run = [...shapeOf(quality), 12].map((s, i) => ({ midi: base + s, at: i * DONE_EACH, length: DONE_EACH, level: 0.9 }));
  return sound([...run, ...chordTones(base, [{ root: 0, quality, bass: 0 }], run.length * DONE_EACH, 1.4).tones]);
}

/** "6 goes up to 7, then 1." Empty for 1 itself. */
export function resolutionText(label: string, scale: Scale): string {
  const r = resolution(label, 60 + (degreeOffset(label) ?? 0), scale);
  if (r.labels.length < 2) return '1 is home.';
  const way = r.midis[1] > r.midis[0] ? 'up' : 'down';
  const rest = r.labels.slice(1);
  const list = rest.length === 1 ? rest[0] : `${rest.slice(0, -1).join(', ')}, then ${rest[rest.length - 1]}`;
  return `${label} goes ${way} to ${list}.`;
}

/** Which of the answers were right, place by place. */
export function grade(answer: readonly string[], picked: readonly string[]): boolean[] {
  return answer.map((a, i) => picked[i] === a);
}

/** The first place answered wrong, or -1. */
export function firstWrong(answer: readonly string[], picked: readonly string[]): number {
  return grade(answer, picked).indexOf(false);
}

/** The note or chord that was picked at `i`, then the right one, a breath apart, for hearing the difference. */
export function compareSound(q: Pick<Question, 'mode' | 'tonic' | 'midis' | 'answer'>, picked: string, i: number): Sound {
  /** The one picked, then the right one, from `next`. */
  const parts = (next: number, length: number): Part[] => [
    { at: 0, length, step: stepOf(picked), place: i },
    { at: next, length, step: stepOf(q.answer[i]), place: i },
  ];
  if (q.mode === 'notes') {
    return sound(
      [
        { midi: pickedMidi(q, picked, i), at: 0, length: 1 - GAP, level: 0.9 },
        { midi: q.midis[i], at: 1.4, length: 1 - GAP, level: 0.9 },
      ],
      parts(1.4, 1 - GAP),
    );
  }
  const base = tonicMidi(q.tonic);
  const a = chordTones(base, numbers([picked]), 0, 1.2);
  const b = chordTones(base, numbers([q.answer[i]]), 1.6, 1.2);
  return sound([...a.tones, ...b.tones], parts(1.6, 1.2 - GAP));
}

/**
 * A line to say why two chords are easy to mix up, when they are, and what to listen to: the bass when it's what tells
 * them apart, or when both have the same one, the note one adds or the notes over it. Null when they share neither the
 * bass nor two notes.
 */
export function mixUpText(right: string, picked: string): string | null {
  const a = parseChordNumber(right);
  const b = parseChordNumber(picked);
  if (!a || !b) return null;
  const notes = (c: EarChord) => shapeOf(c.quality).map((s) => (c.root + s) % 12);
  /** The notes `c` has that `other` doesn't. */
  const only = (c: EarChord, other: EarChord) => notes(c).filter((n) => !notes(other).includes(n)).map((n) => DEGREES[n]);
  const bottom = DEGREES[a.bass];
  const own = only(a, b);
  const theirs = only(b, a);
  if (a.bass === b.bass) {
    if (own.length && theirs.length) return `${right} and ${picked} both have ${bottom} at the bottom. Listen to the notes over it: ${right} has ${own.join(' and ')} where ${picked} has ${theirs.join(' and ')}.`;
    if (own.length) return `${right} is ${picked} with a ${own.join(' and ')} added. Listen for the extra note.`;
    if (theirs.length) return `${picked} is ${right} with a ${theirs.join(' and ')} added. Listen for the extra note.`;
    return null;
  }
  const shared = notes(a).length - own.length;
  if (shared < 2) return null;
  const alike = own.length || theirs.length ? `share ${shared > 2 ? 'three' : 'two'} notes, so they're easy to mix up` : 'have the same three notes';
  return `${right} and ${picked} ${alike}. Listen to the bass: ${right} has ${bottom} at the bottom.`;
}

// ==== Lines from the songs ====

/** A few chords of one song in a row, for naming by ear. */
export interface SongPhrase {
  songId: string;
  title: string;
  /** The section it's in ("Chorus"), or null before the first heading. */
  section: string | null;
  tonic: number;
  scale: Scale;
  /** The chords as numbers (`earChordNumber`), in order. */
  numbers: string[];
  /** The lyric lines it comes from, as written, chords in brackets. */
  lines: string[];
}

const PHRASE_MIN = 3;
const PHRASE_MAX = 8;

/** The inversions there are steps for. */
const INVERSIONS = CHORD_STEPS.flatMap((s) => (s.adds?.includes('/') ? [s.adds] : []));

/** Whether lines from the songs ask for the inversions written in them: once the steps that teach them have been reached, even if an earlier one is being practiced again. */
export function asksInversions(p: EarProgress): boolean {
  const first = CHORD_STEPS.findIndex((s) => s.adds === INVERSIONS[0]);
  return p.steps.chords.step >= first || p.answers.some((a) => a.mode === 'chords' && a.step >= first);
}

/**
 * Every run of chords in the song's lyrics to name by ear: a line with its chords, joined with the
 * lines after it in the same section until there are at least three, so a line with one or two chords
 * isn't a question on its own. A run the song has already given (a second chorus) is left out. None
 * when the song has no key, since the numbers count from it. `inversions` says whether a bass note counts (`earChordNumber`).
 */
export function songPhrases(song: Pick<Song, 'id' | 'title' | 'key' | 'lyrics'>, inversions: boolean): SongPhrase[] {
  const first = keyTonic(song.key);
  if (first === null) return [];
  let tonic: number = first;
  let scale = keyScale(song.key);
  const out: SongPhrase[] = [];
  const seen = new Set<string>();
  let section: string | null = null;
  const open: { phrase: SongPhrase | null } = { phrase: null };
  const finish = () => {
    const p = open.phrase;
    open.phrase = null;
    if (!p || p.numbers.length < 2) return;
    const sig = p.numbers.join(' ');
    if (seen.has(sig)) return;
    seen.add(sig);
    out.push(p);
  };
  const lettered = letteredSections(song.lyrics);
  for (const raw of song.lyrics.split('\n')) {
    const line = parseLine(raw, lettered);
    if (line.kind === 'key') {
      // The numbers count from the key the chords are in now (src/core/keyChanges.ts).
      finish();
      tonic = keyTonic(line.key)!;
      scale = keyScale(line.key);
      continue;
    }
    if (line.kind === 'section') {
      finish();
      section = line.name;
      continue;
    }
    if (line.kind === 'blank') {
      finish();
      continue;
    }
    const chords = line.segments.map((s) => (s.chord === null ? null : earChordNumber(s.chord, tonic, inversions))).filter((n): n is string => !!n);
    if (!chords.length) continue;
    if (open.phrase && open.phrase.numbers.length + chords.length > PHRASE_MAX) finish();
    const p: SongPhrase = open.phrase ?? { songId: song.id, title: song.title, section, tonic, scale, numbers: [], lines: [] };
    open.phrase = p;
    p.numbers.push(...chords);
    p.lines.push(raw);
    if (p.numbers.length >= PHRASE_MIN) finish();
  }
  finish();
  return out;
}

/** The chords songs most often take from outside the key, lowest first. */
export const USUAL_OUTSIDE: Record<Scale, readonly string[]> = { major: ['b3', '4m', 'b6', 'b7'], minor: ['4', '5'] };

/**
 * The answers for naming a song's chords: the chords of its key, and the rest, which are the usual ones from outside it, with
 * `inversions` the usual inversions, and any others `phrase` uses. The usual ones are there whether or not this line has
 * any, so what's offered doesn't give that away.
 */
export function songChoices(phrase: Pick<SongPhrase, 'scale' | 'numbers'>, inversions: boolean): { inKey: string[]; outside: string[] } {
  const inKey = phrase.scale === 'minor' ? ['1m', '2dim', 'b3', '4m', '5m', 'b6', 'b7'] : MAJOR_CHORDS;
  const usual = [...USUAL_OUTSIDE[phrase.scale]];
  if (inversions) usual.push(...(phrase.scale === 'minor' ? ['b3/5', '5/7', 'b6/1', 'b7/2'] : INVERSIONS));
  const extra = [...new Set(phrase.numbers)].filter((n) => !inKey.includes(n) && !usual.includes(n));
  /** Up from 1, and on the same number by its kind, then by how far up its bass note is in the chord. */
  const order = (n: string) => {
    const ch = parseChordNumber(n);
    return ch ? (ch.root * QUALITIES.length + QUALITIES.indexOf(ch.quality)) * 12 + pitchClass(ch.bass - ch.root) : 0;
  };
  return { inKey: [...inKey], outside: [...usual, ...extra].sort((a, b) => order(a) - order(b)) };
}

/** The phrase as a question, so it plays and is checked like one: chords in the song's key, set by the usual pattern. */
export function phraseQuestion(phrase: SongPhrase): Question {
  return { mode: 'chords', step: -1, tonic: phrase.tonic, scale: phrase.scale, answer: [...phrase.numbers], midis: [], context: -1 };
}

/** The phrase's bass notes alone, for hearing where they go. */
export function bassSound(q: Question): Sound {
  const each = q.answer.length > 1 ? 1 : 1.4;
  return sound(chordTones(tonicMidi(q.tonic), numbers(q.answer), 0, each, { bassOnly: true }).tones);
}

// ==== Playing it on the synth ====

const NOTES = HIGHEST_NOTE - LOWEST_NOTE + 1;

/**
 * The sound as `playNotes` takes it: one level per note per analysis frame, from `LOWEST_NOTE`, each
 * frame's level being the tone sounding at its center.
 */
export function toFrames(s: Sound): Float32Array[] {
  const frames = Math.max(1, Math.ceil((s.duration * ANALYSIS_RATE - FRAME / 2) / HOP) + 1);
  const out = Array.from({ length: frames }, () => new Float32Array(NOTES));
  for (const t of s.tones) {
    const k = t.midi - LOWEST_NOTE;
    if (k < 0 || k >= NOTES) continue;
    for (let j = 0; j < frames; j++) {
      const time = frameTime(j);
      if (time >= t.at && time < t.at + t.length) out[j][k] = Math.max(out[j][k], t.level);
    }
  }
  return out;
}

/** The sound played on the soft voice, the nearest the synth has to a keyboard, as mono samples at `rate`. */
export function* renderSound(s: Sound, rate = OUTPUT_RATE): Generator<number, Float32Array | null> {
  return yield* playNotes(toFrames(s), 'soft', s.duration, rate);
}

// ==== Progress ====

export interface EarAnswer {
  id: string;
  mode: EarMode;
  step: number;
  right: boolean;
  at: string;
}

/**
 * Which step each kind of question is on and the latest answers, in the songs folder so the iPhone and
 * the Mac share it. A `step` here is its place in `stepsOf`; the file names it (`stepInFile`), so adding steps moves nobody. Two devices' copies merge by putting their answers together and taking the step
 * set most recently (`mergeProgress`), so neither loses the other's.
 */
export interface EarProgress {
  version: 1;
  steps: Record<EarMode, { step: number; at: string }>;
  answers: EarAnswer[];
}

/** How many recent answers a step is judged on, and how many of them must be right to move on. */
export const RECENT = 20;
export const TO_MOVE_ON = 18;
/** Answers kept, newest, so the file stays small. */
const KEEP = 400;

export const NO_PROGRESS: EarProgress = {
  version: 1,
  steps: { notes: { step: 0, at: '1970-01-01T00:00:00.000Z' }, chords: { step: 0, at: '1970-01-01T00:00:00.000Z' } },
  answers: [],
};

/**
 * The latest answers at one step, newest last, at most `RECENT`. For the step the mode is on now,
 * only the answers since it was set: someone who goes back to a step they'd passed still has the
 * answers that passed it, and counting those moved them on again at the first answer, right or wrong.
 */
function recent(p: EarProgress, mode: EarMode, step: number): EarAnswer[] {
  const since = p.steps[mode].step === step ? p.steps[mode].at : '';
  return p.answers.filter((a) => a.mode === mode && a.step === step && a.at >= since).slice(-RECENT);
}

/** Whether each of the latest answers at this step was right, newest last, at most `RECENT`. */
export function recentRights(p: EarProgress, mode: EarMode, step: number): boolean[] {
  return recent(p, mode, step).map((a) => a.right);
}

/** How many of the latest answers at this step were right. */
export function recentScore(p: EarProgress, mode: EarMode, step: number): { right: number; asked: number } {
  const r = recentRights(p, mode, step);
  return { right: r.filter(Boolean).length, asked: r.length };
}

/** How many of the latest questions of this kind were right in a row, up to the last one. */
export function rightsInRow(p: EarProgress, mode: EarMode): number {
  const mine = p.answers.filter((a) => a.mode === mode);
  let n = 0;
  while (n < mine.length && mine[mine.length - 1 - n].right) n++;
  return n;
}

/** How many right in a row before the run is counted out loud. */
const RUN_FROM = 3;

/** What's said over a question answered right: the run it's part of, once that's long enough to say. `asked` is how many notes or chords it had. */
export function rightText(inARow: number, asked: number): string {
  if (inARow >= RUN_FROM) return `That's ${inARow} in a row.`;
  return asked > 1 ? `${asked} of ${asked} right` : "That's right.";
}

/** A step just finished, and how its last answers went: the count starts over at once, so they're kept here to show. */
export interface Finished {
  step: number;
  rights: boolean[];
}

/** What's said of a step just finished. */
export function doneText(mode: EarMode, step: number): string {
  const n = stepsOf(mode).length;
  return step >= n - 1 ? `All ${n} steps done.` : `Step ${step + 1} done.`;
}

export function setStep(p: EarProgress, mode: EarMode, step: number, now: Date): EarProgress {
  return { ...p, steps: { ...p.steps, [mode]: { step: clampStep(mode, step), at: now.toISOString() } } };
}

/**
 * The answer added, and the step moved on when `TO_MOVE_ON` of the last `RECENT` at it were right. The last step has
 * none to move on to, so its count starts over instead: otherwise every right answer after that would finish it again.
 * `finished` is the step when this answer finished it, right or wrong (the 20th can be one of the two wrong ones).
 */
export function recordAnswer(p: EarProgress, mode: EarMode, step: number, right: boolean, now: Date, id: string): { progress: EarProgress; finished: Finished | null } {
  const answers = [...p.answers, { id, mode, step, right, at: now.toISOString() }].slice(-KEEP);
  let next: EarProgress = { ...p, answers };
  const rights = recentRights(next, mode, step);
  const done = p.steps[mode].step === step && rights.length >= RECENT && rights.filter(Boolean).length >= TO_MOVE_ON;
  // A moment after this answer, so on the last step the new count doesn't begin with it (`recent` counts from the time it was set).
  if (done) next = setStep(next, mode, step + 1, new Date(now.getTime() + 1));
  return { progress: next, finished: done ? { step, rights } : null };
}

/** Two copies put together: every answer from both, once each, in time order; each step as most recently set. */
export function mergeProgress(a: EarProgress, b: EarProgress): EarProgress {
  const byId = new Map<string, EarAnswer>();
  for (const x of [...a.answers, ...b.answers]) byId.set(x.id, x);
  const answers = [...byId.values()].sort((x, y) => x.at.localeCompare(y.at) || x.id.localeCompare(y.id)).slice(-KEEP);
  const later = (m: EarMode) => (a.steps[m].at >= b.steps[m].at ? a.steps[m] : b.steps[m]);
  return { version: 1, steps: { notes: later('notes'), chords: later('chords') }, answers };
}

export const EAR_FOLDER = 'Ear training';
export const EAR_FILE = 'progress.json';

/**
 * Which step the file means by `step`, one of the steps there were at first (`EarStep.was`), and `stepId`. An older
 * Tinpan writes only `step`: that's the first of the steps it became. It can also leave a `stepId` it doesn't know
 * beside a `step` it changed (`keepUnknown`), so the id only counts when the two agree.
 */
function stepInFile(mode: EarMode, step: number, stepId: unknown): number {
  const steps = stepsOf(mode);
  const named = steps.findIndex((s) => s.id === stepId && s.was === step);
  const first = named >= 0 ? named : steps.findIndex((s) => s.was >= step);
  return first < 0 ? steps.length - 1 : first;
}

/** A step as the file has it (`stepInFile`). */
function stepForFile(mode: EarMode, step: number): { step: number; stepId: string } {
  const s = stepsOf(mode)[clampStep(mode, step)];
  return { step: s.was, stepId: s.id };
}

/** The file's progress; anything missing or unreadable in it is left at the start. */
export function parseProgress(text: string): EarProgress {
  const raw = JSON.parse(text) as { steps?: Partial<Record<EarMode, { step?: unknown; stepId?: unknown; at?: unknown }>>; answers?: unknown } | null;
  const stepOf = (m: EarMode) => {
    const s = raw?.steps?.[m];
    return s && typeof s.at === 'string' && typeof s.step === 'number' ? { step: stepInFile(m, s.step, s.stepId), at: s.at } : NO_PROGRESS.steps[m];
  };
  const answers = Array.isArray(raw?.answers)
    ? raw.answers
        .filter(
          (a): a is EarAnswer & { stepId?: unknown } =>
            !!a && typeof a.id === 'string' && (a.mode === 'notes' || a.mode === 'chords') && typeof a.step === 'number' && typeof a.right === 'boolean' && typeof a.at === 'string',
        )
        .map((a) => ({ id: a.id, mode: a.mode, step: stepInFile(a.mode, a.step, a.stepId), right: a.right, at: a.at }))
    : [];
  return { version: 1, steps: { notes: stepOf('notes'), chords: stepOf('chords') }, answers };
}

export function serializeProgress(p: EarProgress): string {
  const steps = { notes: { ...p.steps.notes, ...stepForFile('notes', p.steps.notes.step) }, chords: { ...p.steps.chords, ...stepForFile('chords', p.steps.chords.step) } };
  const answers = p.answers.map((a) => ({ ...a, ...stepForFile(a.mode, a.step) }));
  return JSON.stringify({ ...p, steps, answers }, null, 2) + '\n';
}
