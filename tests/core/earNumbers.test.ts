import { describe, expect, it } from 'vitest';
import { DEGREES, keyTonic } from '../../src/core/chords';
import { CHORD_STEPS, NOTE_STEPS, stepsOf, type EarMode, type Scale } from '../../src/core/ear';
import { answerNote, earHint, numberName, numberNote, numbersHelp, numberSound, spokenName } from '../../src/core/earNumbers';
import { parseHintsSeen, type HintId } from '../../src/core/hints';

const A = 9;
const TONICS = Array.from({ length: 12 }, (_, i) => i);
const MODES: EarMode[] = ['notes', 'chords'];
const SCALES: Scale[] = ['major', 'minor'];

describe('numberName', () => {
  it('names the chords of a key and the ones outside it', () => {
    const names = (labels: string[], tonic: number, scale: Scale = 'major') => labels.map((l) => numberName('chords', l, tonic, scale));
    expect(names(['1', '2m', '3m', '4', '5', '6m', '7dim'], A)).toEqual(['A major', 'B minor', 'C# minor', 'D major', 'E major', 'F# minor', 'G# dim']);
    expect(names(['b3', '4m', 'b6', 'b7'], A)).toEqual(['C major', 'D minor', 'F major', 'G major']);
    expect(names(['1m', 'b3', '4m', '5', 'b6', 'b7'], 6, 'minor')).toEqual(['F# minor', 'A major', 'B minor', 'C# major', 'D major', 'E major']);
  });

  it('names a note without a kind', () => {
    expect(numberName('notes', 'b3', A, 'major')).toBe('C');
    expect(numberName('notes', '3', A, 'major')).toBe('C#');
  });

  it("spells a flat by its number's letter, whatever the key is written with", () => {
    expect(numberName('notes', 'b3', 7, 'major')).toBe('Bb');
    expect(numberName('notes', 'b6', 2, 'major')).toBe('Bb');
    expect(numberName('notes', 'b7', 0, 'major')).toBe('Bb');
    expect(numberName('notes', '7', 4, 'major')).toBe('D#');
  });

  it('writes a plain letter where the exact spelling would be Cb, Fb or E#', () => {
    expect(numberName('notes', 'b6', 3, 'major')).toBe('B');
    expect(numberName('notes', 'b3', 1, 'major')).toBe('E');
    expect(numberName('notes', '7', 6, 'major')).toBe('F');
  });

  it('is the right pitch, written with one mark at most, in every key', () => {
    for (const scale of SCALES)
      for (const tonic of TONICS)
        DEGREES.forEach((d, i) => {
          const name = numberName('notes', d, tonic, scale);
          expect(name, `${d} in ${tonic} ${scale}`).toMatch(/^[A-G][#b]?$/);
          expect(keyTonic(name), `${d} in ${tonic} ${scale}`).toBe((tonic + i) % 12);
        });
  });

  it('is said in words', () => {
    expect(spokenName('C# minor')).toBe('C sharp minor');
    expect(spokenName('Bb major')).toBe('B flat major');
    expect(spokenName('G# dim')).toBe('G sharp diminished');
    expect(spokenName('E')).toBe('E');
  });
});

describe('what is different about a number', () => {
  it('says how far down a flat is, and which chords have changed kind', () => {
    expect(numberNote('chords', 'major', 'b3')).toBe('A half step below 3');
    expect(numberNote('chords', 'major', '4m')).toBe('The 4 chord, but minor');
    expect(numberNote('chords', 'minor', '5')).toBe('The 5 chord, but major');
    expect(numberNote('notes', 'major', 'b2')).toBe('A half step below 2');
  });

  it("says nothing for the key's own", () => {
    for (const l of ['1', '2m', '4', '7dim']) expect(numberNote('chords', 'major', l)).toBeNull();
    for (const l of ['1m', '4m', '5m']) expect(numberNote('chords', 'minor', l)).toBeNull();
    expect(numberNote('notes', 'major', '4')).toBeNull();
    expect(answerNote('major', '6m')).toBeUndefined();
  });

  it('spells out the b under an answer', () => {
    expect(answerNote('major', 'b3')).toBe('Flat 3: a half step below 3.');
    expect(answerNote('major', '4m')).toBe('The 4 chord, but minor.');
  });
});

describe('numbersHelp', () => {
  it('covers every answer the steps ask for', () => {
    for (const mode of MODES)
      for (const s of stepsOf(mode)) {
        const { inKey, outside } = numbersHelp(mode, s.scale);
        for (const c of s.choices) expect([...inKey, ...outside], `${mode}: ${s.title}`).toContain(c);
      }
  });

  it('explains each one from outside the key, and lists nothing twice', () => {
    for (const mode of MODES)
      for (const scale of SCALES) {
        const { inKey, outside } = numbersHelp(mode, scale);
        for (const l of outside) expect(numberNote(mode, scale, l), l).not.toBeNull();
        expect(new Set([...inKey, ...outside]).size).toBe(inKey.length + outside.length);
      }
  });

  it("counts from the key's own home", () => {
    expect(numbersHelp('chords', 'major').intro).toContain("1 is the key's home chord");
    expect(numbersHelp('chords', 'minor').intro).toContain("1m is the key's home chord");
    expect(numbersHelp('notes', 'minor').intro).toContain("1 is the key's home note");
  });
});

it('plays a number alone', () => {
  expect(numberSound('notes', 'b3', A, 'major').tones.map((t) => t.midi)).toEqual([60]);
  const chord = numberSound('chords', 'b3', A, 'major').tones;
  expect(chord).toHaveLength(4);
  expect([...new Set(chord.map((t) => t.midi % 12))].sort((a, b) => a - b)).toEqual([0, 4, 7]);
});

describe('earHint', () => {
  const text = (h: ReturnType<typeof earHint>) => h?.hint.lines.map((l) => l.text) ?? [];
  /** The first step like this one, wherever it is among them. */
  const stepWith = (mode: EarMode, scale: Scale, flat: boolean) => stepsOf(mode).findIndex((s) => s.context === 'cadence' && s.scale === scale && s.choices.some((c) => c.startsWith('b')) === flat);

  it('says what the numbers are the first time, with an example in this key', () => {
    const h = earHint('chords', 0, A, []);
    expect(h?.id).toBe('earChords');
    expect(text(h)).toContain('In A, 1 is A, 4 is D and 5 is E.');
    expect(text(earHint('notes', 0, 0, []))).toContain('In C, 1 is C, 3 is E and 5 is G.');
    expect(text(earHint('chords', stepWith('chords', 'minor', true), A, []))).toContain('In A minor, 1m is A minor, 4m is D minor and 5 is E.');
  });

  it('says what a flat is on the first step with one, after the first note is put away', () => {
    const step = stepWith('chords', 'major', true);
    expect(earHint('chords', step, A, [])?.id).toBe('earChords');
    expect(earHint('chords', step, A, ['earChords'])?.id).toBe('earFlats');
    expect(earHint('chords', step, A, ['earChords', 'earFlats'])).toBeNull();
    expect(earHint('chords', 0, A, ['earChords'])).toBeNull();
    // Once in either drill is enough for the flat, but each says what its own numbers are.
    expect(earHint('notes', stepWith('notes', 'minor', true), A, ['earFlats'])?.id).toBe('earNotes');
  });

  it("gives the flat's example with one the step asks about", () => {
    const step = stepWith('chords', 'major', true);
    const flat = CHORD_STEPS[step].choices.find((c) => c.startsWith('b'))!;
    const [first, example] = text(earHint('chords', step, A, ['earChords']));
    expect(first).toBe(`${flat} is a major chord, a half step below ${flat[1]}.`);
    expect(example).toBe(`In A, ${flat[1]} is ${numberName('notes', flat[1], A, 'major')} and ${flat} is ${numberName('notes', flat, A, 'major')}.`);
  });

  it('never gives away the key where finding it is the question', () => {
    for (const mode of MODES) {
      const find = stepsOf(mode).findIndex((s) => s.context === 'song');
      expect(find).toBeGreaterThan(0);
      expect(earHint(mode, find, A, [])).toBeNull();
    }
  });

  it('is remembered once put away', () => {
    const ids: HintId[] = ['earNotes', 'earChords', 'earFlats'];
    expect(parseHintsSeen([...ids, 'gone'])).toEqual(ids);
  });
});

it('follows the copy rules', () => {
  const said: string[] = [];
  for (const mode of MODES) {
    for (const scale of SCALES) {
      const h = numbersHelp(mode, scale);
      said.push(h.intro, h.footer, ...h.marks.map((m) => m.text));
    }
    for (let step = 0; step < (mode === 'notes' ? NOTE_STEPS : CHORD_STEPS).length; step++)
      for (const seen of [[], ['earNotes', 'earChords']] as HintId[][]) {
        const hint = earHint(mode, step, A, seen)?.hint;
        if (hint) said.push(hint.title!, ...hint.lines.map((l) => l.text));
      }
  }
  expect(said.length).toBeGreaterThan(20);
  for (const s of said) expect(s).not.toMatch(/—|–| · /);
});
