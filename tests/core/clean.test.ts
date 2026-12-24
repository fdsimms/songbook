import { describe, expect, it } from 'vitest';
import {
  HUM_READ_RATE,
  MAX_CLEAN_SECONDS,
  canClean,
  cleanActive,
  cleanKey,
  cleanOf,
  cleanRefusal,
  cleanSamples,
  cleanedAs,
  learnNoise,
  cleanWork,
  cleanedFile,
  cleanedSource,
  cleanedTakeName,
  cleanedTakeNote,
  cleanedVersionStart,
  findHum,
  humDetailText,
  hissGain,
  hissLeftText,
  humNotches,
  nothingToCleanText,
  noiseProfile,
  parseClean,
  parseCleaned,
  placeCleaned,
  quietMoments,
  stillCleaning,
} from '../../src/core/clean';
import { stemsPlan } from '../../src/core/mixdown';
import { addTake, addTrack, newSong, newTrack, parseSong, serializeSong } from '../../src/core/song';
import { playedAudio } from '../../src/core/timeline';
import { tuneKey, tuneStart, tuneWork } from '../../src/core/tune';
import type { Song, Take, TrackClean } from '../../src/core/types';

const NOW = new Date(2026, 11, 13, 12);
const RATE = 44100;
const WHOLE = { offset: 0, length: 3 };

function run<T>(g: Generator<number, T>): T {
  for (;;) {
    const s = g.next();
    if (s.done) return s.value;
  }
}

/** Steady white noise from a fixed seed, so every run hears the same hiss. */
function hiss(length: number, level: number, seed = 1): Float32Array {
  let x = seed;
  const out = new Float32Array(length);
  for (let i = 0; i < length; i++) {
    x = (x * 1103515245 + 12345) % 2147483648;
    out[i] = level * (x / 1073741824 - 1);
  }
  return out;
}

function sine(hz: number, length: number, rate: number, level: number, from = 0, to = length): Float32Array {
  const out = new Float32Array(length);
  for (let i = from; i < to; i++) out[i] = level * Math.sin((2 * Math.PI * hz * i) / rate);
  return out;
}

function hum(at: number, length: number, rate: number, level: number): Float32Array {
  const out = new Float32Array(length);
  for (let i = 0; i < length; i++) for (let k = 1; k <= 5; k++) out[i] += (level / k) * Math.sin((2 * Math.PI * at * k * i) / rate);
  return out;
}

const add = (...parts: Float32Array[]) => parts.reduce((a, b) => a.map((v, i) => v + b[i]));
const rms = (s: Float32Array, from = 0, to = s.length) => {
  let e = 0;
  for (let i = from; i < to; i++) e += s[i] * s[i];
  return Math.sqrt(e / (to - from));
};
/** How loud `hz` is in `s` between `from` and `to`: its correlation with a sine and a cosine there. */
function toneLevel(s: Float32Array, hz: number, rate: number, from: number, to: number): number {
  let c = 0;
  let q = 0;
  for (let i = from; i < to; i++) {
    c += s[i] * Math.sin((2 * Math.PI * hz * i) / rate);
    q += s[i] * Math.cos((2 * Math.PI * hz * i) / rate);
  }
  return (2 * Math.hypot(c, q)) / (to - from);
}

function take(id: string, duration = 10): Take {
  return { id, file: `audio/${id}.m4a`, name: id, duration, recordedAt: NOW.toISOString(), starred: false, note: '' };
}

function cleanedSong(clean: TrackClean | undefined): { s: Song; trackId: string } {
  const track = newTrack('Vocal', NOW);
  track.clips = [
    { id: 'c1', takeId: 'a', start: 0, offset: 0, length: 4 },
    { id: 'c2', takeId: 'b', start: 4, offset: 4, length: 4 },
  ];
  if (clean) track.clean = clean;
  return { s: addTrack(addTake(addTake(newSong('Song', NOW), take('a'), NOW), take('b'), NOW), track, NOW), trackId: track.id };
}

const on = (changes: Partial<TrackClean> = {}): TrackClean => ({ on: true, hiss: 2, hum: 60, ...changes });

describe('hum', () => {
  it('notches the hum and the notes above it, up to 1 kHz', () => {
    expect(humNotches(60, RATE)).toHaveLength(16);
    expect(humNotches(50, RATE)).toHaveLength(20);
  });

  it('takes a 60 Hz hum out and leaves a sung note alone', () => {
    const n = RATE * 2;
    const note = sine(440, n, RATE, 0.3);
    const [out] = run(cleanSamples([add(note, hum(60, n, RATE, 0.05))], RATE, { hiss: 0, hum: 60 }, []));
    const from = RATE;
    expect(toneLevel(out, 60, RATE, from, n)).toBeLessThan(0.002);
    expect(toneLevel(out, 120, RATE, from, n)).toBeLessThan(0.002);
    expect(toneLevel(out, 440, RATE, from, n)).toBeCloseTo(0.3, 2);
  });

  it('takes the hum out from the first sample, not once the notches have settled', () => {
    const n = RATE * 2;
    const note = sine(440, n, RATE, 0.3);
    const [out] = run(cleanSamples([add(note, hum(60, n, RATE, 0.05))], RATE, { hiss: 0, hum: 60 }, []));
    // The first 0.3 s, which a notch started cold lets the hum through for.
    const to = Math.round(RATE * 0.3);
    expect(toneLevel(out, 60, RATE, 0, to)).toBeLessThan(0.002);
    expect(toneLevel(out, 120, RATE, 0, to)).toBeLessThan(0.002);
    expect(toneLevel(out, 440, RATE, 0, to)).toBeCloseTo(0.3, 2);
  });

  it('keeps a take too short for the notches to settle in at its length, with nothing broken in it', () => {
    for (const length of [0, 1, 2, 100, 5000]) {
      const [out] = run(cleanSamples([hum(60, length, RATE, 0.05)], RATE, { hiss: 0, hum: 60 }, []));
      expect(out).toHaveLength(length);
      expect(out.every(Number.isFinite)).toBe(true);
    }
  });

  it('finds a 60 Hz hum in the quiet parts, and a 50 Hz one', () => {
    const n = HUM_READ_RATE * 6;
    // Singing for the first four seconds, then just the room.
    const sung = sine(220, n, HUM_READ_RATE, 0.4, 0, HUM_READ_RATE * 4);
    const room = hiss(n, 0.002);
    expect(findHum(add(sung, room, hum(60, n, HUM_READ_RATE, 0.01)), HUM_READ_RATE)).toBe(60);
    expect(findHum(add(sung, room, hum(50, n, HUM_READ_RATE, 0.01)), HUM_READ_RATE)).toBe(50);
  });

  it("finds no hum where there's only hiss, or nothing at all", () => {
    const n = HUM_READ_RATE * 6;
    expect(findHum(add(sine(220, n, HUM_READ_RATE, 0.4, 0, HUM_READ_RATE * 4), hiss(n, 0.002)), HUM_READ_RATE)).toBeNull();
    expect(findHum(new Float32Array(n), HUM_READ_RATE)).toBeNull();
  });

  it('says what it found, or what is set', () => {
    expect(humDetailText(60, 60)).toBe('60 Hz, found in the quiet parts');
    expect(humDetailText(50, 60)).toBe('50 Hz');
    expect(humDetailText(null, null)).toBe('No hum found in the quiet parts');
    expect(humDetailText(null, 50)).toBe('Off');
    expect(humDetailText(null, undefined)).toBe('Off');
  });
});

describe('hiss', () => {
  it('turns a pitch down by as much as it is noise, never below its floor', () => {
    expect(hissGain(1, 0.1, 0)).toBe(1);
    expect(hissGain(1, 0.01, 2)).toBeGreaterThan(0.99);
    expect(hissGain(0.1, 0.1, 1)).toBe(0.5);
    expect(hissGain(0.1, 0.1, 2)).toBe(0.25);
    expect(hissGain(0.1, 0.1, 3)).toBe(0.1);
  });

  it('turns the hiss down in the gaps, more at each strength, and keeps the note', () => {
    const n = RATE * 3;
    // A note for the first two seconds, then a second of just hiss.
    const note = sine(330, n, RATE, 0.3, 0, RATE * 2);
    const input = add(note, hiss(n, 0.01));
    const gap = (s: Float32Array) => rms(s, Math.round(RATE * 2.2), Math.round(RATE * 2.9));
    const levels = [1, 2, 3].map((hissAt) => gap(run(cleanSamples([input], RATE, { hiss: hissAt, hum: null }, quietMoments(input, RATE)))[0]));
    expect(levels[0]).toBeLessThan(gap(input) * 0.6);
    expect(levels[1]).toBeLessThan(levels[0]);
    expect(levels[2]).toBeLessThan(levels[1]);
    const [out] = run(cleanSamples([input], RATE, { hiss: 2, hum: null }, quietMoments(input, RATE)));
    expect(toneLevel(out, 330, RATE, RATE / 2, RATE * 3 / 2)).toBeCloseTo(0.3, 2);
  });

  it('gives back the recording as it was with nothing to take out', () => {
    const input = add(sine(330, RATE, RATE, 0.3), hiss(RATE, 0.01));
    const [out] = run(cleanSamples([input], RATE, { hiss: 0, hum: null }, quietMoments(input, RATE)));
    expect(out).toEqual(input);
    expect(out).not.toBe(input);
  });

  it('turns both channels of a stereo recording down together, keeping left and right', () => {
    const n = RATE * 3;
    const left = add(sine(330, n, RATE, 0.3, 0, RATE * 2), hiss(n, 0.01));
    const right = left.map((v) => v * 0.5);
    const [l, r] = run(cleanSamples([left, right], RATE, { hiss: 2, hum: 60 }, quietMoments(left, RATE)));
    for (let i = 0; i < n; i += 991) expect(r[i]).toBeCloseTo(l[i] * 0.5, 5);
  });

  it('cleans two channels that are the same exactly as it cleans the one', () => {
    const n = RATE * 2;
    const input = add(sine(330, n, RATE, 0.3, 0, RATE), hiss(n, 0.01));
    const [mono] = run(cleanSamples([input], RATE, { hiss: 2, hum: 60 }, quietMoments(input, RATE)));
    const [l, r] = run(cleanSamples([input, input.slice()], RATE, { hiss: 2, hum: 60 }, quietMoments(input, RATE)));
    expect(Array.from(l)).toEqual(Array.from(mono));
    expect(Array.from(r)).toEqual(Array.from(mono));
  });

  it('stops to report often enough for the screen to keep drawing: every few frames, in mono and in stereo', () => {
    const n = RATE * 2;
    const input = hiss(n, 0.01);
    const reports = (channels: Float32Array[]) => {
      const g = cleanSamples(channels, RATE, { hiss: 2, hum: null }, [{ from: 0, to: 2 }]);
      let count = 0;
      while (!g.next().done) count++;
      return count;
    };
    // A frame every 512 samples: no more than 8 of them between reports in mono, fewer in stereo, which does more for each.
    const frames = n / 512;
    expect(reports([input])).toBeGreaterThan(frames / 8);
    expect(reports([input, input.slice()])).toBeGreaterThan(frames / 4);
  });

  it('reports how far along it is, ending at the end', () => {
    const g = cleanSamples([hiss(RATE * 2, 0.01)], RATE, { hiss: 2, hum: 50 }, [{ from: 0, to: 2 }]);
    const seen: number[] = [];
    for (let s = g.next(); !s.done; s = g.next()) seen.push(s.value);
    expect(seen.length).toBeGreaterThan(2);
    expect(seen.every((v, i) => v >= 0 && v <= 1 && (i === 0 || v >= seen[i - 1]))).toBe(true);
  });
});

/** Chords struck every `every` seconds that die away between, with room noise under them, from `from` to `to` seconds. */
function strummed(seconds: number, from: number, to: number, every = 2): Float32Array {
  const n = RATE * seconds;
  const out = hiss(n, 0.0017, 3);
  const chords = [
    [196, 246.9, 293.7],
    [261.6, 329.6, 392],
    [293.7, 370, 440],
    [220, 261.6, 329.6],
  ];
  for (let i = Math.round(from * RATE); i < Math.round(to * RATE); i++) {
    const t = i / RATE - from;
    const k = Math.floor(t / every);
    const level = 0.25 * Math.exp(-(t - every * k) / 0.6);
    for (const hz of chords[k % 4]) for (let h = 1; h <= 4; h++) out[i] += (level / h) * Math.sin(2 * Math.PI * hz * h * (i / RATE));
  }
  return out;
}

describe('quiet moments', () => {
  it('finds the stretch with only the noise in it', () => {
    const n = RATE * 3;
    const input = add(sine(330, n, RATE, 0.3, 0, RATE * 2), hiss(n, 0.01));
    const quiet = quietMoments(input, RATE);
    expect(quiet).toHaveLength(1);
    expect(quiet[0].from).toBeGreaterThanOrEqual(2);
    expect(quiet[0].from).toBeLessThan(2.1);
    expect(quiet[0].to).toBeCloseTo(3, 1);
  });

  it('finds the same moments in the recording read at the rate the hum is listened for', () => {
    const at = (rate: number) => {
      const n = rate * 3;
      const out = hiss(n, 0.01);
      for (let i = 0; i < rate * 2; i++) out[i] += 0.3 * Math.sin((2 * Math.PI * 330 * i) / rate);
      return quietMoments(out, rate);
    };
    const [low] = at(HUM_READ_RATE);
    const [full] = at(RATE);
    expect(low.from).toBeCloseTo(full.from, 1);
    expect(low.to).toBeCloseTo(full.to, 1);
  });

  it('finds none in a take played all the way through: the ends of its notes are not noise', () => {
    expect(quietMoments(strummed(20, 0, 20), RATE)).toEqual([]);
    // Nor in a note held at one level from start to finish, which is steady but is the playing.
    expect(quietMoments(add(sine(110, RATE * 5, RATE, 0.2), hiss(RATE * 5, 0.0017)), RATE)).toEqual([]);
  });

  it('finds none where the gaps are digital silence, which holds no noise to learn', () => {
    const n = RATE * 4;
    expect(quietMoments(sine(330, n, RATE, 0.3, 0, RATE * 2), RATE)).toEqual([]);
    expect(quietMoments(new Float32Array(n), RATE)).toEqual([]);
    expect(quietMoments(new Float32Array(10), RATE)).toEqual([]);
  });

  it('takes only the lead-in and the end of a take that is played through between them', () => {
    const quiet = quietMoments(strummed(20, 1.5, 19.5), RATE);
    expect(quiet.length).toBeGreaterThan(0);
    for (const m of quiet) expect(m.to <= 1.55 || m.from >= 19.45).toBe(true);
    expect(quiet[0].from).toBe(0);
  });

  it('leaves the hiss of a take with no quiet moment as it is, and still takes its hum out', () => {
    const input = strummed(20, 0, 20);
    const quiet = quietMoments(input, RATE);
    const [out] = run(cleanSamples([input], RATE, { hiss: 3, hum: null }, quiet));
    expect(out).toEqual(input);
    const hummed = add(input, hum(60, input.length, RATE, 0.02));
    const [dehummed] = run(cleanSamples([hummed], RATE, { hiss: 3, hum: 60 }, quiet));
    expect(toneLevel(dehummed, 60, RATE, RATE * 5, RATE * 10)).toBeLessThan(0.002);
  });

  it('learns the hiss from the lead-in alone, so the ends of the chords keep their level', () => {
    const input = strummed(20, 1.5, 19.5);
    const [out] = run(cleanSamples([input], RATE, { hiss: 3, hum: null }, quietMoments(input, RATE)));
    // The lead-in's noise goes down by more than half.
    expect(rms(out, RATE * 0.2, RATE * 1.3)).toBeLessThan(rms(input, RATE * 0.2, RATE * 1.3) * 0.5);
    // The last half second of a chord, 1.4 to 1.9 seconds after it was struck, is within a dB of what it was.
    const tail = (s: Float32Array) => rms(s, Math.round(RATE * 12.9), Math.round(RATE * 13.4));
    expect(tail(out)).toBeGreaterThan(tail(input) * 0.89);
  });

  it('says whose hiss is left, and what that leaves to take out', () => {
    expect(hissLeftText([])).toBeNull();
    expect(hissLeftText(['Take 2'])).toBe('Take 2 has no quiet moment to learn the hiss from, so its hiss is left as it is.');
    expect(hissLeftText(['Take 2', 'Take 3', 'Verse'])).toBe('Take 2, Take 3 and Verse have no quiet moment to learn the hiss from, so their hiss is left as it is.');
    expect(cleanedAs({ hiss: 2, hum: 60 }, [])).toEqual({ hiss: 0, hum: 60 });
    expect(cleanedAs({ hiss: 2, hum: 60 }, [{ from: 0, to: 1 }])).toEqual({ hiss: 2, hum: 60 });
    expect(nothingToCleanText('Take 2')).toBe("Take 2 has no quiet moment to learn the hiss from, and no hum is picked, so there's nothing to take out.");
  });
});

describe('a cleaned track', () => {
  it('starts off at Medium with the hum that was found', () => {
    expect(cleanOf(newTrack('Vocal', NOW), 60)).toEqual({ on: false, hiss: 2, hum: 60 });
    expect(cleanOf({ clean: on({ hiss: 1 }) }, 50)).toEqual(on({ hiss: 1 }));
  });

  it("isn't offered on a Drums or reference track", () => {
    expect(canClean({})).toBe(true);
    expect(canClean({ reference: true })).toBe(false);
    expect(canClean({ drums: { steps: 16, rows: [] } as never })).toBe(false);
  });

  it('is only active on, and set to take something out', () => {
    expect(cleanActive({ clean: on() })).toBe(true);
    expect(cleanActive({ clean: on({ on: false }) })).toBe(false);
    expect(cleanActive({ clean: on({ hiss: 0, hum: null }) })).toBe(false);
  });

  it('makes one copy for each take the track plays, keyed by the file and the settings', () => {
    const { s, trackId } = cleanedSong(on());
    const work = cleanWork(s, s.tracks.find((t) => t.id === trackId)!);
    expect(work.map((w) => w.take.id)).toEqual(['a', 'b']);
    expect(work[0].key).toBe(cleanKey(take('a'), on()));
    expect(cleanKey(take('a'), on())).not.toBe(cleanKey(take('a'), on({ hiss: 3 })));
    expect(cleanKey(take('a'), on())).not.toBe(cleanKey(take('a'), on({ hum: 50 })));
    expect(cleanKey(take('a'), on())).toBe(cleanKey(take('a'), on({ on: false })));
    expect(cleanedFile('abc', 'm4a')).toBe('cleaned/abc.m4a');
    expect(cleanWork(s, { ...s.tracks[0], clean: on({ on: false }) })).toEqual([]);
  });

  it('places a copy, lets go of ones no clip plays, and waits to mix until every take is cleaned', () => {
    const { s, trackId } = cleanedSong(on());
    const keyA = cleanKey(take('a'), on());
    const keyB = cleanKey(take('b'), on());
    expect(stillCleaning(s)).toBe("Vocal is still being cleaned. Try again when it's done.");
    expect(stillCleaning(s, [])).toBeNull();
    let next = placeCleaned(s, trackId, 'a', { key: keyA, file: `cleaned/${keyA}.m4a` }, NOW);
    next = placeCleaned(next, trackId, 'b', { key: keyB, file: `cleaned/${keyB}.m4a` }, NOW);
    expect(stillCleaning(next)).toBeNull();
    next = { ...next, tracks: next.tracks.map((t) => ({ ...t, clips: t.clips.filter((c) => c.takeId === 'a') })) };
    next = placeCleaned(next, trackId, 'a', { key: keyA, file: `cleaned/${keyA}.m4a` }, NOW);
    expect(Object.keys(next.tracks[0].cleaned!)).toEqual(['a']);
    expect(placeCleaned(cleanedSong(undefined).s, trackId, 'a', { key: keyA, file: 'cleaned/x.m4a' }, NOW).tracks[0].cleaned).toBeUndefined();
  });

  it("doesn't wait on a clip too long to clean", () => {
    const { s } = cleanedSong(on());
    const long = { ...s, takes: s.takes.map((t) => ({ ...t, duration: MAX_CLEAN_SECONDS + 1 })), tracks: s.tracks.map((t) => ({ ...t, clips: t.clips.map((c) => ({ ...c, length: MAX_CLEAN_SECONDS + 1 })) })) };
    expect(stillCleaning(long)).toBeNull();
    expect(cleanRefusal(take('a', MAX_CLEAN_SECONDS + 1))).toBe('a is longer than 5 minutes, the longest take Clean up can clean.');
  });

  it('hands later steps the cleaned copy as set now, or nothing while it is made', () => {
    const { s, trackId } = cleanedSong(on());
    const track = s.tracks[0];
    expect(cleanedSource(track, take('a'))).toBeNull();
    const key = cleanKey(take('a'), on());
    const placed = placeCleaned(s, trackId, 'a', { key: key, file: `cleaned/${key}.m4a` }, NOW).tracks[0];
    expect(cleanedSource(placed, take('a'))?.file).toBe(`cleaned/${key}.m4a`);
    expect(cleanedSource({ ...placed, clean: on({ hiss: 3 }) }, take('a'))).toBeNull();
    expect(cleanedSource({ ...placed, clean: on({ on: false }) }, take('a'))).toEqual({ file: 'audio/a.m4a' });
    const longClips = track.clips.map((c) => ({ ...c, length: MAX_CLEAN_SECONDS + 1 }));
    expect(cleanedSource({ ...track, clips: longClips }, take('a', MAX_CLEAN_SECONDS + 1))).toEqual({ file: 'audio/a.m4a' });
  });
});

describe('before pitch correction', () => {
  const tune = { ...tuneStart('G'), on: true };

  it('tunes the cleaned copy, once it has been made', () => {
    const { s, trackId } = cleanedSong(on());
    const both = { ...s, tracks: s.tracks.map((t) => ({ ...t, tune })) };
    expect(tuneWork(both, both.tracks[0])).toEqual([]);
    const key = cleanKey(take('a'), on());
    const placed = placeCleaned(both, trackId, 'a', { key: key, file: `cleaned/${key}.m4a` }, NOW);
    const work = tuneWork(placed, placed.tracks[0]);
    expect(work.map((w) => [w.take.id, w.file])).toEqual([['a', `cleaned/${key}.m4a`]]);
    expect(work[0].key).toBe(tuneKey({ file: `cleaned/${key}.m4a` }, tune));
    // With Clean up off, the take's own file, as before there was Clean up.
    const off = { ...s, tracks: s.tracks.map((t) => ({ ...t, tune, clean: on({ on: false }) })) };
    expect(tuneWork(off, off.tracks[0]).map((w) => [w.file, w.key])).toEqual([
      ['audio/a.m4a', tuneKey(take('a'), tune)],
      ['audio/b.m4a', tuneKey(take('b'), tune)],
    ]);
  });

  it('plays the tuned copy, else the cleaned one, else the take', () => {
    const cleaned = { a: { key: 'c', file: 'cleaned/c.m4a' } };
    const tuned = { a: { key: 't', file: 'tuned/t.m4a' } };
    expect(playedAudio({ clean: on(), cleaned, tune, tuned }, take('a'), WHOLE).file).toBe('tuned/t.m4a');
    expect(playedAudio({ clean: on(), cleaned, tune: { ...tune, on: false }, tuned }, take('a'), WHOLE).file).toBe('cleaned/c.m4a');
    expect(playedAudio({ clean: on({ on: false }), cleaned }, take('a'), WHOLE).file).toBe('audio/a.m4a');
    expect(playedAudio({ clean: on({ hiss: 0, hum: null }), cleaned }, take('a'), WHOLE).file).toBe('audio/a.m4a');
  });

  it('leaves clean up out of stems as recorded', () => {
    const { s } = cleanedSong(on());
    const cleaned = { ...s, tracks: s.tracks.map((t) => ({ ...t, cleaned: { a: { key: 'c', file: 'cleaned/c.m4a' } } })) };
    expect(stemsPlan(cleaned, [s.tracks[0].id], 'mix', {})!.stems[0].schedule.map((c) => c.file)).toEqual(['cleaned/c.m4a', 'audio/b.m4a']);
    expect(stemsPlan(cleaned, [s.tracks[0].id], 'dry', {})!.stems[0].schedule.map((c) => c.file)).toEqual(['audio/a.m4a', 'audio/b.m4a']);
  });
});

describe('a cleaned version of a take', () => {
  it('starts as a track that plays it is cleaned, or at Medium with the hum found', () => {
    const { s } = cleanedSong(on({ hiss: 3, hum: 50 }));
    expect(cleanedVersionStart(s, take('a'), 60)).toEqual({ hiss: 3, hum: 50 });
    expect(cleanedVersionStart(cleanedSong(undefined).s, take('a'), 60)).toEqual({ hiss: 2, hum: 60 });
  });

  it('is named and noted after the take', () => {
    expect(cleanedTakeName(take('Verse take 3'))).toBe('Verse take 3 (cleaned)');
    expect(cleanedTakeNote(take('Verse'), { hiss: 2, hum: 60 })).toBe('Made from Verse, with its hiss and 60 Hz hum taken out.');
    expect(cleanedTakeNote(take('Verse'), { hiss: 0, hum: 50 })).toBe('Made from Verse, with its 50 Hz hum taken out.');
    expect(cleanedTakeNote(take('Verse'), { hiss: 1, hum: null })).toBe('Made from Verse, with its hiss taken out.');
  });
});

describe('song file', () => {
  it('keeps clean up and its copies', () => {
    const { s, trackId } = cleanedSong(on({ hiss: 3, hum: 50 }));
    const placed = placeCleaned(s, trackId, 'a', { key: 'k1', file: 'cleaned/k1.m4a' }, NOW);
    const back = parseSong(serializeSong(placed));
    expect(back.tracks[0].clean).toEqual(on({ hiss: 3, hum: 50 }));
    expect(back.tracks[0].cleaned).toEqual({ a: { key: 'k1', file: 'cleaned/k1.m4a' } });
    expect(parseSong(serializeSong(cleanedSong(undefined).s)).tracks[0]).not.toHaveProperty('clean');
  });

  it('reads clean up, keeping what is in range', () => {
    expect(parseClean(undefined)).toBeNull();
    expect(parseClean({ on: true, hiss: 9, hum: 60 })).toEqual({ on: true, hiss: 3, hum: 60 });
    expect(parseClean({ hum: 55 })).toEqual({ on: false, hiss: 2, hum: null });
  });

  it('reads only cleaned copies in the cleaned folder', () => {
    expect(parseCleaned({ a: { key: 'k', file: 'cleaned/k.m4a' }, b: { key: 'k', file: 'audio/b.m4a' }, c: { key: 'k', file: 'cleaned/../x' } })).toEqual({ a: { key: 'k', file: 'cleaned/k.m4a' } });
    expect(parseCleaned({})).toBeNull();
  });
});

describe('learning the hiss from the whole take', () => {
  const n = RATE * 4;
  const take = [add(hiss(n, 0.02), sine(440, n, RATE, 0.3, RATE, n))];
  const quiet = quietMoments(take[0], RATE);

  it('learns the same noise a real clean does, so a preview can use it', () => {
    expect(quiet.length).toBeGreaterThan(0);
    const learned = run(learnNoise(take, RATE, null, quiet));
    expect(learned).not.toBeNull();
    expect(Array.from(learned!)).toEqual(Array.from(noiseProfile(take[0], RATE, quiet)!));
    const settings = { hiss: 2, hum: null };
    const real = run(cleanSamples(take, RATE, settings, quiet))[0];
    const given = run(cleanSamples(take, RATE, settings, quiet, learned))[0];
    expect(Array.from(given)).toEqual(Array.from(real));
  });

  it('cleans a stretch of the take by the whole take noise', () => {
    const learned = run(learnNoise(take, RATE, null, quiet));
    const stretch = [take[0].slice(2 * RATE, 3 * RATE)];
    const out = run(cleanSamples(stretch, RATE, { hiss: 2, hum: null }, quiet, learned))[0];
    expect(out.length).toBe(stretch[0].length);
    expect(Array.from(out)).not.toEqual(Array.from(stretch[0]));
  });
});
