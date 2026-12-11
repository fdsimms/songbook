import { describe, expect, it } from 'vitest';
import { extraFromMeasured, measureDelay } from '../../src/core/delay';

const BUCKET = 0.001;

/** A recording of `seconds` with room noise, and a click heard `delay` after each of `clicks`. */
function envelope(seconds: number, firstSampleAt: number, clicks: number[], delay: number, missing = new Set<number>()): number[] {
  const env = Array.from({ length: Math.round(seconds / BUCKET) }, (_, i) => 0.004 + 0.002 * Math.sin(i));
  clicks.forEach((t, n) => {
    if (missing.has(n)) return;
    const at = Math.round((t + delay - firstSampleAt) / BUCKET);
    for (let i = 0; i < 30; i++) if (env[at + i] !== undefined) env[at + i] = 0.5 * Math.exp(-i / 10);
  });
  return env;
}

const clicks = [0.6, 1.2, 1.8, 2.4, 3.0, 3.6, 4.2, 4.8];

describe('measureDelay', () => {
  it('finds the delay between playing a click and hearing it', () => {
    const env = envelope(5.5, 0.05, clicks, 0.183);
    expect(measureDelay({ envelope: env, bucket: BUCKET, firstSampleAt: 0.05, clicks })).toBeCloseTo(0.183, 2);
  });

  it('still measures with a few clicks lost', () => {
    const env = envelope(5.5, 0.05, clicks, 0.04, new Set([1, 5]));
    expect(measureDelay({ envelope: env, bucket: BUCKET, firstSampleAt: 0.05, clicks })).toBeCloseTo(0.04, 2);
  });

  it('gives up when most clicks weren’t heard', () => {
    const env = envelope(5.5, 0.05, clicks, 0.04, new Set([0, 1, 2, 3, 4]));
    expect(measureDelay({ envelope: env, bucket: BUCKET, firstSampleAt: 0.05, clicks })).toBeNull();
  });

  it('gives up on silence', () => {
    const env = envelope(5.5, 0.05, [], 0);
    expect(measureDelay({ envelope: env, bucket: BUCKET, firstSampleAt: 0.05, clicks })).toBeNull();
  });
});

describe('extraFromMeasured', () => {
  it('keeps what iOS did not report', () => {
    expect(extraFromMeasured(0.2, { inputLatency: 0.01, outputLatency: 0.04 })).toBe(0.15);
    expect(extraFromMeasured(0.02, { inputLatency: 0.01, outputLatency: 0.04 })).toBe(-0.03);
  });
});
