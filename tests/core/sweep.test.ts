import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { LiveSynth } from '../../src/core/liveSynth';
import { renderNotes } from '../../src/core/noteSound';
import * as sweep from '../../src/core/sweep';
import { LIVE_SWEEP, SWEEP_VOICES, Sweep, isSweep, type SweepVoice } from '../../src/core/sweep';
import { PITCHED_VOICES, SYNTH_VOICES, voiceShape } from '../../src/core/synth';

const RATE = 44100;
const read = (path: string) => readFileSync(join(__dirname, '../../modules/song-audio', path), 'utf8');

/** One note from the start, `held` seconds long. */
function note(voice: SweepVoice, pitch: number, held: number): Float32Array {
  const work = renderNotes([{ id: 'n', pitch, start: 0, length: held, velocity: 127 }], voice, held + 0.5, RATE);
  let step = work.next();
  while (!step.done) step = work.next();
  return step.value;
}

const rms = (x: ArrayLike<number>, from: number, to: number) => {
  let sum = 0;
  const a = Math.round(from * RATE);
  const b = Math.round(to * RATE);
  for (let i = a; i < b; i++) sum += x[i] * x[i];
  return Math.sqrt(sum / (b - a));
};

/** How fast it moves for its size: how much of the sound is high. */
const bright = (x: ArrayLike<number>, from: number, to: number) => {
  const d = new Float64Array(x.length);
  for (let i = 1; i < x.length; i++) d[i] = x[i] - x[i - 1];
  return rms(d, from, to) / rms(x, from, to);
};

describe('the noise sweeps', () => {
  it('come last of the synth voices, and are the only ones that play no tune', () => {
    expect(SYNTH_VOICES).toEqual([...PITCHED_VOICES, ...SWEEP_VOICES]);
    expect(SYNTH_VOICES.filter(isSweep)).toEqual(SWEEP_VOICES);
  });

  it('take as long as the note, however long it is', () => {
    for (const seconds of [1, 6]) {
      const up = note('noiseUp', 60, seconds);
      const down = note('noiseDown', 60, seconds);
      const at = (share: number): [number, number] => [seconds * share - 0.05, seconds * share + 0.05];
      for (const [x, near, far] of [[up, 0.1, 0.9], [down, 0.9, 0.1]] as const) {
        expect(bright(x, ...at(0.5))).toBeGreaterThan(bright(x, ...at(near)) * 1.5);
        expect(bright(x, ...at(far))).toBeGreaterThan(bright(x, ...at(0.5)) * 1.5);
        expect(rms(x, ...at(far))).toBeGreaterThan(rms(x, ...at(near)) * 5);
      }
    }
  });

  it('sweep higher on a higher note', () => {
    expect(bright(note('noiseUp', 72, 1), 0.4, 0.6)).toBeGreaterThan(bright(note('noiseUp', 48, 1), 0.4, 0.6) * 1.5);
  });

  it('play the same live as on the track when the key is held for as long as a live sweep takes', () => {
    for (const voice of SWEEP_VOICES) {
      const held = Math.round(LIVE_SWEEP * RATE);
      const want = note(voice, 64, LIVE_SWEEP);
      const live = new LiveSynth(voice, RATE);
      const got = new Float32Array(want.length);
      live.noteOn(64, 127);
      for (let at = 0; at < held; at += 700) live.render(got, at, Math.min(700, held - at));
      live.noteOff(64);
      live.render(got, held, got.length - held);
      let worst = 0;
      for (let i = 0; i < got.length; i++) worst = Math.max(worst, Math.abs(got[i] - want[i]));
      expect(worst, voice).toBeLessThan(1e-6);
    }
  });

  it('stay finite and in range at the lowest and highest notes', () => {
    for (const voice of SWEEP_VOICES) {
      for (const pitch of [0, 127]) {
        const x = note(voice, pitch, 0.5);
        expect(x.every((v) => Number.isFinite(v) && Math.abs(v) <= 1)).toBe(true);
      }
    }
  });
});

describe('Sweep.swift', () => {
  it('has the same numbers, voices and envelopes', () => {
    const swift = read('ios/Sweep.swift');
    const numbers = { live: 'LIVE_SWEEP', top: 'SWEEP_TOP', topLeast: 'SWEEP_TOP_LEAST', topMost: 'SWEEP_TOP_MOST', octaves: 'SWEEP_OCTAVES', dip: 'SWEEP_DIP', damping: 'SWEEP_DAMPING', level: 'SWEEP_LEVEL', step: 'SWEEP_STEP' } as const;
    for (const [name, here] of Object.entries(numbers)) expect(Number(swift.match(new RegExp(`static let ${name} = ([\\d.]+)`))![1]), name).toBe(sweep[here]);
    const synth = read('ios/Synth.swift');
    expect(synth).toContain(`static let firstSweep = ${SYNTH_VOICES.indexOf(SWEEP_VOICES[0])}`);
    for (const v of SWEEP_VOICES) {
      const s = voiceShape(v);
      expect(synth).toContain(`(${s.attack}, ${s.release}, ${s.lowPass}), // ${v}`);
    }
  });

  it('is checked on a Mac against the samples made here', () => {
    // check/main.swift's `sweepSamples`: up?, pitch, length in samples, rate, which sample, and its value here.
    const table = read('check/main.swift').match(/let sweepSamples[^\n]*\n([\s\S]*?)\n\]/)![1];
    const rows = [...table.matchAll(/\((true|false), (\d+), (\d+), (\d+), (\d+), (-?[\d.]+)\)/g)];
    expect(rows.length).toBeGreaterThanOrEqual(8);
    for (const [, up, pitch, length, rate, sample, value] of rows) {
      const out = new Float64Array(Number(sample) + 1);
      new Sweep(up === 'true' ? 'noiseUp' : 'noiseDown', Number(pitch), Number(length), Number(rate)).fill(out, out.length);
      expect(out[Number(sample)], `${up} ${pitch} ${length} ${rate} ${sample}`).toBeCloseTo(Number(value), 6);
    }
  });
});
