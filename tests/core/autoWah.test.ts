import { describe, expect, it } from 'vitest';
import { AUTO_WAH_START, HIGHEST, LOWEST, MOST_DRIVE_DB, MOST_Q, LEAST_Q, autoWah, nativeAutoWah, parseAutoWah, wahDrive, wahFrequency, wahQ } from '../../src/core/autoWah';
import { DEFAULT_EFFECTS, nativeEffects, parseEffects } from '../../src/core/effects';

const RATE = 48000;
const off = { on: false, ...AUTO_WAH_START };

function sine(hz: number, level: number, seconds = 0.5): Float32Array {
  return Float32Array.from({ length: Math.round(RATE * seconds) }, (_, i) => level * Math.sin((2 * Math.PI * hz * i) / RATE));
}

/** The level of the last half of a sound, once the follower has settled. */
function rms(x: Float32Array): number {
  const tail = x.slice(x.length / 2);
  return Math.sqrt(tail.reduce((s, v) => s + v * v, 0) / tail.length);
}

describe('the settings', () => {
  it('is read from a song file as off unless it says on, each setting in range', () => {
    expect(parseAutoWah(undefined, off)).toEqual(off);
    expect(parseAutoWah({ on: 'yes', sensitivity: 4, resonance: -1, direction: 'sideways', amount: 'x' }, off)).toEqual({ on: false, sensitivity: 1, resonance: 0, direction: 'up', amount: off.amount });
    expect(parseAutoWah({ on: true, sensitivity: 0.2, resonance: 0.3, direction: 'down', amount: 0.4 }, off)).toEqual({ on: true, sensitivity: 0.2, resonance: 0.3, direction: 'down', amount: 0.4 });
  });

  it('turns Sensitivity and Resonance into the numbers the filter takes', () => {
    expect(wahDrive(0)).toBe(0);
    expect(wahDrive(1)).toBe(MOST_DRIVE_DB);
    expect(wahQ(0)).toBe(LEAST_Q);
    expect(wahQ(1)).toBe(MOST_Q);
    expect(wahQ(7)).toBe(MOST_Q);
  });

  it('is in a track as off and reaches the engine', () => {
    expect(DEFAULT_EFFECTS.autoWah.on).toBe(false);
    expect(parseEffects({}).autoWah).toEqual(DEFAULT_EFFECTS.autoWah);
    const e = { ...DEFAULT_EFFECTS, autoWah: { on: true, sensitivity: 1, resonance: 0, direction: 'down' as const, amount: 0.5 } };
    expect(nativeEffects(e, 120, 4, 0)).toMatchObject({ autoWahOn: true, autoWahDrive: MOST_DRIVE_DB, autoWahQ: LEAST_Q, autoWahUp: false, autoWahMix: 0.5 });
    expect(nativeAutoWah(off).autoWahUp).toBe(true);
  });
});

describe('wahFrequency', () => {
  it('sits at the bottom in silence going up, and at the top going down', () => {
    expect(wahFrequency(0, 20, true)).toBeCloseTo(LOWEST, 6);
    expect(wahFrequency(0, 20, false)).toBeCloseTo(HIGHEST, 6);
  });

  it('moves further the louder the playing and the higher the Sensitivity, and stops at the end', () => {
    expect(wahFrequency(0.1, 0, true)).toBeLessThan(wahFrequency(0.3, 0, true));
    expect(wahFrequency(0.1, 0, true)).toBeLessThan(wahFrequency(0.1, 12, true));
    expect(wahFrequency(5, 30, true)).toBeCloseTo(HIGHEST, 6);
    expect(wahFrequency(0.3, 0, false)).toBeLessThan(wahFrequency(0.1, 0, false));
  });
});

describe('autoWah', () => {
  it('passes the sound as it was with Amount at 0', () => {
    const x = sine(500, 0.5);
    const [out] = autoWah([x], RATE, 20, 4, true, 0);
    expect(Array.from(out)).toEqual(Array.from(x));
  });

  it('keeps the length and leaves the input alone', () => {
    const x = sine(500, 0.5);
    const copy = Float32Array.from(x);
    const [out] = autoWah([x], RATE, 20, 4, true, 1);
    expect(out.length).toBe(x.length);
    expect(Array.from(x)).toEqual(Array.from(copy));
  });

  it('lets a high note through when played hard with the filter opening up, and not when closing down', () => {
    const loud = sine(HIGHEST, 0.8);
    const [up] = autoWah([loud], RATE, MOST_DRIVE_DB, 1, true, 1);
    const [down] = autoWah([loud], RATE, MOST_DRIVE_DB, 1, false, 1);
    expect(rms(up)).toBeGreaterThan(rms(loud) * 0.6);
    expect(rms(down)).toBeLessThan(rms(loud) * 0.1);
  });

  it('moves with how hard the part is played', () => {
    // A high note played softly with no Sensitivity keeps the filter low, so it's cut; played hard with full Sensitivity it opens.
    const soft = sine(2500, 0.05);
    const hard = sine(2500, 0.8);
    const [s] = autoWah([soft], RATE, 0, 2, true, 1);
    const [h] = autoWah([hard], RATE, MOST_DRIVE_DB, 2, true, 1);
    expect(rms(s) / rms(soft)).toBeLessThan(rms(h) / rms(hard) / 2);
  });

  it('keeps a low note at its level wherever the filter is, played hard or not', () => {
    // The note a band-pass swept up past used to lose almost all of it.
    for (const level of [0.05, 0.3, 0.8]) {
      const x = sine(220, level);
      const [out] = autoWah([x], RATE, MOST_DRIVE_DB, wahQ(AUTO_WAH_START.resonance), true, 1);
      expect(rms(out) / rms(x)).toBeGreaterThan(0.9);
      expect(rms(out) / rms(x)).toBeLessThan(1.1);
    }
  });

  it('lifts the cutoff by Q, more with more Resonance', () => {
    // With no Sensitivity and silence-level playing, going down holds the cutoff at the top.
    const x = sine(HIGHEST, 0.001);
    const [plain] = autoWah([x], RATE, 0, LEAST_Q, false, 1);
    const [ringing] = autoWah([x], RATE, 0, MOST_Q, false, 1);
    expect(rms(plain) / rms(x)).toBeCloseTo(LEAST_Q, 1);
    expect(rms(ringing) / rms(x)).toBeGreaterThan(MOST_Q * 0.9);
    expect(rms(ringing) / rms(x)).toBeLessThan(MOST_Q * 1.1);
  });

  it('moves both channels together, each through its own filter', () => {
    const left = sine(800, 0.6);
    const right = sine(800, 0.3);
    const [l, r] = autoWah([left, right], RATE, 0, 4, true, 1);
    const [alone] = autoWah([right], RATE, 0, 4, true, 1);
    // The right channel follows the louder left one, so it comes out as half the left, not as it would alone.
    for (let i = RATE / 4; i < RATE / 2; i += 101) expect(r[i]).toBeCloseTo(l[i] / 2, 4);
    expect(rms(r)).not.toBeCloseTo(rms(alone), 3);
  });

  it('stays finite with a loud, sharp sound at the most resonance', () => {
    const clicks = Float32Array.from({ length: RATE / 4 }, (_, i) => (i % 480 === 0 ? 1 : 0));
    const [out] = autoWah([clicks], RATE, MOST_DRIVE_DB, MOST_Q, true, 1);
    expect(out.every((v) => Number.isFinite(v) && Math.abs(v) < 4)).toBe(true);
  });
});
