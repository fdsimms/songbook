import { describe, expect, it } from 'vitest';
import {
  CHORD_STEPS,
  NOTE_STEPS,
  NO_PROGRESS,
  RECENT,
  TO_MOVE_ON,
  answerSound,
  askedSound,
  asksInversions,
  bassSound,
  chordNumberLabel,
  chordTones,
  clampStep,
  compareSound,
  doneSound,
  doneText,
  DONE_EACH,
  degreeOffset,
  earChordNumber,
  firstWrong,
  grade,
  keyName,
  keyScale,
  keySound,
  listedTitle,
  makeQuestion,
  mergeProgress,
  mixUpText,
  nextKey,
  parseChordNumber,
  parseProgress,
  phraseQuestion,
  placeSound,
  questionSound,
  recentScore,
  recordAnswer,
  rightsInRow,
  rightText,
  renderSound,
  resolution,
  resolutionSound,
  resolutionText,
  serializeProgress,
  setStep,
  stepsOf,
  stepSound,
  songChoices,
  stepGroups,
  songPhrases,
  toFrames,
  tonicMidi,
  voiceChord,
  type EarProgress,
  type Finished,
  type Question,
} from '../../src/core/ear';
import { ANALYSIS_RATE, LOWEST_NOTE, hearTake, seeded } from '../../src/core/synth';

function run<T>(g: Generator<number, T>): T {
  for (;;) {
    const s = g.next();
    if (s.done) return s.value;
  }
}

describe('numbers', () => {
  it('reads a step and a chord number', () => {
    expect(degreeOffset('b3')).toBe(3);
    expect(degreeOffset('7')).toBe(11);
    expect(degreeOffset('x')).toBeNull();
    expect(parseChordNumber('6m')).toEqual({ root: 9, quality: 'minor', bass: 9 });
    expect(parseChordNumber('b7')).toEqual({ root: 10, quality: 'major', bass: 10 });
    expect(parseChordNumber('7dim')).toEqual({ root: 11, quality: 'dim', bass: 11 });
    expect(parseChordNumber('1/3')).toEqual({ root: 0, quality: 'major', bass: 4 });
    expect(parseChordNumber('4m/b6')).toEqual({ root: 5, quality: 'minor', bass: 8 });
    expect(parseChordNumber('Em')).toBeNull();
    expect(parseChordNumber('1/x')).toBeNull();
  });

  it('turns a written chord into its root and kind, leaving out sevenths, sus and the bass', () => {
    const G = 7;
    expect(earChordNumber('Em7', G, false)).toBe('6m');
    expect(earChordNumber('D/F#', G, false)).toBe('5');
    expect(earChordNumber('Cmaj7', G, false)).toBe('4');
    expect(earChordNumber('Dsus4', G, false)).toBe('5');
    expect(earChordNumber('Cma7', G, false)).toBe('4');
    expect(earChordNumber('ami7', G, false)).toBe('2m');
    expect(earChordNumber('N.C.', G, false)).toBeNull();
    expect(earChordNumber('F', G, false)).toBe('b7');
    expect(earChordNumber('Bbm', G, false)).toBe('b3m');
    // The real flat sign, and a key written out, read like the plain ones.
    expect(earChordNumber('B♭m', G, false)).toBe('b3m');
    expect(keyScale('A minor')).toBe('minor');
    expect(keyScale('G major')).toBe('major');
    expect(earChordNumber('F#dim', G, false)).toBe('7dim');
    expect(earChordNumber('F#m7b5', G, false)).toBe('7dim');
    expect(earChordNumber('Verse', G, false)).toBeNull();
  });

  it('keeps a bass note only when inversions count and it is in the chord', () => {
    const G = 7;
    expect(earChordNumber('D/F#', G, true)).toBe('5/7');
    expect(earChordNumber('G/B', G, true)).toBe('1/3');
    expect(earChordNumber('C/G', G, true)).toBe('4/1');
    expect(earChordNumber('Am7/C', G, true)).toBe('2m/4');
    expect(earChordNumber('F#dim/A', G, true)).toBe('7dim/2');
    expect(earChordNumber('D/D', G, true)).toBe('5');
    // On a note that isn't in it, as a chord moving over a held bass is.
    expect(earChordNumber('C/D', G, true)).toBe('4');
    expect(earChordNumber('Em/D', G, true)).toBe('6m');
    // What it gives is a number the drill can play.
    expect(parseChordNumber(earChordNumber('F#dim/A', G, true)!)).toEqual({ root: 11, quality: 'dim', bass: 2 });
  });

  it('reads a 7th and a sus chord, and never a plain "57"', () => {
    expect(parseChordNumber('5⁷')).toEqual({ root: 7, quality: 'seven', bass: 7 });
    expect(parseChordNumber('4maj7')).toEqual({ root: 5, quality: 'maj7', bass: 5 });
    expect(parseChordNumber('2m7')).toEqual({ root: 2, quality: 'm7', bass: 2 });
    expect(parseChordNumber('1sus2')).toEqual({ root: 0, quality: 'sus2', bass: 0 });
    expect(parseChordNumber('57')).toBeNull();
    for (const s of CHORD_STEPS) for (const c of s.choices) expect(chordNumberLabel(parseChordNumber(c)!)).toBe(c);
  });

  it('knows a minor key and names keys as people say them', () => {
    expect(keyScale('Em')).toBe('minor');
    expect(keyScale('F#min')).toBe('minor');
    expect(keyScale('Cmaj')).toBe('major');
    expect(keyScale('G')).toBe('major');
    expect(keyName(2, 'major')).toBe('D');
    expect(keyName(10, 'major')).toBe('Bb');
    expect(keyName(6, 'minor')).toBe('F# minor');
  });
});

const noteStep = (id: string) => NOTE_STEPS.findIndex((s) => s.id === id);
const chordStep = (id: string) => CHORD_STEPS.findIndex((s) => s.id === id);

describe('steps', () => {
  it('only asks about answers each step offers, and every answer is one it can read', () => {
    for (const s of NOTE_STEPS) for (const c of s.choices) expect(degreeOffset(c)).not.toBeNull();
    for (const s of CHORD_STEPS) for (const c of s.choices) expect(parseChordNumber(c)).not.toBeNull();
  });

  it('never adds more than one new thing at a time once the first few are known', () => {
    for (const mode of ['notes', 'chords'] as const) {
      const known: Record<string, Set<string>> = {};
      for (const s of stepsOf(mode)) {
        const before = known[s.scale];
        // The first step in a kind of key starts from a few: 1, 3 and 5, or the 1 chord's own three. A minor key's 1, 2, 4 and 5 are the major key's.
        const added = s.choices.filter((c) => !(before ?? new Set(mode === 'notes' ? known.major : [])).has(c));
        if (s.adds) expect(added, s.title).toEqual([s.adds]);
        else expect(added.length, s.title).toBe(before ? 0 : 3);
        known[s.scale] = new Set([...(before ?? []), ...s.choices]);
      }
    }
  });

  it('names each step once, in the order an older version knows them', () => {
    for (const mode of ['notes', 'chords'] as const) {
      const steps = stepsOf(mode);
      expect(new Set(steps.map((s) => s.id)).size).toBe(steps.length);
      expect(new Set(steps.map((s) => s.title)).size).toBe(steps.length);
      const was = steps.map((s) => s.was);
      expect(was).toEqual([...was].sort((a, b) => a - b));
      expect([...new Set(was)]).toEqual(Array.from({ length: mode === 'notes' ? 8 : 7 }, (_, i) => i));
    }
  });

  it('keeps a step within the list', () => {
    expect(clampStep('notes', -3)).toBe(0);
    expect(clampStep('notes', 99)).toBe(NOTE_STEPS.length - 1);
    expect(clampStep('chords', Number.NaN)).toBe(0);
  });
});

describe('questions', () => {
  it('asks only what the step offers, never the same note twice running', () => {
    const rand = seeded(5);
    for (let step = 0; step < NOTE_STEPS.length; step++) {
      for (let n = 0; n < 40; n++) {
        const q = makeQuestion('notes', step, 4, rand, [], []);
        expect(q.answer).toHaveLength(NOTE_STEPS[step].length);
        for (const a of q.answer) expect(NOTE_STEPS[step].choices).toContain(a);
        for (let i = 1; i < q.answer.length; i++) expect(q.answer[i]).not.toBe(q.answer[i - 1]);
        expect(q.midis).toHaveLength(q.answer.length);
      }
    }
  });

  it('puts each note on its step above the tonic, in some octave', () => {
    const rand = seeded(9);
    for (let n = 0; n < 50; n++) {
      const q = makeQuestion('notes', noteStep('b2'), 9, rand, [], []);
      const offset = (((q.midis[0] - tonicMidi(9)) % 12) + 12) % 12;
      expect(offset).toBe(degreeOffset(q.answer[0]));
    }
  });

  it("doesn't ask the last question's answer again when it can help it", () => {
    const rand = seeded(2);
    for (let n = 0; n < 50; n++) expect(makeQuestion('chords', 0, 0, rand, ['4'], []).answer[0]).not.toBe('4');
  });

  /** What a run of questions on one step asks, as the drill does it. */
  function asks(mode: 'notes' | 'chords', step: number, count: number, seed: number): string[] {
    const rand = seeded(seed);
    let recent: string[] = [];
    let previous: string[] = [];
    for (let n = 0; n < count; n++) {
      const q = makeQuestion(mode, step, 0, rand, previous, recent);
      previous = q.answer;
      recent = [...recent, ...q.answer];
    }
    return recent;
  }
  const everyStep = (['notes', 'chords'] as const).flatMap((mode) => stepsOf(mode).map((s, i) => [`${mode}: ${s.title}`, mode, i] as const));

  /** A step's new answer and the chords already known with the same bass. */
  const newOnes = (mode: 'notes' | 'chords', step: number) => {
    const { adds, choices } = stepsOf(mode)[step];
    return adds ? choices.filter((c) => parseChordNumber(c)!.bass === parseChordNumber(adds)!.bass) : [];
  };

  it.each(everyStep)('asks everything on the step within a run or two of questions, whatever the luck: %s', (_name, mode, step) => {
    // What's new takes a third of the questions or more, so the rest take longer to come round.
    const within = newOnes(mode, step).length ? 2 * RECENT : RECENT;
    for (let seed = 1; seed <= 60; seed++) expect(new Set(asks(mode, step, within, seed)).size).toBe(stepsOf(mode)[step].choices.length);
  });

  it.each(everyStep)("doesn't go round in the same order: %s", (_name, mode, step) => {
    const run = asks(mode, step, 300, 3);
    for (const label of stepsOf(mode)[step].choices) {
      const after = new Set(run.flatMap((a, i) => (a === label && i + 1 < run.length ? [run[i + 1]] : [])));
      expect(after.size, label).toBeGreaterThan(1);
    }
  });

  it('asks what a step is for often enough that always missing it never moves you on', () => {
    for (const [name, mode, step] of everyStep) {
      const run = asks(mode, step, 1000, 8);
      for (const label of newOnes(mode, step)) {
        for (let i = 0; i + RECENT <= run.length; i++) {
          expect(run.slice(i, i + RECENT).filter((a) => a === label).length, `${name}: ${label}`).toBeGreaterThan(RECENT - TO_MOVE_ON);
        }
        // But not so often that it's a safe guess.
        expect(run.filter((a) => a === label).length / run.length, `${name}: ${label}`).toBeLessThan(0.4);
      }
    }
  });

  it("doesn't let the bass alone name an inversion, a 7th or a sus chord: another chord on the step has the same one", () => {
    const steps = CHORD_STEPS.flatMap((s, i) => (/[/⁷7s]/.test(s.adds ?? '') && s.adds !== 'b7' && s.adds !== '7dim' ? [i] : []));
    expect(steps).toHaveLength(12);
    for (const step of steps) expect(newOnes('chords', step).length, CHORD_STEPS[step].title).toBeGreaterThan(1);
  });

  it('lists every step once, in order, under a heading that says what its title leaves out', () => {
    for (const mode of ['notes', 'chords'] as const) {
      const groups = stepGroups(mode);
      expect(groups.flatMap((g) => g.steps.map((s) => s.index))).toEqual(stepsOf(mode).map((_, i) => i));
      // One heading for each kind, never the same one twice.
      expect(new Set(groups.map((g) => g.name)).size).toBe(groups.length);
      for (const g of groups) expect(new Set(g.steps.map((s) => listedTitle(s.step))).size).toBe(g.steps.length);
    }
    expect(stepGroups('chords').map((g) => g.name)).toEqual(['In the key', 'In a row', 'Outside the key', 'Inversions', '7ths', 'Sus chords', 'Minor keys', 'No key given']);
    const listed = (id: string) => listedTitle(CHORD_STEPS[chordStep(id)]);
    expect(['b7', 'minor-b7', 'minor-1-4-5', 'two', '1/3', 'find'].map(listed)).toEqual(['Adds b7', 'Adds b7', '1m, 4m and 5', 'Two chords', 'Adds 1/3', 'Find the key yourself']);
  });

  it('uses chords like a song’s to set the key only where the step says', () => {
    const rand = seeded(1);
    expect(makeQuestion('notes', 0, 0, rand, [], []).context).toBe(-1);
    expect(makeQuestion('notes', NOTE_STEPS.length - 1, 0, rand, [], []).context).toBeGreaterThanOrEqual(0);
  });

  it('moves to a new key', () => {
    const rand = seeded(4);
    for (let n = 0; n < 50; n++) expect(nextKey(rand, 3)).not.toBe(3);
  });
});

describe('sounds', () => {
  it('voices chords smoothly above a lower bass on the root', () => {
    const c = voiceChord(60, 'major', 60, null);
    expect(c.notes.map((m) => m % 12).sort()).toEqual([0, 4, 7]);
    expect(c.bass % 12).toBe(0);
    expect(c.bass).toBeLessThan(c.notes[0]);
    const f = voiceChord(65, 'major', 65, c.notes);
    // F after C: no note jumps more than a few semitones.
    expect(Math.max(...f.notes.map((m, i) => Math.abs(m - c.notes[i])))).toBeLessThanOrEqual(5);
  });

  it('plays an inversion as the same chord over another of its notes', () => {
    const asked = (answer: string) => askedSound({ mode: 'chords', step: 0, tonic: 0, scale: 'major', answer: [answer], midis: [], context: -1 }).tones.map((t) => t.midi);
    const [root, inverted] = [asked('1'), asked('1/3')];
    expect(inverted.slice(0, 3)).toEqual(root.slice(0, 3));
    expect(root[3] % 12).toBe(0);
    expect(inverted[3] % 12).toBe(4);
    // The bass is the lowest note in every key, or it wouldn't be an inversion.
    for (const s of CHORD_STEPS)
      for (const answer of s.choices)
        for (let tonic = 0; tonic < 12; tonic++) {
          const tones = askedSound({ mode: 'chords', step: 0, tonic, scale: s.scale, answer: [answer], midis: [], context: -1 }).tones;
          expect(Math.min(...tones.map((t) => t.midi)), answer).toBe(tones[tones.length - 1].midi);
        }
  });

  it('plays the key, then what is asked', () => {
    const q: Question = { mode: 'notes', step: 0, tonic: 0, scale: 'major', answer: ['5'], midis: [67], context: -1 };
    const s = questionSound(q);
    const last = s.tones[s.tones.length - 1];
    expect(last.midi).toBe(67);
    expect(Math.max(...s.tones.filter((t) => t !== last).map((t) => t.at + t.length))).toBeLessThan(last.at);
    expect(s.duration).toBeGreaterThan(last.at + last.length);
    expect(askedSound(q).tones).toHaveLength(1);
    expect(keySound(q).tones.every((t) => t.midi !== 67 || t.level < 0.9)).toBe(true);
  });

  it('can play the bass alone', () => {
    const q = phraseQuestion({ songId: 's', title: 'T', section: null, tonic: 7, scale: 'major', numbers: ['1', '4', '5'], lines: [] });
    expect(bassSound(q).tones).toHaveLength(3);
    expect(chordTones(tonicMidi(7), [{ root: 0, quality: 'major', bass: 0 }], 0, 1).tones).toHaveLength(4);
  });

  it('comes out of the synth as the notes it was written as', () => {
    const q: Question = { mode: 'notes', step: 2, tonic: 2, scale: 'major', answer: ['6'], midis: [tonicMidi(2) + 9], context: -1 };
    const samples = run(renderSound(askedSound(q), ANALYSIS_RATE));
    expect(samples).not.toBeNull();
    const heard = run(hearTake(samples!, ANALYSIS_RATE, 'chords'));
    const loudest = heard.map((f) => f.indexOf(Math.max(...f))).filter((k, j) => heard[j][k] > 0);
    const counts = new Map<number, number>();
    for (const k of loudest) counts.set(k, (counts.get(k) ?? 0) + 1);
    const top = [...counts.entries()].sort((a, b) => b[1] - a[1])[0][0];
    expect(LOWEST_NOTE + top).toBe(q.midis[0]);
  });

  it('marks each tone in the frames it sounds in', () => {
    const frames = toFrames({ tones: [{ midi: 60, at: 0.5, length: 0.5, level: 0.8 }], duration: 1.5 });
    const on = frames.map((f) => f[60 - LOWEST_NOTE]);
    expect(on[0]).toBe(0);
    expect(Math.max(...on)).toBeCloseTo(0.8);
    expect(on[on.length - 1]).toBe(0);
  });
});

describe('hearing the answers once a question is answered', () => {
  const note: Question = { mode: 'notes', step: 2, tonic: 9, scale: 'major', answer: ['6'], midis: [54], context: -1 };
  const chord: Question = { mode: 'chords', step: 4, tonic: 9, scale: 'major', answer: ['b7'], midis: [], context: -1 };
  const run4: Question = { mode: 'chords', step: 3, tonic: 9, scale: 'major', answer: ['1', '6m', '4', '5'], midis: [], context: -1 };
  const midis = (s: { tones: { midi: number }[] }) => s.tones.map((t) => t.midi);

  it("plays the asked step as it was asked, and the others in the same octave's scale", () => {
    // The 6 was asked an octave down, so the whole staircase is.
    expect(midis(stepSound(note, { label: '6', semitones: 9 }))).toEqual([54]);
    expect(midis(stepSound(note, { label: '1', semitones: 0 }))).toEqual([45]);
    expect(midis(stepSound(note, { label: '1', semitones: 12 }))).toEqual([57]);
    expect(midis(stepSound(chord, { label: 'b7', semitones: 10 }))).toEqual(midis(askedSound(chord)));
    expect(midis(stepSound(chord, { label: 'b3', semitones: 3 }))).toEqual(midis(compareSound(chord, 'b3', 0)).slice(0, 4));
  });

  it('plays one of several with the notes it had in the run', () => {
    const all = midis(askedSound(run4));
    for (let i = 0; i < 4; i++) {
      const s = placeSound(run4, i, run4.answer[i]);
      expect(midis(s)).toEqual(all.slice(i * 4, i * 4 + 4));
      expect(s.tones.every((t) => t.at === 0)).toBe(true);
    }
    const notes: Question = { mode: 'notes', step: 4, tonic: 0, scale: 'major', answer: ['2', '7', '1'], midis: [62, 59, 60], context: -1 };
    expect([0, 1, 2].map((i) => midis(placeSound(notes, i, notes.answer[i])))).toEqual([[62], [59], [60]]);
  });

  it('plays what was picked instead as it sounds against the right one', () => {
    const notes: Question = { mode: 'notes', step: 4, tonic: 0, scale: 'major', answer: ['2', '7'], midis: [62, 59], context: -1 };
    expect(midis(placeSound(notes, 1, '5'))).toEqual(midis(compareSound(notes, '5', 1)).slice(0, 1));
    expect(midis(placeSound(run4, 2, '2m'))).toEqual(midis(compareSound(run4, '2m', 2)).slice(0, 4));
    expect(placeSound(run4, 2, '2m').parts).toMatchObject([{ place: 2, step: { label: '2m', semitones: 2 } }]);
  });

  it('lights each one as it sounds', () => {
    expect(stepSound(chord, { label: '4m', semitones: 5 }).parts).toEqual([{ at: 0, length: expect.closeTo(1.33), step: { label: '4m', semitones: 5 }, place: null }]);
    const again = answerSound(run4, false);
    expect(midis(again)).toEqual(midis(askedSound(run4)));
    expect(again.parts!.map((p) => [p.step.label, p.step.semitones, p.place, p.at])).toEqual([['1', 0, 0, 0], ['6m', 9, 1, 1], ['4', 5, 2, 2], ['5', 7, 3, 3]]);
    const compared = compareSound(run4, '2m', 2);
    expect(compared.parts!.map((p) => [p.step.label, p.place])).toEqual([['2m', 2], ['4', 2]]);
    const afterKey = answerSound(run4, true);
    expect(midis(afterKey)).toEqual(midis(questionSound(run4)));
    expect(afterKey.parts!.map((p) => p.step.label)).toEqual(run4.answer);
    for (const s of [again, afterKey, compared, compareSound(note, '3', 0), answerSound(note, true)]) {
      for (const p of s.parts!) expect(s.tones.some((t) => Math.abs(t.at - p.at) < 1e-9 && Math.abs(t.length - p.length) < 1e-9)).toBe(true);
    }
  });

  it("doesn't light anything before the answer, which would give it away", () => {
    for (const q of [note, chord, run4]) for (const s of [questionSound(q), askedSound(q), keySound(q), bassSound(q)]) expect(s.parts).toBeUndefined();
  });
});

describe('resolution', () => {
  it('walks a note home to 1 by the scale', () => {
    expect(resolution('3', 64, 'major').labels).toEqual(['3', '2', '1']);
    expect(resolution('6', 69, 'major')).toEqual({ labels: ['6', '7', '1'], midis: [69, 71, 72] });
    expect(resolution('b3', 63, 'minor').labels).toEqual(['b3', '2', '1']);
    expect(resolution('b2', 61, 'major').labels).toEqual(['b2', '1']);
    expect(resolution('1', 60, 'major').labels).toEqual(['1']);
  });

  it('says the way in words', () => {
    expect(resolutionText('6', 'major')).toBe('6 goes up to 7, then 1.');
    expect(resolutionText('4', 'major')).toBe('4 goes down to 3, 2, then 1.');
    expect(resolutionText('2', 'major')).toBe('2 goes down to 1.');
    expect(resolutionText('1', 'major')).toBe('1 is home.');
  });

  it('plays the last note asked about going home', () => {
    const q: Question = { mode: 'notes', step: 3, tonic: 0, scale: 'major', answer: ['2', '7'], midis: [62, 71], context: -1 };
    expect(resolutionSound(q).tones.map((t) => t.midi)).toEqual([71, 72]);
  });
});

describe('checking', () => {
  it('grades place by place', () => {
    expect(grade(['4', '1', '2m', '5'], ['4', '1', '4m', '5'])).toEqual([true, true, false, true]);
    expect(firstWrong(['4', '1', '2m', '5'], ['4', '1', '4m', '5'])).toBe(2);
    expect(firstWrong(['1'], ['1'])).toBe(-1);
  });

  it('plays the one picked, then the right one', () => {
    const q = { mode: 'notes' as const, tonic: 0, midis: [69], answer: ['6'] };
    expect(compareSound(q, '5', 0).tones.map((t) => t.midi)).toEqual([67, 69]);
    const c = compareSound({ mode: 'chords', tonic: 7, midis: [], answer: ['2m'] }, '4m', 0);
    expect(c.tones).toHaveLength(8);
  });

  it('explains a mix-up only between chords that share two notes', () => {
    expect(mixUpText('2m', '4')).toBe("2m and 4 share two notes, so they're easy to mix up. Listen to the bass: 2m has 2 at the bottom.");
    expect(mixUpText('1', '6m')).not.toBeNull();
    expect(mixUpText('1', '2m')).toBeNull();
  });

  it('says to listen to the bass only when the bass is different', () => {
    expect(mixUpText('1/3', '1')).toBe('1/3 and 1 have the same three notes. Listen to the bass: 1/3 has 3 at the bottom.');
    expect(mixUpText('1/3', '3m')).toBe('1/3 and 3m both have 3 at the bottom. Listen to the notes over it: 1/3 has 1 where 3m has 7.');
    expect(mixUpText('5', '1/5')).toBe('5 and 1/5 both have 5 at the bottom. Listen to the notes over it: 5 has 7 and 2 where 1/5 has 1 and 3.');
    expect(mixUpText('4m', '4')).toBe('4m and 4 both have 4 at the bottom. Listen to the notes over it: 4m has b6 where 4 has 6.');
    expect(mixUpText('5/7', '4/6')).toBeNull();
    expect(mixUpText('1sus4', '1sus2')).toBe('1sus4 and 1sus2 both have 1 at the bottom. Listen to the notes over it: 1sus4 has 4 where 1sus2 has 2.');
    expect(mixUpText('5sus4', '1sus2')).toBe('5sus4 and 1sus2 have the same three notes. Listen to the bass: 5sus4 has 5 at the bottom.');
  });

  it('says which note a 7th adds, whichever of the two it was', () => {
    expect(mixUpText('5⁷', '5')).toBe('5⁷ is 5 with a 4 added. Listen for the extra note.');
    expect(mixUpText('1', '1maj7')).toBe('1maj7 is 1 with a 7 added. Listen for the extra note.');
    expect(mixUpText('4maj7', '6m')).toBe("4maj7 and 6m share three notes, so they're easy to mix up. Listen to the bass: 4maj7 has 4 at the bottom.");
    expect(mixUpText('6m', '4maj7')).toBe("6m and 4maj7 share three notes, so they're easy to mix up. Listen to the bass: 6m has 6 at the bottom.");
  });
});

describe('songPhrases', () => {
  const song = {
    id: 'p',
    title: 'Porch Light',
    key: 'G',
    lyrics: [
      '[Verse 1]',
      '[G]Leave the porch light [Em]on for me',
      "[C]I'll be late but [D]I'll be home",
      '',
      '[Chorus]',
      '[C]All the roads I [G]know by heart',
      '[Am]Lead me back to [D]where you are',
      '[Chorus]',
      '[C]All the roads I [G]know by heart',
      '[Am]Lead me back to [D]where you are',
    ].join('\n'),
  };

  it('joins short lines in a section into runs of chords, and leaves out a run already given', () => {
    const ps = songPhrases(song, false);
    expect(ps.map((p) => p.numbers)).toEqual([
      ['1', '6m', '4', '5'],
      ['4', '1', '2m', '5'],
    ]);
    expect(ps[1].section).toBe('Chorus');
    expect(ps[1].lines).toEqual(['[C]All the roads I [G]know by heart', '[Am]Lead me back to [D]where you are']);
  });

  it('has none without a key, and counts a minor key from its own tonic', () => {
    expect(songPhrases({ ...song, key: '' }, false)).toEqual([]);
    const minor = songPhrases({ id: 'm', title: 'M', key: 'Em', lyrics: '[Em]One [C]two [D]three [B7]four' }, false);
    expect(minor[0].numbers).toEqual(['1m', 'b6', 'b7', '5']);
    expect(minor[0].scale).toBe('minor');
  });

  it('keeps a long line to one question', () => {
    const ps = songPhrases({ id: 'l', title: 'L', key: 'C', lyrics: '[C]a [F]b [G]c [Am]d [Dm]e [Em]f [F]g [G]h [C]i' }, false);
    expect(ps).toHaveLength(1);
    expect(ps[0].numbers).toHaveLength(9);
  });

  it('offers the key’s chords, the usual ones outside it, and any other the line uses', () => {
    expect(songChoices({ scale: 'major', numbers: ['1', '2', 'b7'] }, false)).toEqual({ inKey: ['1', '2m', '3m', '4', '5', '6m'], outside: ['2', 'b3', '4m', 'b6', 'b7'] });
    expect(songChoices({ scale: 'minor', numbers: ['1m'] }, false).inKey).toContain('b3');
  });

  it('asks for the inversions a line has when they count, and offers the usual ones either way', () => {
    const slash = { id: 's', title: 'S', key: 'G', lyrics: '[G]a [D/F#]b [Em]c [C/D]d' };
    expect(songPhrases(slash, false)[0].numbers).toEqual(['1', '5', '6m', '4']);
    expect(songPhrases(slash, true)[0].numbers).toEqual(['1', '5/7', '6m', '4']);
    const plain = songChoices({ scale: 'major', numbers: ['1', '4', '5'] }, true);
    expect(plain.outside).toEqual(['1/3', '1/5', 'b3', '4/6', '4m', '5/7', 'b6', 'b7']);
    // So the staircase never gives away that this line has one.
    expect(songChoices({ scale: 'major', numbers: ['1', '5/7', '6m'] }, true)).toEqual(plain);
    expect(songChoices({ scale: 'minor', numbers: ['1m'] }, true).outside).toEqual(['4', '5', '5/7', 'b3/5', 'b6/1', 'b7/2'].sort((a, b) => parseChordNumber(a)!.root - parseChordNumber(b)!.root));
    expect(songChoices({ scale: 'major', numbers: ['6m/1'] }, true).outside).toContain('6m/1');
  });

  it('counts inversions once their first step has been reached, even when an earlier one is practiced again', () => {
    const now = new Date(2026, 11, 11, 12);
    const first = chordStep('1/3');
    expect(asksInversions(NO_PROGRESS)).toBe(false);
    expect(asksInversions(setStep(NO_PROGRESS, 'chords', first - 1, now))).toBe(false);
    const there = setStep(NO_PROGRESS, 'chords', first, now);
    expect(asksInversions(there)).toBe(true);
    const back = setStep(recordAnswer(there, 'chords', first, true, now, 'a').progress, 'chords', 0, now);
    expect(asksInversions(back)).toBe(true);
    // Notes have steps of their own.
    expect(asksInversions(setStep(NO_PROGRESS, 'notes', NOTE_STEPS.length - 1, now))).toBe(false);
  });
});

describe('progress', () => {
  const now = new Date(2026, 11, 11, 12);
  const at = (i: number) => new Date(now.getTime() + i * 1000);

  function answered(p: EarProgress, rights: boolean[], step = 0) {
    let finished: Finished | null = null;
    rights.forEach((r, i) => {
      const out = recordAnswer(p, 'notes', step, r, at(i), `a${i}`);
      p = out.progress;
      finished = finished ?? out.finished;
    });
    return { p, finished };
  }

  it(`moves on after ${TO_MOVE_ON} of the last ${RECENT} right, and not before`, () => {
    const rights = Array.from({ length: RECENT }, (_, i) => i >= RECENT - TO_MOVE_ON);
    const almost = answered(NO_PROGRESS, rights.slice(0, RECENT - 1));
    expect(almost.finished).toBeNull();
    const done = answered(NO_PROGRESS, rights);
    // The answers that finished it, to show after the count has started over.
    expect(done.finished).toEqual({ step: 0, rights });
    expect(done.p.steps.notes.step).toBe(1);
    expect(recentScore(done.p, 'notes', 0)).toEqual({ right: TO_MOVE_ON, asked: RECENT });
    expect(recentScore(done.p, 'notes', 1)).toEqual({ right: 0, asked: 0 });
  });

  it('starts the count again for someone who goes back to a step', () => {
    const all = Array.from({ length: RECENT }, () => true);
    const passed = answered(NO_PROGRESS, all);
    expect(passed.p.steps.notes.step).toBe(1);
    const back = setStep(passed.p, 'notes', 0, at(60));
    expect(recentScore(back, 'notes', 0)).toEqual({ right: 0, asked: 0 });
    // The answers that passed it the first time don't pass it again at the first answer, right or wrong.
    const wrong = recordAnswer(back, 'notes', 0, false, at(61), 'b1');
    expect(wrong.finished).toBeNull();
    expect(wrong.progress.steps.notes.step).toBe(0);
    const right = recordAnswer(back, 'notes', 0, true, at(61), 'b2');
    expect(right.finished).toBeNull();
    expect(recentScore(right.progress, 'notes', 0)).toEqual({ right: 1, asked: 1 });
    // A step that isn't the one it's on still shows how it went.
    expect(recentScore(passed.p, 'notes', 0)).toEqual({ right: RECENT, asked: RECENT });
  });

  it("doesn't move on from a step that was picked over", () => {
    const all = Array.from({ length: RECENT }, () => true);
    const picked = setStep(NO_PROGRESS, 'notes', 3, now);
    expect(answered(picked, all, 1).finished).toBeNull();
  });

  it('plays a finished step in the key it was just asked in, major or minor', () => {
    const base = tonicMidi(6);
    const major = doneSound({ tonic: 6, scale: 'major' });
    expect(major.tones.slice(0, 4).map((t) => t.midi - base)).toEqual([0, 4, 7, 12]);
    expect(doneSound({ tonic: 6, scale: 'minor' }).tones.slice(0, 4).map((t) => t.midi - base)).toEqual([0, 3, 7, 12]);
    // Then the 1 chord with its bass.
    const chord = major.tones.slice(4);
    expect(chord.every((t) => t.at === 4 * DONE_EACH)).toBe(true);
    expect(new Set(chord.map((t) => (t.midi - base + 24) % 12))).toEqual(new Set([0, 4, 7]));
  });

  it('can finish on a wrong answer, when it is one of the two allowed', () => {
    const rights = Array.from({ length: RECENT }, (_, i) => i < TO_MOVE_ON);
    expect(answered(NO_PROGRESS, rights).finished).toEqual({ step: 0, rights });
  });

  it('finishes the last step once, then starts its count over', () => {
    const last = NOTE_STEPS.length - 1;
    const all = Array.from({ length: RECENT }, () => true);
    const start = setStep(NO_PROGRESS, 'notes', last, now);
    const done = answered(start, all, last);
    expect(done.finished).toEqual({ step: last, rights: all });
    expect(done.p.steps.notes.step).toBe(last);
    expect(doneText('notes', last)).toBe(`All ${NOTE_STEPS.length} steps done.`);
    expect(doneText('notes', 0)).toBe('Step 1 done.');
    // The answer that finished it isn't the first of the new count.
    expect(recentScore(done.p, 'notes', last)).toEqual({ right: 0, asked: 0 });
    const next = recordAnswer(done.p, 'notes', last, true, at(60), 'b1');
    expect(next.finished).toBeNull();
    expect(recentScore(next.progress, 'notes', last)).toEqual({ right: 1, asked: 1 });
  });

  it('counts the right answers in a row, across steps but not with the other kind of question', () => {
    const p = answered(NO_PROGRESS, [true, false, true, true]).p;
    expect(rightsInRow(p, 'notes')).toBe(2);
    expect(rightsInRow(p, 'chords')).toBe(0);
    const on = recordAnswer(recordAnswer(p, 'chords', 0, false, at(30), 'c').progress, 'notes', 1, true, at(31), 'd').progress;
    expect(rightsInRow(on, 'notes')).toBe(3);
    expect(rightText(2, 1)).toBe("That's right.");
    expect(rightText(2, 4)).toBe('4 of 4 right');
    expect(rightText(3, 4)).toBe("That's 3 in a row.");
  });

  it('merges two devices: every answer once, each step as set last', () => {
    const a = recordAnswer(setStep(NO_PROGRESS, 'notes', 2, at(5)), 'notes', 2, true, at(6), 'x').progress;
    const b = recordAnswer(setStep(NO_PROGRESS, 'chords', 1, at(7)), 'chords', 1, false, at(1), 'y').progress;
    const m = mergeProgress(a, b);
    expect(m.answers.map((x) => x.id)).toEqual(['y', 'x']);
    expect(m.steps.notes.step).toBe(2);
    expect(m.steps.chords.step).toBe(1);
    expect(mergeProgress(m, a)).toEqual(m);
    expect(mergeProgress(b, a)).toEqual(m);
  });

  it('reads back what it writes, and the start from a damaged file', () => {
    const p = recordAnswer(NO_PROGRESS, 'chords', 0, true, now, 'z').progress;
    expect(parseProgress(serializeProgress(p))).toEqual(p);
    expect(parseProgress('{"steps":{"notes":{"step":99,"at":"x"}},"answers":[{"id":1}]}')).toEqual({
      ...NO_PROGRESS,
      steps: { ...NO_PROGRESS.steps, notes: { step: NOTE_STEPS.length - 1, at: 'x' } },
    });
  });

  describe('a file from before there were steps between', () => {
    const old = (steps: { notes: number; chords: number }, answers: object[] = []) =>
      JSON.stringify({ version: 1, steps: { notes: { step: steps.notes, at: 't' }, chords: { step: steps.chords, at: 't' } }, answers });

    it('goes on from the first of the steps that one became, with its answers', () => {
      const outside = parseProgress(old({ notes: 1, chords: 4 }, [{ id: 'a', mode: 'chords', step: 4, right: true, at: 'u' }]));
      expect(outside.steps.notes.step).toBe(noteStep('2'));
      expect(outside.steps.chords.step).toBe(chordStep('b7'));
      expect(recentScore(outside, 'chords', chordStep('b7'))).toEqual({ right: 1, asked: 1 });
      const later = parseProgress(old({ notes: 7, chords: 3 }));
      expect(later.steps.notes.step).toBe(noteStep('find'));
      expect(later.steps.chords.step).toBe(chordStep('four'));
    });

    it('is still written in a way that version reads', () => {
      const file = JSON.parse(serializeProgress(recordAnswer(setStep(NO_PROGRESS, 'chords', chordStep('b6'), now), 'chords', chordStep('b6'), true, now, 'a').progress));
      expect(file.steps.chords).toEqual({ step: 4, stepId: 'b6', at: now.toISOString() });
      expect(file.answers[0]).toMatchObject({ mode: 'chords', step: 4, stepId: 'b6' });
    });

    it('takes the step that version moved to, over the name it left beside it', () => {
      const file = JSON.parse(serializeProgress(setStep(NO_PROGRESS, 'chords', chordStep('b6'), now)));
      file.steps.chords.step = 5;
      expect(parseProgress(JSON.stringify(file)).steps.chords.step).toBe(chordStep('minor-1-4-5'));
    });

    it('takes a step from a newer version as the nearest one here', () => {
      const file = JSON.parse(old({ notes: 0, chords: 3 }));
      file.steps.chords.stepId = 'not here yet';
      expect(parseProgress(JSON.stringify(file)).steps.chords.step).toBe(chordStep('four'));
    });
  });
});
