import { describe, expect, it } from 'vitest';
import { DEFAULT_EFFECTS, nativeEffects, parseEffects } from '../../src/core/effects';
import { DIFF_RANGE, MAX_GAIN_DB, TRANSIENT_START, nativeTransientShaper, parseTransientShaper, shapeGainDb, shapeLabel, shapeTransients } from '../../src/core/transientShaper';

const RATE = 48000;
const off = { on: false, ...TRANSIENT_START };

/** A decaying 200 Hz burst starting at `at`, like a struck drum: the start is loud, the tail dies away over `decay` seconds. */
function hit(length: number, at: number, decay: number): Float32Array {
  const out = new Float32Array(length);
  for (let i = at; i < length; i++) {
    const t = (i - at) / RATE;
    out[i] = 0.8 * Math.exp(-t / decay) * Math.sin(2 * Math.PI * 200 * t);
  }
  return out;
}

const peak = (x: Float32Array, from: number, to: number) => x.slice(from, to).reduce((m, v) => Math.max(m, Math.abs(v)), 0);

describe('the settings', () => {
  it('is read from a song file as off unless it says on, within -1 to 1', () => {
    expect(parseTransientShaper(undefined, off)).toEqual(off);
    expect(parseTransientShaper({ on: 'yes', attack: 9, sustain: -9 }, off)).toEqual({ on: false, attack: 1, sustain: -1 });
    expect(parseTransientShaper({ on: true, attack: -0.3, sustain: 0.4 }, off)).toEqual({ on: true, attack: -0.3, sustain: 0.4 });
    expect(parseTransientShaper({ on: true, attack: 'x' }, off).attack).toBe(off.attack);
  });

  it('says what each setting comes to on its slider', () => {
    expect(shapeLabel(0)).toBe('Unchanged');
    expect(shapeLabel(0.004)).toBe('Unchanged');
    expect(shapeLabel(0.4)).toBe('Up 40%');
    expect(shapeLabel(-1)).toBe('Down 100%');
  });

  it('is in a track as off and reaches the engine', () => {
    expect(DEFAULT_EFFECTS.transientShaper.on).toBe(false);
    expect(parseEffects({}).transientShaper).toEqual(DEFAULT_EFFECTS.transientShaper);
    const e = { ...DEFAULT_EFFECTS, transientShaper: { on: true, attack: 0.25, sustain: -0.5 } };
    expect(nativeEffects(e, 120, 4, 0)).toMatchObject({ transientShaperOn: true, transientShaperAttack: 0.25, transientShaperSustain: -0.5 });
    expect(nativeTransientShaper({ on: false, attack: 0, sustain: 0 })).toEqual({ transientShaperOn: false, transientShaperAttack: 0, transientShaperSustain: 0 });
  });
});

describe('shapeGainDb', () => {
  it('is no change when both settings are 0, whatever the gap', () => {
    for (const d of [-20, -6, 0, 3, 40]) expect(shapeGainDb(d, 0, 0)).toBe(0);
  });

  it('turns the start by Attack and the tail by Sustain, each only on its side', () => {
    expect(shapeGainDb(DIFF_RANGE, 1, -1)).toBe(MAX_GAIN_DB);
    expect(shapeGainDb(-DIFF_RANGE, 1, -1)).toBe(-MAX_GAIN_DB);
    expect(shapeGainDb(DIFF_RANGE, -1, 1)).toBe(-MAX_GAIN_DB);
    expect(shapeGainDb(-DIFF_RANGE, -1, 1)).toBe(MAX_GAIN_DB);
    expect(shapeGainDb(6, 1, 1)).toBe(MAX_GAIN_DB / 2);
  });

  it('stops at the limit however big the gap', () => {
    expect(shapeGainDb(90, 1, 0)).toBe(MAX_GAIN_DB);
    expect(shapeGainDb(-90, 0, 1)).toBe(MAX_GAIN_DB);
  });
});

describe('shapeTransients', () => {
  const length = RATE / 2;
  const drum = hit(length, 4800, 0.12);

  it('passes the sound as it was with both settings at 0, and with silence', () => {
    const [out] = shapeTransients([drum], RATE, 0, 0);
    expect(Array.from(out)).toEqual(Array.from(drum));
    const [quiet] = shapeTransients([new Float32Array(1000)], RATE, 1, 1);
    expect(Math.max(...quiet)).toBe(0);
  });

  it('keeps the length and adds no delay', () => {
    const [out] = shapeTransients([drum], RATE, 0.5, 0.5);
    expect(out.length).toBe(drum.length);
    expect(out[4799]).toBe(0);
  });

  it('turns the start of a hit up with Attack up, and down with Attack down', () => {
    const start = [4800, 4800 + 480] as const;
    const [up] = shapeTransients([drum], RATE, 1, 0);
    const [down] = shapeTransients([drum], RATE, -1, 0);
    expect(peak(up, ...start)).toBeGreaterThan(peak(drum, ...start) * 1.3);
    expect(peak(down, ...start)).toBeLessThan(peak(drum, ...start) * 0.8);
  });

  it('turns the tail up with Sustain up, and leaves the very start alone', () => {
    const tail = [4800 + 7200, 4800 + 14400] as const;
    const [up] = shapeTransients([drum], RATE, 0, 1);
    const [down] = shapeTransients([drum], RATE, 0, -1);
    expect(peak(up, ...tail)).toBeGreaterThan(peak(drum, ...tail) * 1.3);
    expect(peak(down, ...tail)).toBeLessThan(peak(drum, ...tail) * 0.8);
    expect(peak(up, 4800, 4800 + 24)).toBeCloseTo(peak(drum, 4800, 4800 + 24), 1);
  });

  it('works the same on a quiet hit as a loud one', () => {
    const quiet = drum.map((v) => v * 0.1);
    const start = [4800, 4800 + 480] as const;
    const [a] = shapeTransients([drum], RATE, 1, 0);
    const [b] = shapeTransients([quiet], RATE, 1, 0);
    expect(peak(b, ...start) / peak(quiet, ...start)).toBeCloseTo(peak(a, ...start) / peak(drum, ...start), 1);
  });

  it('gives both channels the same gain, so a stereo part keeps its picture', () => {
    const left = drum;
    const right = drum.map((v) => v * 0.5);
    const [l, r] = shapeTransients([left, right], RATE, 1, 1);
    for (let i = 4800; i < 4800 + 2400; i += 97) {
      if (left[i] !== 0) expect(r[i] / l[i]).toBeCloseTo(0.5, 4);
    }
  });

  it('leaves the input alone', () => {
    const copy = Float32Array.from(drum);
    shapeTransients([drum], RATE, 1, -1);
    expect(Array.from(drum)).toEqual(Array.from(copy));
  });
});
