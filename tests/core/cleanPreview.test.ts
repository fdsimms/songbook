import { describe, expect, it } from 'vitest';
import { JOIN_FADE, energyOf, fadedExcerpt, loudestStretch, passPosition, playedStretches, previewSegments } from '../../src/core/cleanPreview';

const RATE = 1000;
const tone = (seconds: number, level: number) => Float32Array.from({ length: Math.round(seconds * RATE) }, (_, i) => level * Math.sin(i / 3));

describe('loudestStretch', () => {
  const s = new Float32Array(10 * RATE);
  s.set(tone(10, 0.01));
  s.set(tone(1, 1), 1 * RATE);
  s.set(tone(2, 0.5), 6 * RATE);
  const energy = energyOf(s, RATE);

  it('finds the loudest stretch', () => {
    const got = loudestStretch(energy, 1, null)!;
    expect(got.from).toBeCloseTo(1, 1);
    expect(got.to).toBeCloseTo(2, 1);
  });

  it('skips a spike outside what the clips play', () => {
    const got = loudestStretch(energy, 2, [{ from: 3.02, to: 10 }])!;
    expect(got.from).toBeCloseTo(6, 1);
    expect(got.to).toBeCloseTo(8, 1);
  });

  it('stays inside one stretch, taking a short one whole', () => {
    const got = loudestStretch(energy, 5, [{ from: 6, to: 7 }])!;
    expect(got.from).toBeCloseTo(6);
    expect(got.to).toBeCloseTo(7);
  });

  it('takes the loudest of several', () => {
    const got = loudestStretch(energy, 2, [{ from: 3, to: 5 }, { from: 5.5, to: 9 }])!;
    expect(got.from).toBeCloseTo(6, 1);
  });

  it('is the whole recording when it is shorter than asked', () => {
    expect(loudestStretch(energyOf(tone(1, 0.5), RATE), 4, null)).toEqual({ from: 0, to: 1 });
  });

  it('is null for silence, for nothing and for no whole frame', () => {
    expect(loudestStretch(energyOf(new Float32Array(3 * RATE), RATE), 2, null)).toBeNull();
    expect(loudestStretch(energyOf(new Float32Array(0), RATE), 2, null)).toBeNull();
    expect(loudestStretch(energy, 2, [{ from: 4.01, to: 4.05 }])).toBeNull();
  });
});

describe('playedStretches', () => {
  const clip = (offset: number, length: number, takeId = 'a') => ({ takeId, offset, length });

  it('is what the clips of that take play, in order', () => {
    expect(playedStretches([clip(8, 2), clip(3, 1), clip(0, 9, 'b')], 'a')).toEqual([{ from: 3, to: 4 }, { from: 8, to: 10 }]);
  });

  it('joins a split clip back into one stretch', () => {
    expect(playedStretches([clip(5, 3), clip(8, 4), clip(6, 1)], 'a')).toEqual([{ from: 5, to: 12 }]);
  });

  it('is null when no clip plays the take', () => {
    expect(playedStretches([clip(0, 5, 'b')], 'a')).toBeNull();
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
