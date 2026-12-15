import { describe, expect, it } from 'vitest';
import {
  CHORUS_DELAY,
  CHORUS_DEPTH,
  CHORUS_SPEEDS,
  PHASER_BARS,
  TREMOLO_BEATS,
  allpassCoefficient,
  chorusPeriod,
  chorusSpeedLabel,
  cycleAt,
  modulate,
  phaserPeriod,
  phaserSpeedLabel,
  tremoloGain,
  tremoloPeriod,
  tremoloSpeedLabel,
  type ModulationKind,
} from '../../src/core/modulation';

const RATE = 8000;
const KINDS: ModulationKind[] = ['chorus', 'doubler', 'tremolo', 'phaser'];

function sine(freq: number, seconds: number, rate = RATE): Float32Array {
  return Float32Array.from({ length: Math.round(seconds * rate) }, (_, i) => Math.sin((2 * Math.PI * freq * i) / rate) * 0.5);
}

const rms = (x: Float32Array, from = 0, to = x.length) => Math.sqrt(x.slice(from, to).reduce((s, v) => s + v * v, 0) / Math.max(1, to - from));

describe('paces', () => {
  it('are worked out from the tempo and the bar', () => {
    expect(chorusPeriod('beat', 120, 4)).toBe(0.5);
    expect(chorusPeriod('twoBars', 60, 3)).toBe(6);
    expect(tremoloPeriod(0.25, 120)).toBe(0.125);
    expect(phaserPeriod(2, 90, 4)).toBeCloseTo(16 / 3);
    // No tempo: 120 BPM.
    expect(tremoloPeriod(1, null)).toBe(0.5);
  });

  it('are named as the screens name them', () => {
    expect(CHORUS_SPEEDS.map((s) => chorusSpeedLabel(s, 100, 4))).toEqual(['1 beat', '2 beats', '1 bar', '2 bars']);
    expect(TREMOLO_BEATS.map((b) => tremoloSpeedLabel(b, 100, 4))).toEqual(['1/16 note', '1/8 note', '1/4 note', '1/2 note']);
    expect(tremoloSpeedLabel(2, 100, 2)).toBe('Whole note');
    expect(tremoloSpeedLabel(0.5, 100, 8)).toBe('1/16 note');
    expect(PHASER_BARS.map((b) => phaserSpeedLabel(b, 100, 4))).toEqual(['1 bar', '2 bars', '4 bars', '8 bars']);
    expect(chorusSpeedLabel('bar', null, 4)).toBe('2 s');
  });
});

describe('cycleAt', () => {
  it('starts each cycle at 0 and is at 1 halfway, from the song time', () => {
    expect(cycleAt(0, 2)).toBeCloseTo(0);
    expect(cycleAt(1, 2)).toBeCloseTo(1);
    expect(cycleAt(4, 2)).toBeCloseTo(0);
    expect(cycleAt(5, 0)).toBe(0);
  });
});

describe('tremoloGain', () => {
  it('turns down by most 90% at full amount, and not at all with none', () => {
    expect(tremoloGain(0, 1, false)).toBe(1);
    expect(tremoloGain(1, 1, false)).toBeCloseTo(0.1);
    expect(tremoloGain(1, 0, false)).toBe(1);
    expect(tremoloGain(0.5, 1, false)).toBeCloseTo(0.55);
  });

  it('choppy sits at either end most of the cycle', () => {
    expect(tremoloGain(0.2, 1, true)).toBe(1);
    expect(tremoloGain(0.8, 1, true)).toBeCloseTo(0.1);
  });
});

describe('modulate', () => {
  it('passes the sound through at no amount', () => {
    const x = sine(440, 0.1);
    for (const kind of KINDS) expect(modulate(kind, [x], RATE, { amount: 0, period: 1, option: false }, 0)[0]).toEqual(x);
  });

  it('keeps silence silent and every sample finite', () => {
    const silence = new Float32Array(800);
    const x = sine(440, 0.5);
    for (const kind of KINDS) {
      expect(modulate(kind, [silence, silence], RATE, { amount: 1, period: 0.5, option: true }, 3)[0].every((v) => v === 0)).toBe(true);
      expect(modulate(kind, [x, x], RATE, { amount: 1, period: 0.5, option: true }, 3).every((c) => c.every(Number.isFinite))).toBe(true);
    }
  });

  it('tremolo is loud at the start of a cycle and quiet halfway, wherever playback starts', () => {
    const x = new Float32Array(RATE).fill(0.5);
    const [out] = modulate('tremolo', [x], RATE, { amount: 1, period: 1, option: false }, 0);
    expect(out[0]).toBeCloseTo(0.5);
    expect(out[RATE / 2]).toBeCloseTo(0.05);
    // Started halfway through the song's cycle, the first sample is already quiet.
    const [late] = modulate('tremolo', [x], RATE, { amount: 1, period: 1, option: false }, 2.5);
    expect(late[0]).toBeCloseTo(0.05);
  });

  it('chorus mixes in a copy between 8 and 16 ms late', () => {
    const impulse = new Float32Array(400);
    impulse[0] = 1;
    const [out] = modulate('chorus', [impulse], RATE, { amount: 1, period: 1, option: false }, 0);
    expect(out[0]).toBeCloseTo(0.5);
    const lateAt = out.findIndex((v, i) => i > 0 && v > 0.05);
    const seconds = lateAt / RATE;
    expect(seconds).toBeGreaterThanOrEqual(CHORUS_DELAY - CHORUS_DEPTH - 1 / RATE);
    expect(seconds).toBeLessThanOrEqual(CHORUS_DELAY + CHORUS_DEPTH + 1 / RATE);
  });

  it('doubler spread puts a different copy on each side; in the middle, both sides get the same', () => {
    const x = sine(220, 0.5);
    const [l, r] = modulate('doubler', [x, x], RATE, { amount: 1, period: 0, option: true }, 0);
    expect(l.some((v, i) => Math.abs(v - r[i]) > 0.01)).toBe(true);
    const [ml, mr] = modulate('doubler', [x, x], RATE, { amount: 1, period: 0, option: false }, 0);
    expect(ml).toEqual(mr);
  });

  it('phaser cuts a notch where its stages turn the sound half way round, and rings where they turn it all the way', () => {
    // Held at the bottom of the sweep (a song time at the start of a long cycle), each stage turns a tone
    // at 300 Hz a quarter round, so four come back in step and the feedback lifts it. Where each turns it an
    // eighth round, four together are half a turn out, and half of it against the track cancels.
    const notchAt = (RATE / Math.PI) * Math.atan(Math.tan((Math.PI * 300) / RATE) * Math.tan(Math.PI / 8));
    const settings = { amount: 1, period: 1000, option: false };
    const through = (freq: number) => {
      const x = sine(freq, 1);
      return rms(modulate('phaser', [x], RATE, settings, 0)[0], RATE / 2) / rms(x, RATE / 2);
    };
    expect(through(notchAt)).toBeLessThan(0.2);
    expect(through(300)).toBeGreaterThan(1.2);
  });

  it('allpass coefficient is negative below a quarter of the rate and 0 at it', () => {
    expect(allpassCoefficient(300, 48000)).toBeLessThan(0);
    expect(allpassCoefficient(12000, 48000)).toBeCloseTo(0);
  });
});
