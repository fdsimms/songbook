import { describe, expect, it } from 'vitest';
import { JOIN_FADE, fadedExcerpt, loudestStretch, passPosition, previewSegments } from '../../src/core/cleanPreview';

const RATE = 1000;
const tone = (seconds: number, level: number) => Float32Array.from({ length: Math.round(seconds * RATE) }, (_, i) => level * Math.sin(i / 3));

describe('loudestStretch', () => {
  it('finds the loudest stretch', () => {
    const s = new Float32Array(10 * RATE);
    s.set(tone(2, 0.8), 6 * RATE);
    s.set(tone(10, 0.01).subarray(0, 4 * RATE), 0);
    const got = loudestStretch(s, RATE, 2)!;
    expect(got.from).toBeCloseTo(6, 1);
    expect(got.to).toBeCloseTo(8, 1);
  });

  it('is the whole recording when it is shorter than asked', () => {
    expect(loudestStretch(tone(1, 0.5), RATE, 4)).toEqual({ from: 0, to: 1 });
  });

  it('is null for silence and for nothing', () => {
    expect(loudestStretch(new Float32Array(3 * RATE), RATE, 2)).toBeNull();
    expect(loudestStretch(new Float32Array(0), RATE, 2)).toBeNull();
  });
});

describe('previewSegments', () => {
  it('plays the excerpt end to end, pass after pass, with no gap', () => {
    const segments = previewSegments(5);
    expect(segments.length).toBeGreaterThanOrEqual(2);
    segments.forEach((s, i) => expect(s).toEqual({ clip: 0, at: i * 5, offset: 0, length: 5 }));
  });

  it('runs long enough to listen for a while', () => {
    const segments = previewSegments(5);
    expect(segments[segments.length - 1].at + 5).toBeGreaterThanOrEqual(600);
  });
});

describe('passPosition', () => {
  it('is where in the excerpt the engine is, round the loop', () => {
    expect(passPosition(12, 5)).toBe(2);
    expect(passPosition(3, 5)).toBe(3);
    expect(passPosition(-1, 5)).toBe(0);
    expect(passPosition(4, 0)).toBe(0);
  });
});

describe('fadedExcerpt', () => {
  it('fades both ends, keeps every channel and leaves what it was given alone', () => {
    const loud = new Float32Array(2 * RATE).fill(0.5);
    const got = fadedExcerpt([loud, loud], RATE);
    expect(got).toHaveLength(2);
    expect(got[0][0]).toBe(0);
    expect(got[0][got[0].length - 1]).toBe(0);
    expect(got[0][Math.round(JOIN_FADE * RATE) + 5]).toBe(0.5);
    expect(loud[0]).toBe(0.5);
  });
});
