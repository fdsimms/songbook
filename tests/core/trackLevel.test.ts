import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { CLIP_GLIDE, LEVEL_GLIDE, MOST_GAIN, panShares, TrackLevel } from '../../src/core/trackLevel';

const RATE = 48000;
const read = (path: string) => readFileSync(join(__dirname, '../../modules/song-audio', path), 'utf8');

/** What a level of `left` and `right` comes out as at `pan`. */
function heard(left: number, right: number, pan: number): [number, number] {
  const s = panShares(pan);
  return [left * s.leftToLeft + right * s.rightToLeft, left * s.leftToRight + right * s.rightToRight];
}

describe('a pan', () => {
  it('moves a recording from one microphone as it always has: one side fades away, the other stays as loud', () => {
    for (let p = -1; p <= 1; p += 0.125) {
      const [l, r] = heard(1, 1, p);
      expect(l).toBeCloseTo(Math.min(1, 1 - p), 10);
      expect(r).toBeCloseTo(Math.min(1, 1 + p), 10);
    }
  });

  it('loses nothing of a stereo recording: what is only on the left is heard on the right by the end', () => {
    expect(heard(1, 0, 1)).toEqual([0, 0.5]);
    expect(heard(0, 1, 1)).toEqual([0, 0.5]);
    expect(heard(1, 0, -1)).toEqual([0.5, 0]);
    expect(heard(0, 1, -1)).toEqual([0.5, 0]);
    for (let p = -1; p <= 1; p += 0.125) for (const [l, r] of [[1, 0], [0, 1]]) {
      const [a, b] = heard(l, r, p);
      expect(a + b).toBeGreaterThanOrEqual(0.5);
    }
  });

  it('leaves the middle alone, is the same both ways round, and never makes a sound louder', () => {
    expect(heard(0.6, 0.2, 0)).toEqual([0.6, 0.2]);
    for (let p = 0; p <= 1; p += 0.125) {
      expect(heard(0.6, -0.2, p)).toEqual([...heard(-0.2, 0.6, -p)].reverse());
      for (const [l, r] of [[1, 1], [1, -1], [1, 0]]) expect(Math.max(...heard(l, r, p).map(Math.abs))).toBeLessThanOrEqual(1);
    }
  });
});

describe('a volume or pan that changes while it plays', () => {
  const play = (level: TrackLevel, frames: number, value = 0.5) => {
    const out = [new Float32Array(frames).fill(value), new Float32Array(frames).fill(value)];
    level.process(out);
    return out;
  };
  const largest = (x: Float32Array) => x.reduce((most, v, i) => (i ? Math.max(most, Math.abs(v - x[i - 1])) : 0), 0);

  it('starts where it was set, with no glide', () => {
    const level = new TrackLevel(RATE);
    level.set(0.25, 0.5);
    const [l, r] = play(level, 10);
    expect(l[0]).toBeCloseTo(0.0625, 6);
    expect(r[0]).toBeCloseTo(0.125, 6);
  });

  it('gets to a new volume in a hundredth of a second, evenly, and stays exactly there', () => {
    const level = new TrackLevel(RATE);
    play(level, 100);
    level.set(2, 0);
    const [l] = play(level, 1000);
    expect(largest(l)).toBeLessThan((0.5 / (LEVEL_GLIDE * RATE)) * 1.01);
    expect(l[LEVEL_GLIDE * RATE - 2]).toBeLessThan(1);
    expect(l[LEVEL_GLIDE * RATE - 1]).toBe(1);
    expect(l[999]).toBe(1);
  });

  it('follows a volume line that crosses 0 dB with no step larger than the line itself makes', () => {
    const level = new TrackLevel(RATE);
    const gainAt = (t: number) => 10 ** ((-6 + 12 * t) / 20);
    level.set(gainAt(0), 0);
    const all: number[] = [];
    for (let k = 0; k < 100; k++) {
      level.set(gainAt(k * 0.01), 0);
      all.push(...play(level, 480)[0]);
    }
    const steepest = 0.5 * (gainAt(1) - gainAt(1 - 1 / RATE));
    expect(largest(Float32Array.from(all))).toBeLessThan(steepest * 1.1);
  });

  it('goes quiet when muted, and is as it was when it is not', () => {
    const level = new TrackLevel(RATE);
    play(level, 10);
    level.set(0, 0);
    expect(play(level, 1000)[0][999]).toBe(0);
    level.set(1, 0);
    expect(play(level, 1000)[0][999]).toBe(0.5);
  });

  it('gives one channel its volume and leaves the pan', () => {
    const level = new TrackLevel(RATE);
    level.set(0.5, 1);
    const one = [Float32Array.of(0.5, 0.5)];
    level.process(one);
    expect([...one[0]]).toEqual([0.25, 0.25]);
  });
});

describe('TrackLevel.swift', () => {
  it('has the same times and most', () => {
    const swift = read('ios/TrackLevel.swift');
    expect(swift).toContain(`static let glide = ${LEVEL_GLIDE}`);
    expect(swift).toContain(`static let clipGlide = ${CLIP_GLIDE}`);
    expect(swift).toContain('static let mostGain = pow(10, 24.0 / 20)');
    expect(MOST_GAIN).toBeCloseTo(10 ** (24 / 20), 12);
  });

  it("matches the table the engine's check holds the unit to", () => {
    const table = /let panTable[^\n]*\n([\s\S]*?)\n\]/.exec(read('check/main.swift'))![1];
    const rows = [...table.matchAll(/\(([^)]*)\)/g)].map((m) => m[1].split(',').map(Number));
    expect(rows.length).toBeGreaterThan(5);
    for (const [pan, left, right, outLeft, outRight] of rows) {
      const [l, r] = heard(left, right, pan);
      expect(l).toBeCloseTo(outLeft, 6);
      expect(r).toBeCloseTo(outRight, 6);
    }
  });
});
