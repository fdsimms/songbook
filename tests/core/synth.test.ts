import { playHeard } from '../../src/core/noteSound';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  ANALYSIS_RATE,
  FRAME,
  HIGHEST_NOTE,
  HOP,
  LOWEST_NOTE,
  MAX_PAD_SECONDS,
  ORGAN_HARMONICS,
  OUTPUT_RATE,
  PAD_SOURCE_SECONDS,
  PITCHED_VOICES,
  SYNTH_VOICES,
  fft,
  frameTime,
  freezePad,
  hearNotes,
  hearTake,
  loudestMoment,
  melodyFrames,
  noteFrequency,
  padLengths,
  padTakeName,
  padTakeNote,
  playNotes,
  seeded,
  spectrumPeaks,
  synthTakeName,
  synthTakeNote,
  trackNotes,
  voiceShape,
  voiceWave,
} from '../../src/core/synth';
import type { Take } from '../../src/core/types';

/** Runs a generator to the end, checking the progress it reports goes forward from 0 to 1. */
function finish<T>(gen: Generator<number, T>): T {
  let last = -1;
  for (;;) {
    const r = gen.next();
    if (r.done) return r.value;
    expect(r.value).toBeGreaterThanOrEqual(last);
    expect(r.value).toBeLessThanOrEqual(1);
    last = r.value;
  }
}

/**
 * A plucked-string-like note: `harmonics` partials falling off as 1/h, decaying a little, with the
 * first `skipFundamental` harmonics left out (a phone's microphone hardly hears a low E's fundamental).
 */
function note(midi: number, seconds: number, rate: number, opts: { harmonics?: number; level?: number; from?: number; skipFundamental?: boolean } = {}): Float32Array {
  const out = new Float32Array(Math.round(seconds * rate));
  const f = noteFrequency(midi);
  const start = Math.round((opts.from ?? 0) * rate);
  for (let h = opts.skipFundamental ? 2 : 1; h <= (opts.harmonics ?? 6); h++) {
    if (f * h >= rate / 2) break;
    for (let i = start; i < out.length; i++) {
      const t = (i - start) / rate;
      out[i] += ((opts.level ?? 0.2) / h) * Math.sin(2 * Math.PI * f * h * t) * Math.exp(-t * 0.5);
    }
  }
  return out;
}

function peak(samples: Float32Array): number {
  let top = 0;
  for (const v of samples) top = Math.max(top, Math.abs(v));
  return top;
}

function mix(...parts: Float32Array[]): Float32Array {
  const out = new Float32Array(Math.max(...parts.map((p) => p.length)));
  for (const p of parts) for (let i = 0; i < p.length; i++) out[i] += p[i];
  return out;
}

/** The frequency of the strongest peak in the samples, from a long FFT in the middle of them. */
function dominant(samples: Float32Array, rate: number): number {
  const n = 16384;
  const start = Math.max(0, Math.floor(samples.length / 2 - n / 2));
  const re = new Float64Array(n);
  const im = new Float64Array(n);
  for (let i = 0; i < n; i++) re[i] = (samples[start + i] ?? 0) * (0.5 - 0.5 * Math.cos((2 * Math.PI * i) / n));
  fft(re, im);
  let best = 1;
  for (let b = 1; b < n / 2; b++) if (Math.hypot(re[b], im[b]) > Math.hypot(re[best], im[best])) best = b;
  return (best * rate) / n;
}

/** How strong the spectrum is near `hz`, next to its strongest point, averaged over the middle of the samples. */
function strengthAt(samples: Float32Array, rate: number, hz: number): number {
  const n = 16384;
  const power = new Float64Array(n / 2);
  for (let start = Math.floor(samples.length / 4); start + n <= (samples.length * 3) / 4 + n / 2; start += n / 4) {
    const re = new Float64Array(n);
    const im = new Float64Array(n);
    for (let i = 0; i < n; i++) re[i] = (samples[start + i] ?? 0) * (0.5 - 0.5 * Math.cos((2 * Math.PI * i) / n));
    fft(re, im);
    for (let b = 0; b < n / 2; b++) power[b] += re[b] * re[b] + im[b] * im[b];
  }
  let top = 0;
  for (let b = 1; b < n / 2; b++) top = Math.max(top, power[b]);
  const bin = Math.round((hz * n) / rate);
  let near = 0;
  for (let b = bin - 1; b <= bin + 1; b++) near = Math.max(near, power[b]);
  return Math.sqrt(near / top);
}

function peaksOf(samples: Float32Array, rate: number) {
  const re = new Float64Array(FRAME);
  const im = new Float64Array(FRAME);
  for (let i = 0; i < FRAME; i++) re[i] = samples[i] * (0.5 - 0.5 * Math.cos((2 * Math.PI * i) / FRAME));
  fft(re, im);
  const mags = new Float64Array(FRAME / 2 + 1);
  let top = 0;
  for (let b = 0; b <= FRAME / 2; b++) top = Math.max(top, (mags[b] = Math.hypot(re[b], im[b])));
  return spectrumPeaks(mags, rate, top * 0.01);
}

const heardIn = (samples: Float32Array) => hearNotes(peaksOf(samples, ANALYSIS_RATE)).map((n) => n.midi).sort((a, b) => a - b);

describe('fft', () => {
  it('finds a sine at its bin and comes back with the inverse', () => {
    const n = 1024;
    const re = new Float64Array(n);
    const im = new Float64Array(n);
    for (let i = 0; i < n; i++) re[i] = Math.sin((2 * Math.PI * 37 * i) / n);
    const original = re.slice();
    fft(re, im);
    expect(Math.hypot(re[37], im[37])).toBeCloseTo(n / 2, 6);
    expect(Math.hypot(re[36], im[36])).toBeLessThan(1e-6);
    fft(re, im, true);
    for (let i = 0; i < n; i += 97) expect(re[i]).toBeCloseTo(original[i], 9);
  });

  it('refuses a length that isn\'t a power of two', () => {
    expect(() => fft(new Float64Array(6), new Float64Array(6))).toThrow();
  });
});

describe('hearing notes', () => {
  it('places a peak between bins', () => {
    const peaks = peaksOf(note(69, 0.2, ANALYSIS_RATE, { harmonics: 1 }), ANALYSIS_RATE);
    expect(peaks[0].freq).toBeGreaterThan(437);
    expect(peaks[0].freq).toBeLessThan(443);
  });

  it('hears one note, not its harmonics or the octave below', () => {
    expect(heardIn(note(57, 0.2, ANALYSIS_RATE))).toEqual([57]);
  });

  it('hears a low E whose fundamental the microphone missed', () => {
    expect(heardIn(note(40, 0.2, ANALYSIS_RATE, { skipFundamental: true, harmonics: 8 }))).toEqual([40]);
  });

  it("hears a bass's low notes as themselves, not as the octave above with a fifth over it", () => {
    for (const midi of [28, 29, 31, 33, 35]) {
      expect(heardIn(note(midi, 0.2, ANALYSIS_RATE)), `note ${midi}`).toEqual([midi]);
      expect(heardIn(note(midi, 0.2, ANALYSIS_RATE, { harmonics: 8 })), `note ${midi}`).toEqual([midi]);
    }
    expect(LOWEST_NOTE).toBe(28);
  });

  it("hears no bass note under a guitar's chord", () => {
    // A root, its fifth and its octave are harmonics two, three and four of the note an octave below
    // the root, which nobody played.
    for (const chord of [
      [40, 47, 52],
      [45, 52, 57],
      [43, 50, 55],
      [40, 47, 52, 56, 59, 64],
    ]) {
      const heard = heardIn(mix(...chord.map((m) => note(m, 0.2, ANALYSIS_RATE))));
      expect(heard[0], `chord ${chord.join(' ')}`).toBe(chord[0]);
    }
  });

  it('hears the notes of a chord', () => {
    // C major as a guitar's open chord has it, low to high: C3 E3 G3 C4 E4. The C4 and E4 double
    // notes below them, so hearing C3 E3 G3 is what matters.
    const chord = mix(...[48, 52, 55].map((m) => note(m, 0.2, ANALYSIS_RATE)));
    expect(heardIn(chord)).toEqual([48, 52, 55]);
    const minor = mix(...[57, 60, 64].map((m) => note(m, 0.2, ANALYSIS_RATE)));
    expect(heardIn(minor)).toEqual([57, 60, 64]);
  });

  it('hears nothing in silence', () => {
    expect(heardIn(new Float32Array(FRAME))).toEqual([]);
  });
});

describe('hearTake', () => {
  it('follows a note starting and stopping, in time', () => {
    const rate = ANALYSIS_RATE;
    const take = new Float32Array(Math.round(2 * rate));
    take.set(note(60, 1, rate).subarray(0, Math.round(0.5 * rate)), Math.round(0.5 * rate));
    const frames = finish(hearTake(take, rate, 'chords'));
    const k = 60 - LOWEST_NOTE;
    const sounding = frames.map((row, j) => (row[k] > 0 ? frameTime(j) : null)).filter((t): t is number => t !== null);
    expect(sounding.length).toBeGreaterThan(10);
    // A frame is 93 ms wide, so the note shows up to half a frame early and lasts up to three frames late.
    expect(sounding[0]).toBeGreaterThan(0.5 - FRAME / rate);
    expect(sounding[0]).toBeLessThan(0.5 + (2 * HOP) / rate);
    expect(sounding[sounding.length - 1]).toBeLessThan(1 + FRAME / rate + (3 * HOP) / rate);
    expect(Math.max(...frames.map((r) => r[k]))).toBe(1);
    // Nothing else is heard.
    expect(frames.every((row) => row.every((v, i) => i === k || v === 0))).toBe(true);
  });

  it('handles a take shorter than one frame', () => {
    expect(finish(hearTake(new Float32Array(100), ANALYSIS_RATE, 'chords'))).toHaveLength(1);
  });
});

describe('trackNotes', () => {
  const k = 60 - LOWEST_NOTE;
  const rows = (levels: number[]) =>
    levels.map((v) => {
      const row = new Float32Array(HIGHEST_NOTE - LOWEST_NOTE + 1);
      row[k] = v;
      return row;
    });
  const levels = (out: Float32Array[]) => out.map((r) => Math.round(r[k] * 100) / 100);

  it('leaves out a note heard in only one frame', () => {
    expect(levels(trackNotes(rows([0, 1, 0, 0, 0, 1, 0])))).toEqual([0, 0, 0, 0, 0, 0, 0]);
  });

  it('starts a note heard twice running from the first, and fades it over a short gap', () => {
    expect(levels(trackNotes(rows([0, 0.5, 0.8, 0, 0.7, 0, 0, 0, 0])))).toEqual([0, 0.5, 0.8, 0.48, 0.7, 0.42, 0.25, 0, 0]);
  });
});

describe('melodyFrames', () => {
  const N = HIGHEST_NOTE - LOWEST_NOTE + 1;
  /** One row per entry: [midi, level] pairs heard in that frame, none for silence. */
  const rows = (frames: [number, number][][]) =>
    frames.map((heard) => {
      const row = new Float32Array(N);
      for (const [midi, v] of heard) row[midi - LOWEST_NOTE] = v;
      return row;
    });
  /** The loudest note of each frame as a MIDI number, 0 for silence, and how many were sounding. */
  const pitches = (out: Float32Array[]) => out.map((r) => r.reduce((n, v, k) => (v > 0 ? n + 1 : n), 0) === 0 ? 0 : r.findIndex((v) => v > 0) + LOWEST_NOTE);
  const held = (midi: number, n: number, v = 1): [number, number][][] => Array.from({ length: n }, () => [[midi, v]]);

  it('keeps one note per frame, the strongest', () => {
    const out = melodyFrames(rows(Array.from({ length: 6 }, () => [[60, 1], [72, 0.4], [67, 0.3]])));
    expect(out.every((r) => r.filter((v) => v > 0).length === 1)).toBe(true);
    expect(pitches(out)).toEqual([60, 60, 60, 60, 60, 60]);
  });

  it('turns a slide into the two notes it joins', () => {
    const slide = [...held(60, 8), ...held(62, 2), ...held(63, 2), ...held(64, 2), ...held(67, 8)];
    const p = pitches(melodyFrames(rows(slide)));
    expect([...new Set(p)].sort()).toEqual([60, 67]);
    expect(p[0]).toBe(60);
    expect(p[p.length - 1]).toBe(67);
  });

  it('holds a wobble between two neighboring pitches on one note', () => {
    const vibrato = [...held(60, 6), ...held(61, 2), ...held(60, 3), ...held(61, 2), ...held(60, 6)];
    expect([...new Set(pitches(melodyFrames(rows(vibrato))))]).toEqual([60]);
  });

  it('leaves two notes held long enough, and the silence between them', () => {
    const p = pitches(melodyFrames(rows([...held(60, 5), [], [], ...held(64, 5)])));
    expect(p).toEqual([60, 60, 60, 60, 60, 0, 0, 64, 64, 64, 64, 64]);
  });

  it('drops a short pitch with silence on both sides', () => {
    expect(pitches(melodyFrames(rows([[], ...held(60, 2), [], []])))).toEqual([0, 0, 0, 0, 0]);
  });

  it('keeps the level each frame was heard at', () => {
    const out = melodyFrames(rows([...held(60, 4, 0.5), ...held(60, 4, 1)]));
    expect(out.map((r) => r[60 - LOWEST_NOTE])).toEqual([0.5, 0.5, 0.5, 0.5, 1, 1, 1, 1]);
  });
});

describe('hearTake in melody mode', () => {
  it('hears a note from a take, and nothing else', () => {
    const rate = ANALYSIS_RATE;
    const frames = finish(hearTake(note(60, 1, rate), rate, 'melody'));
    const k = 60 - LOWEST_NOTE;
    expect(frames.some((r) => r[k] > 0)).toBe(true);
    expect(frames.every((row) => row.every((v, i) => i === k || v === 0))).toBe(true);
  });
});

describe('playNotes', () => {
  const rate = ANALYSIS_RATE;
  const take = mix(note(57, 1.5, rate));
  const frames = finish(hearTake(take, rate, 'chords'));

  for (const voice of PITCHED_VOICES) {
    it(`plays the note heard on the ${voice} voice, as long as the take`, () => {
      const out = finish(playHeard(frames, voice, take.length / rate))!;
      expect(out).not.toBeNull();
      expect(out.length).toBe(Math.round(1.5 * OUTPUT_RATE));
      expect(peak(out)).toBeCloseTo(0.8, 3);
      expect(dominant(out, OUTPUT_RATE)).toBeGreaterThan(217);
      expect(dominant(out, OUTPUT_RATE)).toBeLessThan(223);
    });
  }

  for (const voice of PITCHED_VOICES) {
    it(`fades a note still held at the end of the take to nothing on the ${voice} voice, so it doesn't end in a click`, () => {
      const out = finish(playHeard(frames, voice, take.length / rate))!;
      expect(Math.abs(out[out.length - 1])).toBe(0);
      // The last millisecond, where the note used to stop mid-wave at a good part of full level.
      expect(peak(out.subarray(out.length - Math.round(0.001 * OUTPUT_RATE)))).toBeLessThan(0.05);
      // It's still sounding a tenth of a second before the end.
      const before = out.subarray(out.length - Math.round(0.15 * OUTPUT_RATE), out.length - Math.round(0.1 * OUTPUT_RATE));
      expect(peak(before)).toBeGreaterThan(0.1);
    });
  }

  it('is silent before the note starts', () => {
    const late = new Float32Array(Math.round(1.5 * rate));
    late.set(note(57, 1, rate).subarray(0, rate), Math.round(0.5 * rate));
    const out = finish(playNotes(finish(hearTake(late, rate, 'chords')), 'bright', 1.5))!;
    const early = out.subarray(0, Math.round(0.3 * OUTPUT_RATE));
    expect(peak(early)).toBe(0);
  });

  it('gives back nothing when no notes were heard', () => {
    expect(finish(playNotes(finish(hearTake(new Float32Array(rate), rate, 'chords')), 'soft', 1))).toBeNull();
  });
});

describe('freezePad', () => {
  const rate = OUTPUT_RATE;
  const chord = mix(...[48, 52, 55].map((m) => note(m, PAD_SOURCE_SECONDS, rate)));

  it('holds the chord for as long as asked, fading in and out', () => {
    const pad = finish(freezePad(chord, rate, 4))!;
    expect(pad.length).toBe(4 * rate);
    expect(peak(pad)).toBeCloseTo(0.7, 3);
    expect(Math.abs(pad[0])).toBe(0);
    expect(Math.abs(pad[pad.length - 1])).toBeLessThan(0.01);
    for (const m of [48, 52, 55]) expect(strengthAt(pad, rate, noteFrequency(m))).toBeGreaterThan(0.5);
    // Between the notes, nothing much.
    for (const m of [50, 58]) expect(strengthAt(pad, rate, noteFrequency(m))).toBeLessThan(0.1);
  });

  it('keeps an even level through the middle', () => {
    const pad = finish(freezePad(chord, rate, 6))!;
    const loudness = (from: number) => {
      let sum = 0;
      for (let i = 0; i < rate / 2; i++) sum += pad[Math.round(from * rate) + i] ** 2;
      return Math.sqrt(sum / (rate / 2));
    };
    const a = loudness(1);
    const b = loudness(3);
    expect(b / a).toBeGreaterThan(0.7);
    expect(b / a).toBeLessThan(1.4);
  });

  it('comes out the same for the same seed', () => {
    const a = finish(freezePad(chord, rate, 1, 7))!;
    const b = finish(freezePad(chord, rate, 1, 7))!;
    expect(a).toEqual(b);
  });

  it('refuses a silent moment', () => {
    expect(finish(freezePad(new Float32Array(rate), rate, 4))).toBeNull();
  });

  it('is never longer than the longest pad', () => {
    expect(finish(freezePad(chord, rate, MAX_PAD_SECONDS + 30))!.length).toBe(MAX_PAD_SECONDS * rate);
  });

  it('works from an excerpt shorter than its window (the end of a take)', () => {
    const pad = finish(freezePad(chord.subarray(0, rate / 10), rate, 2));
    expect(pad).not.toBeNull();
  });
});

describe('seeded', () => {
  it('gives numbers from 0 to 1 that repeat for a seed', () => {
    const a = seeded(3);
    const b = seeded(3);
    const xs = Array.from({ length: 50 }, () => a());
    expect(xs).toEqual(Array.from({ length: 50 }, () => b()));
    expect(xs.every((x) => x >= 0 && x < 1)).toBe(true);
    expect(new Set(xs).size).toBe(50);
  });
});

describe('choosing a pad', () => {
  it('starts at the loudest stretch of the take', () => {
    const peaks = [0.01, 0.02, 0.01, 0.5, 0.9, 0.8, 0.7, 0.6, 0.5, 0.4, 0.3, 0.2, 0.1, 0.1, 0.1, 0.1, 0.1, 0.1];
    expect(loudestMoment(peaks, 0.05)).toBeCloseTo(0.15);
    expect(loudestMoment(null, 0.05)).toBe(0);
    expect(loudestMoment([], 0.05)).toBe(0);
  });

  it('offers bars at the song\'s tempo, or seconds without one', () => {
    expect(padLengths(120, 4)).toEqual([
      { label: '2 bars', seconds: 4 },
      { label: '4 bars', seconds: 8 },
      { label: '8 bars', seconds: 16 },
      { label: '16 bars', seconds: 32 },
    ]);
    // At 60 BPM, 16 bars is longer than a pad can be.
    expect(padLengths(60, 4).map((l) => l.label)).toEqual(['2 bars', '4 bars', '8 bars']);
    expect(padLengths(null, 4).map((l) => l.label)).toEqual(['4 s', '8 s', '16 s', '30 s']);
    expect(padLengths(10, 12)).toEqual([{ label: '60 s', seconds: 60 }]);
  });
});

describe('names', () => {
  const take: Take = { id: 't', file: 'audio/t.m4a', name: 'Take 3', duration: 30, recordedAt: '2026-12-11T10:00', starred: false, note: '' };
  it('says where the new take came from', () => {
    expect(synthTakeName(take)).toBe('Synth of Take 3');
    expect(synthTakeNote(take, 'warm', 'chords')).toBe('Made from Take 3 with the Warm sound.');
    expect(synthTakeNote(take, 'warm', 'melody')).toBe('Made from Take 3 with the Warm sound, one note at a time.');
    expect(padTakeName(take)).toBe('Pad from Take 3');
    expect(padTakeNote(take, 72.4)).toBe(`Made from Take 3 at 1:12.`);
  });
});

describe('the organ voice', () => {
  /** One cycle of a note at `hz`, sampled at the output rate, through `voiceWave` as the engine steps it. */
  function cycles(hz: number, count: number): Float64Array {
    const dt = hz / OUTPUT_RATE;
    const n = Math.round(count / dt);
    const out = new Float64Array(n);
    for (let i = 0; i < n; i++) out[i] = voiceWave('organ', (i * dt) % 1, 0, 0, dt, dt, dt);
    return out;
  }

  /** How much of `signal` is a sine at `hz`: the size of that one Fourier term, scaled to its amplitude. */
  function at(signal: Float64Array, hz: number): number {
    let re = 0;
    let im = 0;
    for (let i = 0; i < signal.length; i++) {
      const a = (2 * Math.PI * hz * i) / OUTPUT_RATE;
      re += signal[i] * Math.cos(a);
      im += signal[i] * Math.sin(a);
    }
    return (2 * Math.hypot(re, im)) / signal.length;
  }

  it('is a sine at the note and at two, three and four times it, as loud as ORGAN_HARMONICS says', () => {
    const wave = cycles(220, 40);
    ORGAN_HARMONICS.forEach((level, i) => expect(at(wave, 220 * (i + 1)), `harmonic ${i + 1}`).toBeCloseTo(level, 2));
    expect(at(wave, 220 * 5)).toBeLessThan(0.01);
    expect(at(wave, 110)).toBeLessThan(0.01);
  });

  it('leaves out a harmonic that would fold back down as a wrong note', () => {
    // 7 kHz: its 3rd harmonic, at 21 kHz, is under half the output rate, its 4th, at 28 kHz, is not.
    const hz = 7000;
    const wave = cycles(hz, 60);
    expect(at(wave, hz)).toBeCloseTo(ORGAN_HARMONICS[0], 2);
    expect(at(wave, 2 * hz)).toBeCloseTo(ORGAN_HARMONICS[1], 2);
    expect(at(wave, 3 * hz)).toBeCloseTo(ORGAN_HARMONICS[2], 2);
    // The 4th would be at 28 kHz and fold down to the output rate minus that; nothing is there.
    expect(at(wave, OUTPUT_RATE - 4 * hz)).toBeLessThan(0.01);
  });

  it('is about as loud as Soft, so changing voice does not jump in volume', () => {
    const rms = (voice: 'soft' | 'organ') => {
      const dt = 220 / OUTPUT_RATE;
      const n = Math.round(OUTPUT_RATE);
      let sum = 0;
      for (let i = 0; i < n; i++) sum += voiceWave(voice, (i * dt) % 1, 0, 0, dt, dt, dt) ** 2;
      return Math.sqrt(sum / n);
    };
    expect(rms('organ') / rms('soft')).toBeGreaterThan(0.85);
    expect(rms('organ') / rms('soft')).toBeLessThan(1.15);
  });

  it('comes up fast, stays at full level while held, and is not low-passed', () => {
    expect(voiceShape('organ')).toEqual({ attack: 0.005, release: 0.04, lowPass: 0 });
  });

  it('has the same harmonics, envelope and voice number as Synth.swift', () => {
    const swift = readFileSync(join(__dirname, '../../modules/song-audio/ios/Synth.swift'), 'utf8');
    expect(swift).toContain(`static let organHarmonics: [Double] = [${ORGAN_HARMONICS.join(', ')}]`);
    const shape = voiceShape('organ');
    expect(swift).toContain(`(${shape.attack}, ${shape.release}, ${shape.lowPass}), // organ`);
    // The voice is picked by program change in SYNTH_VOICES order, and the unit accepts up to the last.
    expect(swift).toContain(`voice = min(${SYNTH_VOICES.length - 1}, max(0, v))`);
    // The open keyboard sends the voice it was given, up to the last too: held to fewer, Organ played as Warm.
    expect(swift).toContain('program = UInt8(min(SynthKernel.shapes.count - 1, max(0, voice)))');
    expect(swift.match(/static let shapes[^=]*= \[\n((?: +\(.*\n)+)/)![1].trim().split('\n')).toHaveLength(SYNTH_VOICES.length);
    expect(SYNTH_VOICES.indexOf('organ')).toBe(4);
  });
});
