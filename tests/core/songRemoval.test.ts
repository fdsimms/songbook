import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { LISTEN_STEP, playedAlong } from '../../src/core/listening';
import * as removal from '../../src/core/songRemoval';
import { removeSong } from '../../src/core/songRemoval';

const RATE = 22050;
const FRAMES = RATE * 8;

/** The same numbers every run, -1 to 1. */
function noise(seed: number): () => number {
  let s = seed;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) | 0;
    return s / 2 ** 31;
  };
}

/** A chord that changes every second, with a noisy hit each half second, louder on one side. */
function song(): { left: Float32Array; right: Float32Array } {
  const left = new Float32Array(FRAMES);
  const right = new Float32Array(FRAMES);
  const hiss = noise(7);
  const roots = [220, 174.6, 261.6, 196];
  for (let n = 0; n < FRAMES; n++) {
    const t = n / RATE;
    const root = roots[Math.floor(t) % 4];
    const chord = [1, 1.26, 1.5, 2, 3, 4].reduce((sum, step, i) => sum + Math.sin(2 * Math.PI * root * step * t) / (i + 2), 0);
    const hit = Math.exp(-((t * 2) % 1) * 12) * hiss() * 0.4;
    left[n] = chord * 0.12 + hit;
    right[n] = chord * 0.2 + hit * 0.6;
  }
  return { left, right };
}

/** What the microphone hears of it: late, bent by the speaker, and echoing in the room. */
function inTheRoom({ left, right }: { left: Float32Array; right: Float32Array }): Float32Array {
  const out = new Float32Array(FRAMES);
  const hiss = noise(11);
  for (let i = 0; i < 40; i++) {
    const at = 1100 + 2 * i * i + 7 * i;
    const by = (i === 0 ? 0.8 : 0.25 * hiss()) * Math.exp(-i / 10);
    for (let n = at; n < FRAMES; n++) {
      const x = left[n - at] + 0.7 * right[n - at];
      out[n] += by * (x - 0.05 * x * x * x);
    }
  }
  return out;
}

/** A sliding note, sung for two seconds out of three. */
function voice(): Float32Array {
  const out = new Float32Array(FRAMES);
  let phase = 0;
  for (let n = 0; n < FRAMES; n++) {
    const t = n / RATE;
    phase += (2 * Math.PI * (300 + 40 * Math.sin(t * 1.3))) / RATE;
    if (t % 3 < 2) out[n] = (Math.sin(phase) + 0.5 * Math.sin(2 * phase) + 0.3 * Math.sin(5 * phase)) * 0.15;
  }
  return out;
}

const db = (x: ArrayLike<number>) => 10 * Math.log10(Array.prototype.reduce.call(x, (sum: any, v: any) => sum + v * v, 0) as number / x.length + 1e-20);

const played = song();
const sung = voice();
const late = (x: Float32Array, by: number) => {
  const out = new Float32Array(x.length + by);
  out.set(x, by);
  return out;
};
/** What was played, from 1,000 samples before the recording starts. */
const take = (heard: Float32Array) => removeSong({ channels: [heard], left: late(played.left, 1000), right: late(played.right, 1000), from: 1000, rate: RATE });

describe('removeSong', () => {
  it('takes the song out and leaves the voice', () => {
    const bleed = inTheRoom(played);
    const made = take(bleed.map((x, n) => x + sung[n]));
    expect(made.found).toBe(true);
    if (!made.found) return;
    expect(made.channels[0].length).toBe(FRAMES);
    expect(db(bleed) - db(made.channels[0].map((x, n) => x - sung[n]))).toBeGreaterThan(12);
  });

  it("finds no song in a recording that hasn't got it", () => {
    expect(take(sung).found).toBe(false);
  });
});

describe('telling whether anyone played along over the speaker', () => {
  const steps = (x: Float32Array) => {
    const size = Math.round(RATE * LISTEN_STEP);
    return Array.from({ length: Math.floor(x.length / size) }, (_, i) => x.subarray(i * size, (i + 1) * size).reduce((most, v) => Math.max(most, Math.abs(v)), 0));
  };
  const along = (heard: Float32Array) => {
    const made = take(heard);
    return made.found ? playedAlong(steps(made.channels[0]), steps(heard)) : null;
  };
  it('is what is left without the song', () => {
    const bleed = inTheRoom(played);
    expect(along(bleed)).toBe(false);
    expect(along(bleed.map((x, n) => x + sung[n]))).toBe(true);
  });
});

describe('the engine', () => {
  // SongRemoval.swift does this on the phone: numbers that differ would leave more of the song, with no error.
  it('works to the same numbers', () => {
    const swift = readFileSync('modules/song-audio/ios/SongRemoval.swift', 'utf8');
    const numbers = Object.entries(removal).filter((e): e is [string, number] => typeof e[1] === 'number');
    expect(numbers.length).toBeGreaterThan(10);
    for (const [name, value] of numbers) {
      const own = name.toLowerCase().replace(/_(\w)/g, (_, c: string) => c.toUpperCase());
      const said = new RegExp(`static let ${own}(?:: \\w+)? = ([-\\d._]+)(?: << (\\d+))?`).exec(swift);
      expect(said, own).not.toBeNull();
      expect(Number(said![1].replace(/_/g, '')) * 2 ** Number(said![2] ?? 0), own).toBe(value);
    }
  });
});
