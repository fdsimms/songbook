import { describe, expect, it } from 'vitest';
import { addTake, addTrack, editTrack, newSong, newTrack, parseSong, serializeSong } from '../../src/core/song';
import { playedAudio, scheduleOf } from '../../src/core/timeline';
import { detectPitch } from '../../src/core/tuner';
import {
  MAX_TUNE_SECONDS,
  TUNE_ANALYSIS_RATE,
  TUNE_HOP,
  TUNE_KEYS,
  canTune,
  cleanPitch,
  corrections,
  nearestNote,
  notesHint,
  parseTune,
  parseTuned,
  placeTuned,
  scaleName,
  scaleNoteNames,
  scaleNotes,
  shiftPitch,
  stillTuning,
  trackPitch,
  tuneKey,
  tuneOf,
  tuneRefusal,
  tuneWithPitch,
  noteCorrections,
  noteName,
  tuneStart,
  tuneWork,
  tunedFile,
  tunedTakeName,
  tunedTakeNote,
  tunedVersionStart,
  withDetailed,
  withStrength,
} from '../../src/core/tune';
import type { Song, Take, TakeNotes, TrackTune, TuneSettings } from '../../src/core/types';

const NOW = new Date(2026, 11, 12, 12);
const RATE = 44100;
const FRAME = TUNE_HOP / TUNE_ANALYSIS_RATE;

function run<T>(g: Generator<number, T>): T {
  for (;;) {
    const s = g.next();
    if (s.done) return s.value;
  }
}

/** A take tuned the way the app does it: its pitch followed in `low`, then moved in `full`. */
const tuneSamples = (low: Float32Array, lowRate: number, full: Float32Array[], rate: number, s: TuneSettings, notes?: TakeNotes) => tuneWithPitch(run(trackPitch(low, lowRate)), lowRate, full, rate, s, notes);

function sine(hz: number, seconds: number, rate: number, level = 0.5): Float32Array {
  const out = new Float32Array(Math.round(seconds * rate));
  for (let i = 0; i < out.length; i++) out[i] = level * Math.sin((2 * Math.PI * hz * i) / rate);
  return out;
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

const pitchIn = (samples: Float32Array, rate: number, at: number) => detectPitch(samples.subarray(Math.round(at * rate), Math.round(at * rate) + 2048), rate)!.frequency;

const settings = (changes: Partial<TuneSettings> = {}): TuneSettings => ({ ...tuneStart('C'), ...changes });

function take(id: string, duration = 10): Take {
  return { id, file: `audio/${id}.m4a`, name: id, duration, recordedAt: NOW.toISOString(), starred: false, note: '' };
}

function tunedSong(tune: TrackTune | undefined): { s: Song; trackId: string } {
  const a = take('a');
  const b = take('b');
  const track = newTrack('Vocal', NOW);
  track.clips = [
    { id: 'c1', takeId: 'a', start: 0, offset: 0, length: 4 },
    { id: 'c2', takeId: 'b', start: 4, offset: 4, length: 4 },
    { id: 'c3', takeId: 'a', start: 8, offset: 8, length: 2 },
  ];
  if (tune) track.tune = tune;
  return { s: addTrack(addTake(addTake(newSong('Song', NOW), a, NOW), b, NOW), track, NOW), trackId: track.id };
}

describe('scales', () => {
  it('names the notes the way the key writes them', () => {
    expect(scaleNoteNames(7, 'major')).toEqual(['G', 'A', 'B', 'C', 'D', 'E', 'F#']);
    expect(scaleNoteNames(5, 'major')).toEqual(['F', 'G', 'A', 'Bb', 'C', 'D', 'E']);
    expect(scaleNoteNames(4, 'minor')).toEqual(['E', 'F#', 'G', 'A', 'B', 'C', 'D']);
    expect(scaleNoteNames(2, 'dorian')).toEqual(['D', 'E', 'F', 'G', 'A', 'B', 'C']);
    expect(scaleNoteNames(0, 'blues')).toEqual(['C', 'Eb', 'F', 'Gb', 'G', 'Bb']);
    expect(scaleNoteNames(9, 'minorPentatonic')).toEqual(['A', 'C', 'D', 'E', 'G']);
    expect(scaleNoteNames(5, 'lydian')).toEqual(['F', 'G', 'A', 'B', 'C', 'D', 'E']);
    expect(scaleNoteNames(0, 'chromatic')).toEqual(TUNE_KEYS);
  });

  it('names a single note the way the key writes it', () => {
    expect(noteName(66, 7, 'major')).toBe('F#4');
    expect(noteName(66, 1, 'major')).toBe('Gb4');
    expect(noteName(60, 0, 'chromatic')).toBe('C4');
  });

  it('names a scale', () => {
    expect(scaleName(7, 'major')).toBe('G major');
    expect(scaleName(4, 'minorPentatonic')).toBe('E minor pentatonic');
    expect(scaleName(2, 'dorian')).toBe('D Dorian');
    expect(scaleName(10, 'mixolydian')).toBe('Bb Mixolydian');
  });

  it('says what the notes do', () => {
    expect(notesHint({ tonic: 7, scale: 'major' })).toBe('Pulls each note to the nearest of G major: G, A, B, C, D, E, F#.');
    expect(notesHint({ tonic: 7, scale: 'chromatic' })).toBe('Pulls each note to the nearest of all twelve notes, for a song that leaves its key.');
  });

  it('starts from the song key', () => {
    expect(tuneStart('G')).toMatchObject({ tonic: 7, scale: 'major', detailed: false, strength: 2 });
    expect(tuneStart('Am')).toMatchObject({ tonic: 9, scale: 'minor' });
    expect(tuneStart('G mixolydian')).toMatchObject({ tonic: 7, scale: 'mixolydian' });
    expect(tuneStart('A minor')).toMatchObject({ tonic: 9, scale: 'minor' });
    expect(tuneStart('F#m')).toMatchObject({ tonic: 6, scale: 'minor' });
    expect(tuneStart('')).toMatchObject({ tonic: 0, scale: 'chromatic' });
  });
});

describe('strength', () => {
  it('sets Speed and Amount from Strength', () => {
    expect(withStrength(settings(), 0)).toMatchObject({ strength: 0, speed: 0, amount: 3 });
    expect(withStrength(settings(), 4)).toMatchObject({ strength: 4, speed: 4, amount: 4 });
    expect(withStrength(settings(), 9).strength).toBe(4);
  });

  it('keeps the sound when switching to Detailed, and picks the nearest Strength back', () => {
    const simple = withStrength(settings(), 1);
    expect(withDetailed(simple, true)).toEqual({ ...simple, detailed: true });
    const moved = { ...withDetailed(simple, true), speed: 4, amount: 3 };
    expect(withDetailed(moved, false)).toMatchObject({ detailed: false, strength: 4, speed: 4, amount: 4 });
  });
});

describe('following the pitch', () => {
  it('finds a held note', () => {
    const pitch = run(trackPitch(voice(220, 1, TUNE_ANALYSIS_RATE)));
    expect(pitch.length).toBe(Math.ceil(TUNE_ANALYSIS_RATE / TUNE_HOP));
    for (let j = 2; j < pitch.length - 2; j++) expect(pitch[j]).toBeCloseTo(57, 1);
  });

  it('finds nothing in silence', () => {
    const pitch = run(trackPitch(new Float32Array(TUNE_ANALYSIS_RATE)));
    expect(pitch.every((m) => Number.isNaN(m))).toBe(true);
  });

  it('puts back a frame an octave out, drops a blip and bridges a short gap', () => {
    const N = NaN;
    expect([...cleanPitch(Float32Array.from([60, 60, 72, 60, 60]))]).toEqual([60, 60, 60, 60, 60]);
    expect([...cleanPitch(Float32Array.from([N, 60, 61, N, N, N]))].every(Number.isNaN)).toBe(true);
    expect([...cleanPitch(Float32Array.from([60, 60, 60, N, N, 63, 63, 63]))]).toEqual([60, 60, 60, 61, 62, 63, 63, 63]);
    const gap = cleanPitch(Float32Array.from([60, 60, 60, N, N, N, 63, 63, 63]));
    expect([3, 4, 5].every((j) => Number.isNaN(gap[j]))).toBe(true);
  });

  it('folds a run of frames an octave out back to the note sung around them', () => {
    const slipped = [...cleanPitch(Float32Array.from([60, 60, 60, 60, 60, 48, 48, 60, 60, 60, 60, 60]))];
    expect(slipped).toEqual(Array(12).fill(60));
    const twoUp = [...cleanPitch(Float32Array.from([60, 60, 60, 60, 84, 84, 84, 60, 60, 60, 60]))];
    expect(twoUp).toEqual(Array(11).fill(60));
  });

  it('drops a frame or two a long way off the note in some other way', () => {
    const blip = [...cleanPitch(Float32Array.from([60, 60, 60, 60, 60, 54, 53, 60, 60, 60, 60, 60]))];
    expect(blip.every((m) => Math.abs(m - 60) < 0.5)).toBe(true);
  });

  it('keeps a leap that is held, and a short note that is really sung', () => {
    const leap = [...cleanPitch(Float32Array.from([60, 60, 60, 60, 60, 60, 67, 67, 67, 67, 67, 67]))];
    expect(leap).toEqual([60, 60, 60, 60, 60, 60, 67, 67, 67, 67, 67, 67]);
    const short = [...cleanPitch(Float32Array.from([60, 60, 60, 60, 60, 60, 65, 65, 65, 65, 60, 60, 60, 60, 60, 60]))];
    expect(short).toEqual([60, 60, 60, 60, 60, 60, 65, 65, 65, 65, 60, 60, 60, 60, 60, 60]);
    const octave = [...cleanPitch(Float32Array.from([60, 60, 60, 60, 60, 60, 72, 72, 72, 72, 72, 72, 72, 72]))];
    expect(octave.slice(8)).toEqual([72, 72, 72, 72, 72, 72]);
  });
});

describe('how far to move', () => {
  const C_MAJOR = scaleNotes(0, 'major');

  it('picks the nearest note of the scale', () => {
    expect(nearestNote(61.4, C_MAJOR, null)).toBe(62);
    expect(nearestNote(60.4, C_MAJOR, null)).toBe(60);
    expect(nearestNote(61.4, scaleNotes(0, 'chromatic'), null)).toBe(61);
  });

  it('holds the note it was going to unless another is clearly nearer', () => {
    expect(nearestNote(61.1, C_MAJOR, 60)).toBe(60);
    expect(nearestNote(61.3, C_MAJOR, 60)).toBe(62);
  });

  it('moves all the way at once on Robot', () => {
    const out = corrections(Float32Array.from([60.3, 60.3, 60.3]), withStrength(settings(), 4));
    for (const v of out) expect(v).toBeCloseTo(-0.3, 5);
  });

  it('pulls gradually on Slow, and only by Amount', () => {
    const pitch = new Float32Array(200).fill(60.3);
    const slow = corrections(pitch, { ...settings(), speed: 0, amount: 4 }, FRAME);
    expect(Math.abs(slow[0])).toBeLessThan(0.05);
    expect(slow[199]).toBeCloseTo(-0.3, 3);
    const some = corrections(pitch, { ...settings(), speed: 4, amount: 1 }, FRAME);
    expect(some[0]).toBeCloseTo(-0.3 * 0.4, 5);
  });

  it('lets vibrato through on Slow and flattens it on Instant', () => {
    // 6 Hz vibrato half a semitone either way around a sharp A.
    const pitch = Float32Array.from({ length: 300 }, (_, j) => 69.2 + 0.5 * Math.sin(2 * Math.PI * 6 * j * FRAME));
    const swing = (s: TuneSettings) => {
      const out = corrections(pitch, s, FRAME);
      const moved = [...pitch.slice(150)].map((m, i) => m + out[150 + i]);
      return Math.max(...moved) - Math.min(...moved);
    };
    expect(swing({ ...settings(), speed: 0, amount: 4 })).toBeGreaterThan(0.8);
    expect(swing({ ...settings(), speed: 4, amount: 4 })).toBeLessThan(0.05);
  });

  it('moves nothing where nothing is sung', () => {
    const out = corrections(Float32Array.from([60.3, NaN, 60.3]), withStrength(settings(), 4));
    expect(out[1]).toBe(0);
    expect(out[2]).toBeCloseTo(-0.3, 5);
  });
});

describe('moving the pitch', () => {
  it('leaves the recording exactly as it was when nothing moves', () => {
    const input = voice(200, 0.5, RATE);
    const frames = Math.ceil(0.5 / FRAME);
    const pitch = new Float32Array(frames).fill(69 + 12 * Math.log2(200 / 440));
    const out = run(shiftPitch(input, RATE, pitch, new Float32Array(frames), FRAME));
    expect(out.length).toBe(input.length);
    for (let i = 0; i < input.length; i += 97) expect(out[i]).toBeCloseTo(input[i], 5);
  });

  it('moves a note up or down and keeps its length', () => {
    const input = voice(220, 1, RATE);
    const frames = Math.ceil(1 / FRAME);
    const pitch = new Float32Array(frames).fill(57);
    const up = run(shiftPitch(input, RATE, pitch, new Float32Array(frames).fill(1), FRAME));
    const down = run(shiftPitch(input, RATE, pitch, new Float32Array(frames).fill(-2), FRAME));
    expect(up.length).toBe(input.length);
    expect(pitchIn(up, RATE, 0.5)).toBeCloseTo(220 * 2 ** (1 / 12), -0.5);
    expect(pitchIn(down, RATE, 0.5)).toBeCloseTo(220 * 2 ** (-2 / 12), -0.5);
  });

  it('pulls a sharp note onto pitch', () => {
    // 228 Hz is about 60 cents sharp of A3; A is in C major.
    const [out] = run(tuneSamples(voice(228, 1, TUNE_ANALYSIS_RATE), TUNE_ANALYSIS_RATE, [voice(228, 1, RATE)], RATE, withStrength(settings(), 4)));
    expect(Math.abs(1200 * Math.log2(pitchIn(out, RATE, 0.6) / 220))).toBeLessThan(10);
  });

  it('tunes both channels of a stereo take the same way, keeping its left and right', () => {
    // The same voice, louder on the left: tuned, both sides land on pitch and keep their levels.
    const left = voice(228, 1, RATE);
    const right = left.map((v) => v * 0.5);
    const [l, r] = run(tuneSamples(voice(228, 1, TUNE_ANALYSIS_RATE), TUNE_ANALYSIS_RATE, [left, right], RATE, withStrength(settings(), 4)));
    expect(Math.abs(1200 * Math.log2(pitchIn(l, RATE, 0.6) / 220))).toBeLessThan(10);
    for (let i = 0; i < l.length; i += 997) expect(r[i]).toBeCloseTo(l[i] * 0.5, 4);
  });

  it('moves a note changed by hand to its new note instead of the nearest', () => {
    // 228 Hz is a little sharp of A3 (57); moved by hand to C4 (60).
    const notes = { edits: [{ start: 0, end: 1, to: 60, drift: 4, vibrato: 0 }], splits: [] };
    const [out] = run(tuneSamples(voice(228, 1, TUNE_ANALYSIS_RATE), TUNE_ANALYSIS_RATE, [voice(228, 1, RATE)], RATE, settings(), notes));
    expect(Math.abs(1200 * Math.log2(pitchIn(out, RATE, 0.6) / 261.63))).toBeLessThan(15);
    // What's drawn on the Notes screen is worked out the same way.
    const pitch = run(trackPitch(voice(228, 1, TUNE_ANALYSIS_RATE)));
    const shift = noteCorrections(pitch, settings(), notes);
    expect(pitch[25] + shift[25]).toBeCloseTo(60, 3);
  });

  it('plays a note moved earlier where it was moved to, keeping its pitch', () => {
    // A3 for half a second, then E4: the E moved 0.2 s earlier starts at 0.3 s and cuts the A short.
    const sung = (rate: number) => {
      const a = voice(220, 0.5, rate);
      const e = voice(329.63, 0.5, rate);
      const out = new Float32Array(a.length + e.length);
      out.set(a);
      out.set(e, a.length);
      return out;
    };
    const pitch = run(trackPitch(sung(TUNE_ANALYSIS_RATE)));
    const notes = { edits: [{ start: 0.5, end: 1, to: null, drift: 0, vibrato: 2, move: -0.2 }], splits: [] };
    const [out] = run(tuneWithPitch(pitch, TUNE_ANALYSIS_RATE, [sung(RATE)], RATE, settings(), notes));
    expect(out.length).toBe(RATE);
    expect(pitchIn(sung(RATE), RATE, 0.38)).toBeCloseTo(220, -0.5);
    expect(pitchIn(out, RATE, 0.38)).toBeCloseTo(329.63, -0.5);
    expect(pitchIn(out, RATE, 0.1)).toBeCloseTo(220, -0.5);
    // Nothing moved in time: the same as tuning without the map.
    const still = { edits: [{ start: 0.5, end: 1, to: null, drift: 0, vibrato: 2 }], splits: [] };
    const [a] = run(tuneWithPitch(pitch, TUNE_ANALYSIS_RATE, [sung(RATE)], RATE, settings(), still));
    const b = run(shiftPitch(sung(RATE), RATE, pitch, noteCorrections(pitch, settings(), still), TUNE_HOP / TUNE_ANALYSIS_RATE, (t) => t));
    for (let i = 0; i < a.length; i += 101) expect(b[i]).toBeCloseTo(a[i], 5);
  });

  it('leaves a sine as loud as it was', () => {
    const input = sine(300, 0.5, RATE);
    const frames = Math.ceil(0.5 / FRAME);
    const pitch = new Float32Array(frames).fill(69 + 12 * Math.log2(300 / 440));
    const out = run(shiftPitch(input, RATE, pitch, new Float32Array(frames).fill(0.5), FRAME));
    const peak = Math.max(...out.slice(RATE * 0.1, RATE * 0.4).map(Math.abs));
    expect(peak).toBeGreaterThan(0.4);
    expect(peak).toBeLessThanOrEqual(0.55);
  });

  it("doesn't square off a recording past full scale", () => {
    const input = sine(300, 0.5, RATE).map((v) => v * 3);
    const frames = Math.ceil(0.5 / FRAME);
    const pitch = new Float32Array(frames).fill(69 + 12 * Math.log2(300 / 440));
    const out = run(shiftPitch(input, RATE, pitch, new Float32Array(frames).fill(0.5), FRAME));
    expect(Math.max(...out.slice(RATE * 0.1, RATE * 0.4).map(Math.abs))).toBeGreaterThan(1.2);
  });
});

describe('a tuned track', () => {
  const on = (changes: Partial<TrackTune> = {}): TrackTune => ({ ...tuneStart('C'), on: true, ...changes });

  it('shares a file between keys with the same notes', () => {
    const t = take('a');
    expect(tuneKey(t, { ...settings(), tonic: 0, scale: 'major' })).toBe(tuneKey(t, { ...settings(), tonic: 9, scale: 'minor' }));
    expect(tuneKey(t, settings())).not.toBe(tuneKey(t, { ...settings(), speed: 4 }));
    expect(tuneKey(t, settings())).not.toBe(tuneKey(take('b'), settings()));
    // Simple and Detailed at the same Speed and Amount sound the same.
    expect(tuneKey(t, settings())).toBe(tuneKey(t, { ...settings(), detailed: true, strength: 0 }));
    expect(tunedFile('abc', 'm4a')).toBe('tuned/abc.m4a');
  });

  it('makes a take again once a note on it is changed by hand, and only that take', () => {
    const t = take('a');
    const edits = { edits: [{ start: 1, end: 1.5, to: 62, drift: 0, vibrato: 2 }], splits: [] };
    expect(tuneKey(t, settings(), { edits: [], splits: [1] })).toBe(tuneKey(t, settings()));
    expect(tuneKey(t, settings(), edits)).not.toBe(tuneKey(t, settings()));
    const { s, trackId } = tunedSong(on({ notes: { a: edits } }));
    const work = tuneWork(s, s.tracks.find((x) => x.id === trackId)!);
    expect(work.find((w) => w.take.id === 'a')!.key).toBe(tuneKey(take('a'), on(), edits));
    expect(work.find((w) => w.take.id === 'b')!.key).toBe(tuneKey(take('b'), on()));
  });

  it('tunes each take its clips play, once', () => {
    const { s, trackId } = tunedSong(on());
    const track = s.tracks.find((t) => t.id === trackId)!;
    expect(tuneWork(s, track).map((w) => w.take.id)).toEqual(['a', 'b']);
    expect(tuneWork(s, { ...track, tune: on({ on: false }) })).toEqual([]);
    expect(tuneWork(s, { ...track, drums: { beats: {} } })).toEqual([]);
  });

  it('plays the tuned copy while it is on', () => {
    const { s, trackId } = tunedSong(on());
    const placed = placeTuned(s, trackId, 'a', { key: 'k1', file: 'tuned/k1.m4a' }, NOW);
    expect(scheduleOf(placed).map((c) => c.file)).toEqual(['tuned/k1.m4a', 'audio/b.m4a', 'tuned/k1.m4a']);
    const off = editTrack(placed, trackId, { tune: on({ on: false }) }, NOW);
    expect(scheduleOf(off).map((c) => c.file)).toEqual(['audio/a.m4a', 'audio/b.m4a', 'audio/a.m4a']);
    expect(playedAudio({}, take('a'), { offset: 1, length: 2 })).toEqual({ file: 'audio/a.m4a', offset: 1 });
  });

  it('lets go of copies for takes no longer played, and changes nothing once off', () => {
    const { s, trackId } = tunedSong(on());
    const withStale = { ...s, tracks: s.tracks.map((t) => ({ ...t, tuned: { gone: { key: 'x', file: 'tuned/x.m4a' } } })) };
    expect(placeTuned(withStale, trackId, 'b', { key: 'k2', file: 'tuned/k2.m4a' }, NOW).tracks[0].tuned).toEqual({ b: { key: 'k2', file: 'tuned/k2.m4a' } });
    const off = editTrack(s, trackId, { tune: on({ on: false }) }, NOW);
    expect(placeTuned(off, trackId, 'a', { key: 'k', file: 'tuned/k.m4a' }, NOW)).toBe(off);
  });

  it('holds up a mix until every take is tuned as set', () => {
    const { s, trackId } = tunedSong(on());
    expect(stillTuning(s)).toBe("Vocal is still being tuned. Try again when it's done.");
    expect(stillTuning(s, ['other'])).toBeNull();
    const track = s.tracks[0];
    let done = s;
    for (const w of tuneWork(s, track)) done = placeTuned(done, trackId, w.take.id, { key: w.key, file: `tuned/${w.key}.m4a` }, NOW);
    expect(stillTuning(done)).toBeNull();
    // Changed since: the copies are out of date again.
    expect(stillTuning(editTrack(done, trackId, { tune: on({ speed: 4 }) }, NOW))).not.toBeNull();
    // A clip too long to tune never will be, so it holds nothing up.
    const longClips = done.tracks.map((t) => ({ ...t, clips: t.clips.map((c) => (c.takeId === 'b' ? { ...c, length: MAX_TUNE_SECONDS + 1 } : c)) }));
    const long = { ...done, tracks: longClips, takes: done.takes.map((t) => (t.id === 'b' ? { ...t, duration: MAX_TUNE_SECONDS + 1, file: 'audio/long.m4a' } : t)) };
    expect(stillTuning(long)).toBeNull();
  });

  it('is offered on a recorded track only', () => {
    expect(canTune(newTrack('Vocal', NOW))).toBe(true);
    expect(canTune({ drums: { beats: {} } })).toBe(false);
    expect(canTune({ reference: true })).toBe(false);
    expect(tuneOf({}, 'G')).toMatchObject({ on: false, tonic: 7, scale: 'major' });
  });

  it('refuses a take too long to hold', () => {
    expect(tuneRefusal(take('a', MAX_TUNE_SECONDS))).toBeNull();
    expect(tuneRefusal({ id: 'a', name: 'Long one', duration: MAX_TUNE_SECONDS + 1 })).toBe('Long one is longer than 5 minutes, the longest take pitch correction can tune.');
  });
});

describe('song file', () => {
  it('keeps pitch correction and its copies', () => {
    const { s, trackId } = tunedSong({ ...tuneStart('G'), on: true, detailed: true, speed: 1, amount: 2 });
    const placed = placeTuned(s, trackId, 'a', { key: 'k1', file: 'tuned/k1.m4a' }, NOW);
    const back = parseSong(serializeSong(placed));
    expect(back.tracks[0].tune).toEqual(placed.tracks[0].tune);
    expect(back.tracks[0].tuned).toEqual({ a: { key: 'k1', file: 'tuned/k1.m4a' } });
    expect(parseSong(serializeSong(tunedSong(undefined).s)).tracks[0]).not.toHaveProperty('tune');
    const edited = tunedSong({ ...tuneStart('G'), on: true, showNotes: true, notes: { a: { edits: [{ start: 1, end: 1.5, to: 69, drift: 1, vibrato: 3 }], splits: [1.2] } } }).s;
    expect(parseSong(serializeSong(edited)).tracks[0].tune).toEqual(edited.tracks[0].tune);
  });

  it('reads what it can of a damaged one', () => {
    expect(parseTune('nonsense')).toBeNull();
    expect(parseTune({ on: true, tonic: 14, scale: 'weird', speed: 9 })).toMatchObject({ on: true, tonic: 2, scale: 'chromatic', speed: 4 });
    expect(parseTuned({ a: { key: 'k', file: 'tuned/k.m4a' }, b: { key: 'k', file: '../escape.m4a' }, c: 3 })).toEqual({ a: { key: 'k', file: 'tuned/k.m4a' } });
    expect(parseTuned({})).toBeNull();
  });
});

describe('a tuned version of a take', () => {
  it('starts as the track it plays on is tuned, or from the song key', () => {
    const { s } = tunedSong({ ...tuneStart('E'), on: false, detailed: true, speed: 1 });
    expect(tunedVersionStart(s, take('a'))).toEqual({ ...tuneStart('E'), detailed: true, speed: 1 });
    expect(tunedVersionStart({ ...s, key: 'Bb' }, take('elsewhere'))).toEqual(tuneStart('Bb'));
    // The track's notes changed by hand stay with the track.
    const withNotes = tunedSong({ ...tuneStart('E'), on: true, showNotes: true, notes: { a: { edits: [], splits: [1] } } }).s;
    expect(tunedVersionStart(withNotes, take('a'))).toEqual(tuneStart('E'));
  });

  it('names the new take and where it came from', () => {
    expect(tunedTakeName(take('Melody idea'))).toBe('Melody idea (tuned)');
    expect(tunedTakeNote(take('Melody idea'), { tonic: 7, scale: 'major' })).toBe('Made from Melody idea, tuned to G major.');
    expect(tunedTakeNote(take('Melody idea'), { tonic: 0, scale: 'chromatic' })).toBe('Made from Melody idea, tuned to all twelve notes.');
  });
});
