import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { Blend, BLENDS, blendShares } from '../../src/core/blend';
import { LEVEL_GLIDE } from '../../src/core/trackLevel';

const RATE = 48000;
const GLIDE = LEVEL_GLIDE * RATE;
const KINDS = Object.keys(BLENDS) as (keyof typeof BLENDS)[];
const largest = (x: ArrayLike<number>) => Array.from(x).reduce((most, v, i) => (i ? Math.max(most, Math.abs(v - x[i - 1])) : 0), 0);

/** The next `frames` samples of a sound going in at 0.25, the effect's dry sound at 0.2 and its own at 0.5. */
function play(blend: Blend, frames: number): Float32Array {
  const out = new Float32Array(frames).fill(0.25);
  blend.process(out, new Float32Array(frames).fill(0.2), new Float32Array(frames).fill(0.5));
  return out;
}
const set = (kind: keyof typeof BLENDS, amount: number) => {
  const blend = new Blend(RATE, kind);
  blend.set(true, amount);
  return blend;
};

describe('how much of an effect is heard', () => {
  it('is all dry at none and all effect at the most, however it is mixed', () => {
    for (const curve of ['power', 'straight'] as const) {
      expect(blendShares(0, curve)).toEqual({ dry: 1, wet: 0 });
      expect(blendShares(1, curve)).toEqual({ dry: 0, wet: 1 });
      expect(blendShares(7, curve)).toEqual({ dry: 0, wet: 1 });
      expect(blendShares(-1, curve)).toEqual({ dry: 1, wet: 0 });
    }
  });

  it("keeps the power of an echo and a distortion, and gives a reverb a straight share, as Apple's do", () => {
    // Measured on a Mac at 10, 25 and 75%.
    for (const [amount, dry, wet] of [[0.1, 0.9487, 0.3162], [0.25, 0.866, 0.5], [0.75, 0.5, 0.866]]) {
      expect(blendShares(amount, BLENDS.echo.curve).dry).toBeCloseTo(dry, 4);
      expect(blendShares(amount, BLENDS.echo.curve).wet).toBeCloseTo(wet, 4);
      expect(blendShares(amount, BLENDS.reverb.curve)).toEqual({ dry: 1 - amount, wet: amount });
    }
    expect(BLENDS.distortion.curve).toBe('power');
  });

  it('starts where it was set, with no glide', () => {
    expect(play(set('reverb', 0.5), 4)[0]).toBeCloseTo(0.5 * 0.25 + 0.5 * 0.5, 6);
    expect(play(set('echo', 0.36), 4)[0]).toBeCloseTo(0.8 * 0.25 + 0.6 * 0.5, 6);
    // The distortion's dry sound is what it passes with none of it mixed in.
    expect(play(set('distortion', 0.36), 4)[0]).toBeCloseTo(0.8 * 0.2 + 0.6 * 0.5, 6);
  });

  it('gets to a new amount in a hundredth of a second, evenly, and stays there', () => {
    for (const kind of KINDS) {
      const blend = set(kind, 0.2);
      const before = play(blend, 100)[99];
      blend.set(true, 0.8);
      const out = play(blend, 1000);
      const after = play(set(kind, 0.8), 1)[0];
      expect(largest([before, ...out])).toBeLessThan((Math.abs(after - before) / GLIDE) * 1.01);
      expect(out[GLIDE - 2]).not.toBe(after);
      expect(out[GLIDE - 1]).toBe(after);
      expect(out[999]).toBe(after);
    }
  });

  it('follows a line over the song without a step', () => {
    for (const kind of KINDS) {
      const at = (k: number) => 0.3 + 0.25 * Math.sin((k * 480 * 4 * Math.PI) / RATE);
      const blend = set(kind, at(0));
      const all: number[] = [];
      for (let k = 0; k < 100; k++) {
        blend.set(true, at(k));
        all.push(...play(blend, 480));
      }
      // The most the amount moves in one piece, over its length.
      expect(largest(all)).toBeLessThan(0.0001);
      expect(Math.max(...all) - Math.min(...all)).toBeGreaterThan(0.05);
    }
  });
});

describe('an effect turned off', () => {
  it('passes the sound as it is, and is not run', () => {
    for (const kind of KINDS) {
      const blend = new Blend(RATE, kind);
      expect(blend.resting).toBe(true);
      blend.set(false, 0.7);
      expect(blend.resting).toBe(true);
      expect(play(blend, 100).every((v) => v === 0.25)).toBe(true);
    }
  });

  it('fades out and in rather than jumping, and is run until the fade is done', () => {
    for (const kind of KINDS) {
      const blend = set(kind, 1);
      const on = play(blend, 10)[9];
      expect(blend.resting).toBe(false);
      blend.set(false, 1);
      const out = play(blend, GLIDE - 1);
      expect(largest([on, ...out])).toBeLessThan((0.25 / GLIDE) * 1.01);
      expect(blend.resting).toBe(false);
      expect(play(blend, 1)[0]).toBe(0.25);
      expect(blend.resting).toBe(true);
      blend.set(true, 1);
      expect(blend.resting).toBe(false);
      expect(largest([0.25, ...play(blend, 1000)])).toBeLessThan((0.25 / GLIDE) * 1.01);
    }
  });
});

describe('BlendedEffect.swift', () => {
  it('mixes each the same way, over the same time', () => {
    const swift = readFileSync(join(__dirname, '../../modules/song-audio/ios/BlendedEffect.swift'), 'utf8');
    const straight = KINDS.filter((k) => BLENDS[k].curve === 'straight');
    const colors = KINDS.filter((k) => BLENDS[k].colors);
    expect(swift).toContain(`case ${KINDS.join(', ')}`);
    expect(swift).toContain(`var keepsPower: Bool { self != .${straight.join()} }`);
    expect(swift).toContain(`var colors: Bool { self == .${colors.join()} }`);
    expect(swift).toContain('TrackLevelKernel.glide * rate');
  });
});
