import { describe, expect, it } from 'vitest';
import {
  HARMONY_CHOICES,
  HARMONY_SCALES,
  harmonyHint,
  harmonyKeyLine,
  harmonyNote,
  harmonyRefusal,
  harmonyShifts,
  harmonyStart,
  harmonyTakeName,
  harmonyTakeNote,
  harmonyWithPitch,
  songHasKey,
  type HarmonySettings,
} from '../../src/core/harmony';
import { addTrack, newSong, newTrack } from '../../src/core/song';
import { TUNE_ANALYSIS_RATE, TUNE_HOP, scaleNotes, trackPitch, tuneStart } from '../../src/core/tune';
import { detectPitch } from '../../src/core/tuner';
import type { Song } from '../../src/core/types';

const NOW = new Date(2026, 11, 15, 12);
const RATE = 44100;
const FRAME = TUNE_HOP / TUNE_ANALYSIS_RATE;
const G = 7;

function run<T>(g: Generator<number, T>): T {
  for (;;) {
    const s = g.next();
    if (s.done) return s.value;
  }
}

/** A voice-like tone: a fundamental with falling overtones. */
function voice(hz: number, seconds: number, rate: number): Float32Array {
  const out = new Float32Array(Math.round(seconds * rate));
  for (let i = 0; i < out.length; i++) {
    let v = 0;
    for (let h = 1; h <= 6; h++) v += Math.sin((2 * Math.PI * hz * h * i) / rate) / h;
    out[i] = 0.25 * v;
  }
  return out;
}

const hzOf = (midi: number) => 440 * 2 ** ((midi - 69) / 12);
const midiOf = (hz: number) => 69 + 12 * Math.log2(hz / 440);
const pitchIn = (samples: Float32Array, rate: number, at: number) => midiOf(detectPitch(samples.subarray(Math.round(at * rate), Math.round(at * rate) + 2048), rate)!.frequency);
const harmony = (changes: Partial<HarmonySettings> = {}): HarmonySettings => ({ tonic: G, scale: 'major', interval: 'third', direction: 'above', ...changes });
const frames = (...midi: number[]) => Float32Array.from(midi);

describe('the scales and choices', () => {
  it('offers only the seven-note scales', () => {
    expect(HARMONY_SCALES).toEqual(['major', 'minor', 'dorian', 'phrygian', 'lydian', 'mixolydian', 'locrian']);
  });

  it('offers a third, a fifth and an octave, each above and below', () => {
    expect(HARMONY_CHOICES.map((c) => c.label)).toEqual(['Third above', 'Third below', 'Fifth above', 'Fifth below', 'Octave above', 'Octave below']);
  });
});

describe('the harmony note', () => {
  const gMajor = scaleNotes(G, 'major');

  it('counts a third and a fifth in the scale, so a third is major or minor as the key has it', () => {
    // G4 is 67: a third above is B4 (four semitones), from A4 it's C5 (three).
    expect(harmonyNote(67, gMajor, harmony())).toBe(71);
    expect(harmonyNote(69, gMajor, harmony())).toBe(72);
    expect(harmonyNote(67, gMajor, harmony({ interval: 'fifth' }))).toBe(74);
    // From B4 a fifth above is F#5, the key's, not F; from F#4 it's C5, the key's, not C#.
    expect(harmonyNote(71, gMajor, harmony({ interval: 'fifth' }))).toBe(78);
    expect(harmonyNote(66, gMajor, harmony({ interval: 'fifth' }))).toBe(72);
  });

  it('goes below as well', () => {
    expect(harmonyNote(71, gMajor, harmony({ direction: 'below' }))).toBe(67);
    expect(harmonyNote(67, gMajor, harmony({ direction: 'below' }))).toBe(64);
    expect(harmonyNote(67, gMajor, harmony({ interval: 'fifth', direction: 'below' }))).toBe(60);
  });

  it('moves an octave by twelve whatever the key', () => {
    expect(harmonyNote(67, gMajor, harmony({ interval: 'octave' }))).toBe(79);
    expect(harmonyNote(67, gMajor, harmony({ interval: 'octave', direction: 'below' }))).toBe(55);
  });
});

describe('how far to move', () => {
  it("moves each frame by its note's distance to the harmony, keeping how it was sung", () => {
    // G4 sung 20 cents flat: the harmony is B4, 20 cents flat too.
    const shift = harmonyShifts(frames(66.8, 66.8, 66.8), harmony(), FRAME);
    expect([...shift].map((v) => +v.toFixed(3))).toEqual([4, 4, 4]);
  });

  it('moves nothing where nothing is sung, and starts each note at its full move', () => {
    const shift = harmonyShifts(frames(67, NaN, 69), harmony(), FRAME);
    expect([...shift]).toEqual([4, 0, 3]);
  });

  it('eases a change of move from one note to the next', () => {
    const shift = harmonyShifts(frames(67, 67, 69, 69, 69, 69, 69, 69), harmony(), FRAME);
    expect(shift[2]).toBeLessThan(4);
    expect(shift[2]).toBeGreaterThan(3);
    expect(shift[7]).toBeCloseTo(3, 1);
  });

  it("holds a note sung between two rather than flipping the harmony back and forth", () => {
    // Between A (69) and B (71), wobbling just either side of the middle.
    const shift = harmonyShifts(frames(69.9, 70.1, 69.9, 70.1), harmony(), FRAME);
    expect(new Set([...shift].map((v) => v.toFixed(3))).size).toBe(1);
  });
});

describe('moving the pitch', () => {
  it('sings a sung note a third above, in the key', () => {
    const sung = voice(hzOf(67), 1, RATE);
    const low = voice(hzOf(67), 1, TUNE_ANALYSIS_RATE);
    const [out] = run(harmonyWithPitch(run(trackPitch(low)), TUNE_ANALYSIS_RATE, [sung], RATE, harmony()));
    expect(out.length).toBe(sung.length);
    expect(pitchIn(out, RATE, 0.5)).toBeCloseTo(71, 0);
  });

  it('sings a fifth below, and moves each channel of a stereo take the same way', () => {
    const sung = voice(hzOf(69), 1, RATE);
    const low = voice(hzOf(69), 1, TUNE_ANALYSIS_RATE);
    const [left, right] = run(harmonyWithPitch(run(trackPitch(low)), TUNE_ANALYSIS_RATE, [sung, Float32Array.from(sung)], RATE, harmony({ interval: 'fifth', direction: 'below' })));
    // A4 a fifth below in G major is D4.
    expect(pitchIn(left, RATE, 0.5)).toBeCloseTo(62, 0);
    expect([...right]).toEqual([...left]);
  });
});

describe('where the form starts', () => {
  const song = (key: string): Song => ({ ...newSong('Song', NOW), key });

  it("starts a third above in the song's key", () => {
    expect(harmonyStart(song('G'), { id: 't' })).toEqual(harmony());
    expect(harmonyStart(song('Em'), { id: 't' })).toEqual(harmony({ tonic: 4, scale: 'minor' }));
    expect(harmonyStart(song('G mixolydian'), { id: 't' })).toEqual(harmony({ tonic: 7, scale: 'mixolydian' }));
    expect(harmonyStart(song('D dorian'), { id: 't' })).toEqual(harmony({ tonic: 2, scale: 'dorian' }));
  });

  it('starts in C major without a key', () => {
    expect(harmonyStart(song(''), { id: 't' })).toEqual(harmony({ tonic: 0 }));
    expect(songHasKey('')).toBe(false);
    expect(songHasKey('Bb')).toBe(true);
  });

  it('starts in the key a track playing the take is tuned to, a pentatonic read as its major or minor', () => {
    const track = { ...newTrack('Vocal', NOW), clips: [{ id: 'c', takeId: 't', start: 0, offset: 0, length: 4 }], tune: { ...tuneStart('A'), scale: 'minorPentatonic' as const, on: true } };
    const s = addTrack(song('G'), track, NOW);
    expect(harmonyStart(s, { id: 't' })).toEqual(harmony({ tonic: 9, scale: 'minor' }));
    // A take the tuned track doesn't play starts from the song's key.
    expect(harmonyStart(s, { id: 'other' })).toEqual(harmony());
  });
});

describe('words', () => {
  it("says which key it's in, and when that's the song's", () => {
    expect(harmonyKeyLine(harmony(), 'G')).toBe("In G major, the song's key");
    expect(harmonyKeyLine(harmony({ tonic: 4, scale: 'minor' }), 'G')).toBe('In E minor');
    expect(harmonyKeyLine(harmony({ tonic: 0 }), '')).toBe('In C major');
  });

  it('spells out where each note goes', () => {
    expect(harmonyHint(harmony())).toBe('Each note moves to the note of G major a third above it: G to B, A to C, B to D, C to E, D to F#, E to G, F# to A.');
    expect(harmonyHint(harmony({ interval: 'fifth', direction: 'below' }))).toBe('Each note moves to the note of G major a fifth below it: G to C, A to D, B to E, C to F#, D to G, E to A, F# to B.');
    expect(harmonyHint(harmony({ interval: 'octave', direction: 'below' }))).toBe('Each note moves an octave down.');
  });

  it('names and notes the new take', () => {
    expect(harmonyTakeName({ name: 'Verse 1' }, harmony())).toBe('Verse 1 (third above)');
    expect(harmonyTakeNote({ name: 'Verse 1' }, harmony())).toBe('Made from Verse 1, a third above in G major.');
    expect(harmonyTakeNote({ name: 'Verse 1' }, harmony({ interval: 'octave', direction: 'below' }))).toBe('Made from Verse 1, an octave below.');
  });

  it('refuses a take too long to hold at once', () => {
    expect(harmonyRefusal({ name: 'Jam', duration: 400 })).toBe('Jam is longer than 5 minutes, the longest take a harmony can be made from.');
    expect(harmonyRefusal({ name: 'Verse', duration: 60 })).toBeNull();
  });
});
