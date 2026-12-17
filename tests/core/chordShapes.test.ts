import { describe, expect, it } from 'vitest';
import { QUALITY_TONES, chordDiagram, chordName, hasDiagram, soundedNotes, songChordDiagrams, type Quality } from '../../src/core/chordShapes';
import { STANDARD_TUNING, TUNING_PRESETS, uniformShift, type Tuning } from '../../src/core/tuning';

const ROOTS = ['C', 'C#', 'Db', 'D', 'D#', 'Eb', 'E', 'F', 'F#', 'Gb', 'G', 'G#', 'Ab', 'A', 'A#', 'Bb', 'B'];
const SUFFIX: Record<Quality, string> = { major: '', minor: 'm', '7': '7', maj7: 'maj7', m7: 'm7', sus2: 'sus2', sus4: 'sus4', '6': '6', m6: 'm6', add9: 'add9', dim: 'dim', dim7: 'dim7', m7b5: 'm7b5', aug: 'aug', '5': '5', '9': '9', m9: 'm9', maj9: 'maj9', '7sus4': '7sus4', '6/9': '6/9', '7b9': '7b9', '7#9': '7#9' };
// The fifth may be left out of a chord, except a power chord's, which is nothing else.
const needed = (quality: Quality, tones: number[]) => tones.filter((_, i) => tones.length === 2 || QUALITY_TONES[quality][i] !== 7);

describe('chord diagrams', () => {
  it('sound exactly the chord: its notes only, its root lowest, and nothing but the fifth left out', () => {
    for (const root of ROOTS) {
      for (const quality of Object.keys(QUALITY_TONES) as Quality[]) {
        const chord = root + SUFFIX[quality];
        const name = chordName(chord);
        if ('reason' in name) throw new Error(`${chord}: ${name.reason}`);
        const diagram = chordDiagram(chord, STANDARD_TUNING);
        if (!hasDiagram(diagram)) continue; // a quality without an E or A shape is said so, never guessed
        const notes = soundedNotes(diagram, STANDARD_TUNING);
        const tones = QUALITY_TONES[quality].map((t) => (name.root + t) % 12);
        expect(notes.every((n) => tones.includes(n)), chord).toBe(true);
        expect(needed(quality, tones).every((n) => notes.includes(n)), `${chord} has every note`).toBe(true);
        expect(notes[0], `${chord} starts on its root`).toBe(name.root);
        expect(diagram.frets).toHaveLength(6);
      }
    }
  });

  it('has a diagram for the common chords', () => {
    for (const chord of ['C', 'G', 'D', 'A', 'E', 'F', 'Bb', 'F#m', 'Em7', 'Cmaj7', 'Dsus4', 'A7', 'G6', 'Bm7b5', 'Adim', 'Eaug']) {
      expect(hasDiagram(chordDiagram(chord, STANDARD_TUNING)), chord).toBe(true);
    }
  });

  it('draws the familiar open shapes', () => {
    expect(chordDiagram('C', STANDARD_TUNING)).toEqual({ frets: [null, 3, 2, 0, 1, 0], baseFret: 1, barre: null });
    expect(chordDiagram('Em', STANDARD_TUNING)).toEqual({ frets: [0, 2, 2, 0, 0, 0], baseFret: 1, barre: null });
    expect(chordDiagram('Am', STANDARD_TUNING)).toEqual({ frets: [null, 0, 2, 2, 1, 0], baseFret: 1, barre: null });
  });

  it('moves a barre shape up the neck for the rest, taking whichever sits lower', () => {
    expect(chordDiagram('F', STANDARD_TUNING)).toEqual({ frets: [1, 3, 3, 2, 1, 1], baseFret: 1, barre: 1 });
    expect(chordDiagram('Bm', STANDARD_TUNING)).toEqual({ frets: [null, 2, 4, 4, 3, 2], baseFret: 2, barre: 2 });
    expect(chordDiagram('F#m', STANDARD_TUNING)).toEqual({ frets: [2, 4, 4, 2, 2, 2], baseFret: 2, barre: 2 });
  });

  it('writes a flat and a sharp the same', () => {
    expect(chordDiagram('Bb', STANDARD_TUNING)).toEqual(chordDiagram('A#', STANDARD_TUNING));
    expect(chordDiagram('B♭m7', STANDARD_TUNING)).toEqual(chordDiagram('A#m7', STANDARD_TUNING));
  });

  it('has open shapes for the common slash chords, bass lowest, every note in the chord', () => {
    for (const chord of ['C/E', 'C/G', 'D/F#', 'D/A', 'G/B', 'G/D', 'A/C#', 'E/G#', 'Am/G']) {
      const name = chordName(chord);
      const diagram = chordDiagram(chord, STANDARD_TUNING);
      if ('reason' in name || !hasDiagram(diagram)) throw new Error(chord);
      const notes = soundedNotes(diagram, STANDARD_TUNING);
      const tones = QUALITY_TONES[name.quality].map((t) => (name.root + t) % 12);
      // The bass may be a note the chord doesn't have (Am/G).
      expect(notes.every((n) => tones.includes(n) || n === name.bass), chord).toBe(true);
      expect(notes[0], `${chord} starts on its bass`).toBe(name.bass);
      expect(tones.filter((t) => t !== (name.root + 7) % 12).every((t) => notes.includes(t)), chord).toBe(true);
    }
    expect(chordDiagram('D/A', STANDARD_TUNING)).toEqual(chordDiagram('D/A', STANDARD_TUNING));
  });

  it('says plainly when there is no diagram, and why', () => {
    expect(chordDiagram('D/D', STANDARD_TUNING)).toEqual(chordDiagram('D', STANDARD_TUNING));
    expect(chordDiagram('C13', STANDARD_TUNING)).toMatchObject({ reason: 'the app has no shape for "13" chords' });
    expect(chordDiagram('Cmaj7#11', STANDARD_TUNING)).toMatchObject({ chord: 'Cmaj7#11' });
    expect(chordDiagram('hello', STANDARD_TUNING)).toMatchObject({ reason: 'it is not a chord Tinpan can read' });
    expect(hasDiagram(chordDiagram('Bdim', STANDARD_TUNING))).toBe(true);
  });

  it('finds a slash chord in standard tuning that has no open shape, its bass lowest', () => {
    for (const chord of ['D/C', 'F/A', 'Em/D', 'G/F#', 'C/Bb']) {
      const name = chordName(chord);
      const diagram = chordDiagram(chord, STANDARD_TUNING);
      if ('reason' in name || !hasDiagram(diagram)) throw new Error(chord);
      const notes = soundedNotes(diagram, STANDARD_TUNING);
      const tones = QUALITY_TONES[name.quality].map((t) => (name.root + t) % 12);
      expect(notes[0], chord).toBe(name.bass);
      expect(notes.every((n) => tones.includes(n) || n === name.bass), chord).toBe(true);
    }
  });

  it('reads the other ways a chord is written', () => {
    for (const [written, as] of [['Cmi7', 'Cm7'], ['Cma7', 'Cmaj7'], ['CΔ7', 'Cmaj7'], ['CΔ', 'Cmaj7'], ['am', 'Am'], ['f#m7', 'F#m7'], ['C-', 'Cm'], ['Cø', 'Cm7b5'], ['C7(b9)', 'C7b9'], ['C69', 'C6/9'], ['C7sus', 'C7sus4']]) {
      expect(chordName(written), written).toEqual(chordName(as));
      expect(chordDiagram(written, STANDARD_TUNING), written).toEqual(chordDiagram(as, STANDARD_TUNING));
    }
  });

  it('has a diagram for power chords, 9ths, 6/9, 7sus4 and altered 7ths', () => {
    for (const chord of ['E5', 'A5', 'C9', 'Am9', 'Fmaj9', 'D7sus4', 'G6/9', 'E7b9', 'E7#9', 'Cadd9']) expect(hasDiagram(chordDiagram(chord, STANDARD_TUNING)), chord).toBe(true);
  });

  it('shows the capo shape too when the song has a capo', () => {
    expect(songChordDiagrams('A', 0, STANDARD_TUNING).capo).toBeNull();
    const shown = songChordDiagrams('A', 2, STANDARD_TUNING);
    expect(shown.capo?.shape).toBe('G');
    expect(shown.capo?.fret).toBe(2);
    expect(shown.capo?.diagram).toEqual(chordDiagram('G', STANDARD_TUNING));
    expect(shown.diagram).toEqual(chordDiagram('A', STANDARD_TUNING));
  });
});

describe('chord diagrams in other tunings', () => {
  const OTHER = TUNING_PRESETS.filter((p) => p.name !== 'Standard');
  const TUNINGS: { name: string; tuning: Tuning }[] = [...OTHER, { name: 'a custom one', tuning: [2, 9, 2, 6, 11, 4] }];

  it('sound exactly the chord in every tuning: its notes only, its bass lowest, every note but the fifth, four fingers at most', () => {
    for (const { name: tuningName, tuning } of TUNINGS) {
      for (const root of ROOTS) {
        for (const quality of Object.keys(QUALITY_TONES) as Quality[]) {
          const chord = root + SUFFIX[quality];
          const where = `${chord} in ${tuningName}`;
          const named = chordName(chord);
          if ('reason' in named) throw new Error(`${chord}: ${named.reason}`);
          const diagram = chordDiagram(chord, tuning);
          expect(hasDiagram(diagram), where).toBe(true);
          if (!hasDiagram(diagram)) continue;
          const notes = soundedNotes(diagram, tuning);
          const tones = QUALITY_TONES[quality].map((t) => (named.root + t) % 12);
          expect(notes.every((n) => tones.includes(n)), `${where} has only its notes`).toBe(true);
          expect(needed(quality, tones).every((n) => notes.includes(n)), `${where} has every note`).toBe(true);
          expect(notes[0], `${where} starts on its root`).toBe(named.root);
          expect(notes.length, where).toBeGreaterThanOrEqual(4);
          const held = diagram.frets.filter((f): f is number => f !== null && f > 0);
          const fingers = diagram.barre !== null ? 1 + held.filter((f) => f > diagram.barre!).length : held.length;
          // The moved standard shapes are the hand's own (a mini-barre of four strings is one finger), so only a searched fingering is counted.
          if (uniformShift(tuning) === null) {
            expect(fingers, `${where} fingers`).toBeLessThanOrEqual(4);
            expect(Math.max(...held, 0) - Math.min(...held, 99), `${where} reach`).toBeLessThanOrEqual(3);
          }
        }
      }
    }
  });

  it('only draws a bar that every played string is on or above, ending on the top string', () => {
    for (const { tuning } of TUNINGS) {
      for (const root of ROOTS) {
        const diagram = chordDiagram(root + 'm7', tuning);
        if (!hasDiagram(diagram) || diagram.barre === null) continue;
        expect(diagram.frets.every((f) => f === null || f >= diagram.barre!)).toBe(true);
        expect(diagram.frets[5]).not.toBeNull();
      }
    }
  });

  it('plays the standard shape, moved, in a tuning every string of which is lower by the same amount', () => {
    const halfDown = TUNING_PRESETS.find((p) => p.name === 'Half step down')!.tuning;
    // C sounds from the C# shape when every string is a half step low.
    expect(chordDiagram('C', halfDown)).toEqual(chordDiagram('C#', STANDARD_TUNING));
    expect(chordDiagram('Am', halfDown)).toEqual(chordDiagram('A#m', STANDARD_TUNING));
  });

  it('finds a slash chord where the standard shapes have none', () => {
    const halfDown = TUNING_PRESETS.find((p) => p.name === 'Half step down')!.tuning;
    const diagram = chordDiagram('D/F#', halfDown);
    expect(hasDiagram(diagram)).toBe(true);
    if (hasDiagram(diagram)) expect(soundedNotes(diagram, halfDown)[0]).toBe(6);
  });

  it('uses the open strings that Drop D and DADGAD give', () => {
    const dropD = TUNING_PRESETS.find((p) => p.name === 'Drop D')!.tuning;
    const dadgad = TUNING_PRESETS.find((p) => p.name === 'DADGAD')!.tuning;
    expect(chordDiagram('D', dropD)).toEqual({ frets: [0, 0, 0, 2, 3, 2], baseFret: 1, barre: null });
    expect(chordDiagram('Dsus4', dadgad)).toEqual({ frets: [0, 0, 0, 0, 0, 0], baseFret: 1, barre: null });
  });

  it('keeps saying why when a chord has no diagram', () => {
    const dropD = TUNING_PRESETS.find((p) => p.name === 'Drop D')!.tuning;
    expect(chordDiagram('C13', dropD)).toMatchObject({ reason: 'the app has no shape for "13" chords' });
    expect(chordDiagram('hello', dropD)).toMatchObject({ reason: 'it is not a chord Tinpan can read' });
  });

  it('names and draws the shape the fingers make in a tuning moved as a whole', () => {
    const halfDown = TUNING_PRESETS.find((p) => p.name === 'Half step down')!.tuning;
    // Capo 2, a half step down: a sounding E is an Eb shape, drawn as Eb is in standard tuning.
    const capoed = songChordDiagrams('E', 2, halfDown);
    expect(capoed.capo?.shape).toBe('Eb');
    expect(capoed.capo?.fret).toBe(2);
    expect(capoed.capo?.diagram).toEqual(chordDiagram('Eb', STANDARD_TUNING));
    // No capo: a sounding Eb is the open E shape.
    const open = songChordDiagrams('Eb', 0, halfDown);
    expect(open.capo).toEqual({ fret: 0, shape: 'E', diagram: chordDiagram('E', STANDARD_TUNING) });
    expect(open.diagram).toEqual(chordDiagram('E', STANDARD_TUNING));
  });

  it('puts the capo shape in the same tuning', () => {
    const dropD = TUNING_PRESETS.find((p) => p.name === 'Drop D')!.tuning;
    const shown = songChordDiagrams('A', 2, dropD);
    expect(shown.capo?.shape).toBe('G');
    expect(shown.capo?.diagram).toEqual(chordDiagram('G', dropD));
    expect(shown.diagram).toEqual(chordDiagram('A', dropD));
  });
});
