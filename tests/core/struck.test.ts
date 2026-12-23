import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { LiveSynth } from '../../src/core/liveSynth';
import { PIANO_PARTIALS, PIANO_STRETCH, STRUCK_QUIET, STRUCK_VOICES, Struck, isStruck, type StruckVoice } from '../../src/core/struck';
import { SWEEP_VOICES } from '../../src/core/sweep';
import { OUTPUT_RATE, SYNTH_VOICES, noteFrequency, voiceShape } from '../../src/core/synth';

const RATE = OUTPUT_RATE;
const read = (path: string) => readFileSync(join(__dirname, '../../modules/song-audio', path), 'utf8');

function note(voice: StruckVoice, pitch: number, velocity: number, seconds: number, rate = RATE): Float64Array {
  const out = new Float64Array(Math.round(seconds * rate));
  new Struck(voice, noteFrequency(pitch), velocity, rate).fill(out, out.length);
  return out;
}

function rms(x: Float64Array, from: number, to: number): number {
  let sum = 0;
  for (let i = Math.round(from * RATE); i < Math.round(to * RATE); i++) sum += x[i] * x[i];
  return Math.sqrt(sum / Math.round((to - from) * RATE));
}

/** How much of `x` is a sine at `hz`. */
function at(x: Float64Array, hz: number): number {
  let re = 0;
  let im = 0;
  for (let i = 0; i < x.length; i++) {
    re += x[i] * Math.cos((2 * Math.PI * hz * i) / RATE);
    im += x[i] * Math.sin((2 * Math.PI * hz * i) / RATE);
  }
  return (2 * Math.hypot(re, im)) / x.length;
}

describe('the struck voices', () => {
  it('come just before the noise sweeps, in the order Synth.swift counts them', () => {
    expect(SYNTH_VOICES.slice(-SWEEP_VOICES.length - STRUCK_VOICES.length, -SWEEP_VOICES.length)).toEqual(STRUCK_VOICES);
    expect(SYNTH_VOICES.filter(isStruck)).toEqual(STRUCK_VOICES);
    const swift = read('ios/Synth.swift');
    expect(swift).toContain(`static let firstStruck = ${SYNTH_VOICES.indexOf(STRUCK_VOICES[0])}`);
    for (const v of STRUCK_VOICES) {
      const s = voiceShape(v);
      expect(swift).toContain(`(${s.attack}, ${s.release}, ${s.lowPass}), // ${v}`);
    }
  });

  for (const voice of STRUCK_VOICES) {
    describe(voice, () => {
      it('fades while it is held, sooner for a high note than a low one', () => {
        const drop = (pitch: number) => {
          const x = note(voice, pitch, 100, 2);
          return rms(x, 1.5, 1.7) / rms(x, 0.02, 0.22);
        };
        expect(drop(60)).toBeLessThan(0.6);
        expect(drop(60)).toBeGreaterThan(0.05);
        expect(drop(84)).toBeLessThan(drop(36));
      });

      it('is brighter when hit harder', () => {
        // How fast it moves for its size: the part of the sound that is high.
        const bright = (velocity: number) => {
          const x = note(voice, 60, velocity, 0.3);
          return rms(x.map((v, i) => (i ? v - x[i - 1] : 0)), 0, 0.3) / rms(x, 0, 0.3);
        };
        expect(bright(120)).toBeGreaterThan(1.15 * bright(40));
      });

      it('is in tune', () => {
        const x = note(voice, 69, 90, 1);
        expect(at(x, 440)).toBeGreaterThan(5 * at(x, 440 * 2 ** (50 / 1200)));
        expect(at(x, 440)).toBeGreaterThan(5 * at(x, 440 * 2 ** (-50 / 1200)));
      });

      it('sounds the same whatever size of block it is asked for in', () => {
        const whole = note(voice, 64, 110, 0.5);
        const s = new Struck(voice, noteFrequency(64), 110, RATE);
        const block = new Float64Array(333);
        for (let from = 0; from < whole.length; from += 333) {
          const n = Math.min(333, whole.length - from);
          s.fill(block, n);
          for (let i = 0; i < n; i++) if (block[i] !== whole[from + i]) throw new Error(`differs at ${from + i}`);
        }
      });

      it('is finite and in range over the whole keyboard, and falls silent', () => {
        for (let pitch = 0; pitch < 128; pitch += 7) {
          for (const v of note(voice, pitch, 127, 0.2)) if (!(Math.abs(v) < 4)) throw new Error(`${pitch}: ${v}`);
        }
        const long = note(voice, 72, 127, 40);
        expect(rms(long, 39, 40)).toBeLessThan(0.001);
      });
    });
  }

  it('leaves out a partial that would fold back as a wrong note', () => {
    // 3.5 kHz: Piano's 7th partial, at about 24.7 kHz, would fold down to about 19.4 kHz.
    const x = new Float64Array(RATE / 2);
    new Struck('piano', 3500, 127, RATE).fill(x, x.length);
    const seventh = 7 * 3500 * Math.sqrt(1 + PIANO_STRETCH * 49);
    expect(at(x, RATE - seventh)).toBeLessThan(0.001);
  });

  it('lets a note finish on the sound it began on when another is picked', () => {
    for (const [from, to] of [['piano', 'soft'], ['soft', 'piano']] as const) {
      const run = (change: boolean) => {
        const s = new LiveSynth(from, RATE);
        const out = new Float32Array(4000);
        s.noteOn(60, 100);
        s.render(out, 0, 2000);
        if (change) s.setVoice(to);
        s.render(out, 2000, 2000);
        return out;
      };
      expect(Array.from(run(true))).toEqual(Array.from(run(false)));
    }
  });
});

describe('Struck.swift', () => {
  it('has the same numbers', () => {
    const swift = read('ios/Struck.swift');
    expect(swift).toContain(`static let pianoPartials: [Double] = [${PIANO_PARTIALS.join(', ')}]`);
    expect(swift).toContain(`static let pianoStretch = ${PIANO_STRETCH}`);
    expect(swift).toContain(`static let quiet = ${STRUCK_QUIET.toFixed(5)}`);
  });

  it('is checked on a Mac against the samples made here', () => {
    // check/main.swift's `struckSamples`: piano?, pitch, velocity, rate, which sample, and its value here.
    const table = read('check/main.swift').match(/let struckSamples[^\n]*\n([\s\S]*?)\n\]/)![1] + '\n';
    const rows = [...table.matchAll(/^ {2}\((true|false), (\d+), (\d+), (\d+), (\d+), (-?[\d.]+)\),$/gm)];
    expect(rows.length).toBeGreaterThanOrEqual(12);
    for (const [, piano, pitch, velocity, rate, sample, value] of rows) {
      const x = note(piano === 'true' ? 'piano' : 'electricPiano', Number(pitch), Number(velocity), (Number(sample) + 1) / Number(rate), Number(rate));
      expect(x[Number(sample)], `${piano} ${pitch} ${velocity} ${rate} ${sample}`).toBeCloseTo(Number(value), 6);
    }
  });
});
