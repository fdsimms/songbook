import { describe, expect, it } from 'vitest';
import { effectControls } from '../../src/core/effectControls';
import { effectPicture, eqCurve, spectrumBars } from '../../src/core/effectPictures';
import { EFFECT_STEPS } from '../../src/core/effectOrder';
import { DEFAULT_EFFECTS } from '../../src/core/effects';
import { SPECTRUM_FREQS } from '../../src/core/spectrum';

const TIMES = { bpm: 92, beatsPerBar: 4, beatUnit: 4 };
const e = DEFAULT_EFFECTS;
/** Every height a path goes to. */
const numbers = (d: string) => (d.match(/-?\d+(\.\d+)?/g) ?? []).map(Number);

describe('effectPicture', () => {
  it('draws something for every effect, at any size a card has', () => {
    for (const step of EFFECT_STEPS) {
      for (const [w, h] of [[126, 78], [152, 58], [340, 104]] as const) {
        const p = effectPicture(e, step, w, h);
        const all = [p.faint, p.solid, p.line, p.dashed, p.fill].join('');
        expect(all.length, step).toBeGreaterThan(20);
        expect(all, step).not.toMatch(/NaN|Infinity|undefined/);
        for (const v of numbers(all)) {
          expect(v, step).toBeGreaterThanOrEqual(-1);
          expect(v, step).toBeLessThanOrEqual(w + 1);
        }
      }
    }
  });

  it("changes with every knob and every choice that changes the sound's shape", () => {
    for (const step of EFFECT_STEPS) {
      const { knobs, choices } = effectControls(e, step, TIMES);
      for (const k of knobs) {
        // A shaper left alone changes nothing, so both ends are compared rather than with where it is.
        const [low, high] = [k.set(k.min), k.set(k.max)].map((s) => JSON.stringify(effectPicture(s, step, 250, 80)));
        expect(low, `${step} ${k.id}`).not.toBe(high);
      }
      for (const ch of choices) {
        // How fast it works and how it's turned back up aren't things a still picture shows.
        if (['attack', 'release', 'turnUp', 'at', 'kind'].includes(ch.id)) continue;
        const seen = new Set(ch.options.map((o) => JSON.stringify(effectPicture(ch.set(o.value), step, 250, 80))));
        expect(seen.size, `${step} ${ch.id}`).toBeGreaterThan(1);
      }
    }
  });

  it('fades more of the phrase as the gate goes silent below a higher level', () => {
    const faint = (below: number) => (effectPicture({ ...e, gate: { on: true, below } }, 'gate', 250, 80).faint.match(/M/g) ?? []).length;
    expect(faint(-20)).toBeGreaterThan(faint(-70));
  });

  it('draws a flat EQ through the middle and a boost above it', () => {
    const flat = eqCurve({ on: true, lowCut: false, bands: [] }, 200, 80);
    expect(flat).toMatch(/^M2\.0 40\.0/);
    expect(new Set(flat.split(/[ML]/).filter(Boolean).map((p) => p.split(' ')[1]))).toEqual(new Set(['40.0']));
    const boosted = eqCurve({ on: true, lowCut: false, bands: [{ kind: 'bell', on: true, at: 1000, db: 12, width: 1 }] }, 200, 80);
    expect(Math.min(...boosted.split(/[ML]/).filter(Boolean).map((p) => Number(p.split(' ')[1])))).toBeLessThan(25);
  });
});

describe('spectrumBars', () => {
  const flat = SPECTRUM_FREQS.map(() => -30);
  /** Each bar's height, left to right. */
  const heights = (d: string) => [...d.matchAll(/ ([\d.]+)V([\d.]+)/g)].map((m) => Number(m[1]) - Number(m[2]));
  it('draws nothing without a spectrum, or for silence', () => {
    expect(spectrumBars(null, 200, 80)).toBe('');
    expect(spectrumBars(SPECTRUM_FREQS.map(() => null), 200, 80)).toBe('');
    expect(spectrumBars(flat, 0, 80)).toBe('');
  });
  it('is level for a level sound, and inside its height', () => {
    const all = heights(spectrumBars(flat, 200, 80));
    expect(all.length).toBeGreaterThan(10);
    expect(new Set(all).size).toBe(1);
    expect(all[0]).toBeLessThan(80);
  });
  it('is tallest where the sound is loudest, and leaves out what is far quieter', () => {
    const bass = SPECTRUM_FREQS.map((f) => (f < 200 ? -10 : f < 2000 ? -40 : -90));
    const all = heights(spectrumBars(bass, 200, 80));
    expect(all[0]).toBeGreaterThan(all[all.length - 1]!);
    expect(all.length).toBeLessThan(heights(spectrumBars(flat, 200, 80)).length);
  });
});
