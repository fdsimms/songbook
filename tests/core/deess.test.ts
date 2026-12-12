import { describe, expect, it } from 'vitest';
import { deEss, deEssSettings, highPass } from '../../src/core/deess';

const RATE = 48000;

function sine(hz: number, seconds: number, level: number): Float32Array {
  const out = new Float32Array(Math.round(seconds * RATE));
  for (let i = 0; i < out.length; i++) out[i] = level * Math.sin((2 * Math.PI * hz * i) / RATE);
  return out;
}

/** A hiss of the highs: noise above about 5 kHz (white noise less its lows), seeded so it's the same each run. */
function hiss(seconds: number, level: number): Float32Array {
  const out = new Float32Array(Math.round(seconds * RATE));
  let seed = 7;
  let last = 0;
  for (let i = 0; i < out.length; i++) {
    seed = (seed * 1103515245 + 12345) % 2147483648;
    const white = (seed / 2147483648) * 2 - 1;
    out[i] = level * (white - last) * 0.5;
    last = white;
  }
  return out;
}

function join(...parts: Float32Array[]): Float32Array {
  const out = new Float32Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of parts) {
    out.set(p, at);
    at += p.length;
  }
  return out;
}

function rms(x: Float32Array, from: number, to: number): number {
  let sum = 0;
  for (let i = Math.round(from * RATE); i < Math.round(to * RATE); i++) sum += x[i] * x[i];
  return Math.sqrt(sum / (Math.round(to * RATE) - Math.round(from * RATE)));
}

const db = (ratio: number) => 20 * Math.log10(ratio);

describe('deEssSettings', () => {
  it('goes from a gentle few dB to a strong 10, listening closer as it gets stronger', () => {
    expect(deEssSettings(0, 6000)).toMatchObject({ frequency: 6000, threshold: -6, range: 3 });
    expect(deEssSettings(1, 8000)).toMatchObject({ frequency: 8000, threshold: -15, range: 10 });
    expect(deEssSettings(5, 4000)).toEqual(deEssSettings(1, 4000));
  });
});

describe('highPass', () => {
  it('passes the highs and stops the lows', () => {
    const c = highPass(6000, RATE);
    const run = (x: Float32Array) => {
      const y = new Float32Array(x.length);
      let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
      for (let i = 0; i < x.length; i++) {
        y[i] = c.b0 * x[i] + c.b1 * x1 + c.b2 * x2 - c.a1 * y1 - c.a2 * y2;
        x2 = x1; x1 = x[i]; y2 = y1; y1 = y[i];
      }
      return y;
    };
    expect(rms(run(sine(200, 0.5, 0.5)), 0.1, 0.5) / rms(sine(200, 0.5, 0.5), 0.1, 0.5)).toBeLessThan(0.01);
    expect(rms(run(sine(15000, 0.5, 0.5)), 0.1, 0.5) / rms(sine(15000, 0.5, 0.5), 0.1, 0.5)).toBeGreaterThan(0.9);
  });
});

describe('deEss', () => {
  // A sung vowel (with a little of its own highs), an s, then the vowel again.
  const vowel = () => {
    const v = sine(220, 0.4, 0.4);
    const air = sine(7000, 0.4, 0.01);
    return v.map((x, i) => x + air[i]);
  };
  const voice = join(vowel(), hiss(0.2, 0.5), vowel());

  it('turns down an s and leaves the vowels around it alone', () => {
    const [out] = deEss([voice], RATE, deEssSettings(0.5, 6000));
    const s = db(rms(out, 0.45, 0.6) / rms(voice, 0.45, 0.6));
    expect(s).toBeLessThan(-3);
    expect(s).toBeGreaterThan(-7);
    expect(Math.abs(db(rms(out, 0.1, 0.38) / rms(voice, 0.1, 0.38)))).toBeLessThan(0.1);
    // Once the s has passed and it's let go.
    expect(Math.abs(db(rms(out, 0.8, 1.0) / rms(voice, 0.8, 1.0)))).toBeLessThan(0.1);
  });

  it('turns an s down further the stronger it is, never past its range', () => {
    const level = (amount: number) => db(rms(deEss([voice], RATE, deEssSettings(amount, 6000))[0], 0.45, 0.6) / rms(voice, 0.45, 0.6));
    expect(level(0)).toBeGreaterThan(level(0.5));
    expect(level(0.5)).toBeGreaterThan(level(1));
    expect(level(1)).toBeGreaterThan(-10.5);
    expect(level(0)).toBeGreaterThan(-3.5);
  });

  it('gives back the track exactly when there is nothing to turn down', () => {
    const quiet = sine(220, 0.3, 0.5);
    const [out] = deEss([quiet], RATE, deEssSettings(1, 6000));
    let most = 0;
    // Once the high-pass has settled on the note's start and let go of the little it turned down there.
    for (let i = Math.round(0.15 * RATE); i < quiet.length; i++) most = Math.max(most, Math.abs(out[i] - quiet[i]));
    expect(most).toBeLessThan(1e-6);
  });

  it('leaves room hiss alone when nothing is playing', () => {
    const room = hiss(0.3, 0.0005);
    const [out] = deEss([room], RATE, deEssSettings(1, 6000));
    expect(Math.abs(db(rms(out, 0.05, 0.3) / rms(room, 0.05, 0.3)))).toBeLessThan(0.1);
  });

  it('turns both sides of a stereo track down together', () => {
    const left = voice;
    const right = voice.map((x) => x * 0.25);
    const [l, r] = deEss([left, right], RATE, deEssSettings(0.5, 6000));
    const dl = db(rms(l, 0.45, 0.6) / rms(left, 0.45, 0.6));
    const dr = db(rms(r, 0.45, 0.6) / rms(right, 0.45, 0.6));
    expect(Math.abs(dl - dr)).toBeLessThan(0.05);
  });
});
