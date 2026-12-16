import { describe, expect, it } from 'vitest';
import { DEFAULT_EQ } from '../../src/core/eq';
import {
  FFT_SIZE,
  SPECTRUM_FREQS,
  addToSpectrum,
  alreadyCut,
  blendSpectra,
  blockSpectrum,
  cutFallsShort,
  cutFor,
  cutOffered,
  emptySpectrumSum,
  fadedSpectrum,
  narrowCuts,
  ringingPitch,
  spectrumDb,
  spectrumReads,
  type Spectrum,
} from '../../src/core/spectrum';

const RATE = 48000;

function sine(hz: number, amplitude: number, seconds: number, rate = RATE): Float32Array {
  const out = new Float32Array(Math.round(seconds * rate));
  for (let i = 0; i < out.length; i++) out[i] = amplitude * Math.sin((2 * Math.PI * hz * i) / rate);
  return out;
}

/** The same noise every run. */
function noise(amplitude: number, seconds: number, seed = 1): Float32Array {
  const out = new Float32Array(Math.round(seconds * RATE));
  let x = seed;
  for (let i = 0; i < out.length; i++) {
    x = (x * 1103515245 + 12345) % 2147483648;
    out[i] = amplitude * ((x / 2147483648) * 2 - 1);
  }
  return out;
}

function loudest(s: Spectrum): number {
  let best = 0;
  s.forEach((v, i) => {
    if (v !== null && v > (s[best] ?? -Infinity)) best = i;
  });
  return SPECTRUM_FREQS[best];
}

describe('blockSpectrum', () => {
  it('puts a tone at its pitch, far above the rest', () => {
    const s = blockSpectrum(sine(1000, 0.5, 0.2), RATE)!;
    expect(Math.abs(Math.log2(loudest(s) / 1000))).toBeLessThan(1 / 12);
    const at = SPECTRUM_FREQS.findIndex((f) => f >= 1000);
    const far = SPECTRUM_FREQS.findIndex((f) => f >= 100);
    expect(s[at]! - s[far]!).toBeGreaterThan(40);
  });

  it('leaves out what the rate can’t hold, and needs a whole loud block', () => {
    const s = blockSpectrum(sine(1000, 0.5, 0.5, 16000), 16000)!;
    expect(s[SPECTRUM_FREQS.findIndex((f) => f > 8000)]).toBeNull();
    expect(blockSpectrum(new Float32Array(FFT_SIZE - 1), RATE)).toBeNull();
    expect(blockSpectrum(new Float32Array(FFT_SIZE), RATE)).toBeNull();
  });
});

describe('averaging', () => {
  it('skips quiet blocks and is null with nothing loud', () => {
    expect(spectrumDb(addToSpectrum(emptySpectrumSum(RATE), new Float32Array(RATE)))).toBeNull();
    const sum = addToSpectrum(addToSpectrum(emptySpectrumSum(RATE), new Float32Array(RATE)), sine(500, 0.3, 1));
    expect(sum.blocks).toBeGreaterThan(10);
    expect(Math.abs(Math.log2(loudest(spectrumDb(sum)!) / 500))).toBeLessThan(1 / 12);
  });

  it('blends most of the last picture with some of the new', () => {
    expect(blendSpectra(null, [1, 2])).toEqual([1, 2]);
    expect(blendSpectra([0, null], [10, 5])).toEqual([4, 5]);
  });
});

describe('spectrumReads', () => {
  it('spreads pieces evenly through the clips, from where each clip starts in its take', () => {
    const reads = spectrumReads([{ takeId: 'a', offset: 2, length: 10 }, { takeId: 'b', offset: 0, length: 30 }], 4, 0.5);
    expect(reads).toEqual([
      { takeId: 'a', from: 6.75, length: 0.5 },
      { takeId: 'b', from: 4.75, length: 0.5 },
      { takeId: 'b', from: 14.75, length: 0.5 },
      { takeId: 'b', from: 24.75, length: 0.5 },
    ]);
  });

  it('reads fewer pieces from a short track, and nothing from none', () => {
    expect(spectrumReads([{ takeId: 'a', offset: 0, length: 1 }], 40, 0.5)).toHaveLength(2);
    expect(spectrumReads([])).toEqual([]);
  });
});

describe('ringingPitch', () => {
  const heard = (samples: Float32Array) => addToSpectrum(emptySpectrumSum(RATE), samples);
  const mixed = (a: Float32Array, b: Float32Array) => a.map((v, i) => v + b[i]);

  it('finds a pitch that rings out above the rest', () => {
    const ring = ringingPitch(heard(mixed(noise(0.1, 4), sine(420, 0.02, 4))))!;
    expect(Math.abs(Math.log2(ring.at / 420))).toBeLessThan(1 / 12);
    expect(ring.by).toBeGreaterThanOrEqual(6);
  });

  it('finds nothing in an even spectrum', () => {
    expect(ringingPitch(heard(noise(0.1, 4)))).toBeNull();
  });

  it("doesn't take the note a part keeps coming back to for a ringing one", () => {
    // A melody of half-second notes over a little room noise: one in three is the same A, loud
    // enough to stand well above the rest over the whole song, but only while it's sung.
    const notes = [440, 523, 587, 440, 659, 494, 440, 784, 392, 440, 349, 698];
    let sum = emptySpectrumSum(RATE);
    for (const hz of notes) sum = addToSpectrum(sum, mixed(noise(0.01, 0.5, hz), sine(hz, hz === 440 ? 0.4 : 0.1, 0.5)));
    expect(Math.abs(Math.log2(loudest(spectrumDb(sum)!) / 440))).toBeLessThan(1 / 12);
    expect(ringingPitch(sum)).toBeNull();
  });

  it('still finds a pitch that rings under every note of a part', () => {
    const notes = [262, 330, 392, 523, 294, 349, 262, 330];
    let sum = emptySpectrumSum(RATE);
    for (const hz of notes) sum = addToSpectrum(sum, mixed(mixed(noise(0.05, 0.5, hz), sine(hz, 0.05, 0.5)), sine(1800, 0.1, 0.5)));
    expect(Math.abs(Math.log2(ringingPitch(sum)!.at / 1800))).toBeLessThan(1 / 12);
  });

  /** Notes as a voice sings them, with their overtones, over a little room noise. */
  const sung = (notes: [hz: number, seconds: number][]) => {
    let sum = emptySpectrumSum(RATE);
    for (const [hz, seconds] of notes) {
      let x = noise(0.005, seconds, hz);
      for (let h = 1; h <= 12; h++) x = mixed(x, sine(hz * h, 0.1 / h, seconds));
      sum = addToSpectrum(sum, x);
    }
    return sum;
  };

  it("doesn't take a note that's held most of the time for a ringing one", () => {
    expect(ringingPitch(sung([[196, 3], [220, 1], [247, 1]]))).toBeNull();
    expect(ringingPitch(sung([[293.7, 2.75], [330, 1.25], [262, 1]]))).toBeNull();
  });

  it("doesn't take a part that only sings one note for a ringing one", () => {
    expect(ringingPitch(sung([[196, 4]]))).toBeNull();
  });

  it('keeps counting through a faded sum', () => {
    const sum = fadedSpectrum(heard(mixed(noise(0.1, 4), sine(420, 0.02, 4))), 0.5);
    expect(ringingPitch(sum)).not.toBeNull();
  });

  it('offers a narrow cut by what it stands out, within 3 to 9 dB', () => {
    expect(cutFor({ at: 423, by: 7.4 })).toEqual({ kind: 'bell', on: true, at: 420, db: -7, width: 0.25 });
    expect(cutFor({ at: 3162, by: 20 })).toEqual({ kind: 'bell', on: true, at: 3160, db: -9, width: 0.25 });
    expect(cutFor({ at: 200, by: 1 }).db).toBe(-3);
  });

  it('knows when the EQ already cuts there', () => {
    const ring = { at: 420, by: 8 };
    const cut = { ...DEFAULT_EQ, on: true, bands: [...DEFAULT_EQ.bands, { kind: 'bell' as const, on: true, at: 430, db: -5, width: 0.25 }] };
    expect(alreadyCut(cut, ring)).toBe(true);
    expect(alreadyCut({ ...cut, on: false }, ring)).toBe(false);
    expect(alreadyCut({ ...DEFAULT_EQ, on: true }, ring)).toBe(false);
  });
});

describe('cutFallsShort', () => {
  it('is true only when the pitch stands out by more than the deepest cut', () => {
    expect(cutFallsShort({ at: 3162, by: 20 })).toBe(true);
    expect(cutFallsShort({ at: 3162, by: 9.4 })).toBe(false);
    expect(cutFallsShort({ at: 3162, by: 7 })).toBe(false);
  });
});

describe('cutOffered', () => {
  const narrow = (at: number) => ({ kind: 'bell' as const, on: true, at, db: -9, width: 0.25 });
  const eqWith = (...bands: ReturnType<typeof narrow>[]) => ({ ...DEFAULT_EQ, on: true, bands: [...DEFAULT_EQ.bands, ...bands] });
  const ring = { at: 1500, by: 12 };
  it('counts only narrow cuts, and only while the EQ is on', () => {
    const wide = { kind: 'bell' as const, on: true, at: 900, db: -3, width: 1 };
    const boost = { kind: 'bell' as const, on: true, at: 2000, db: 4, width: 0.25 };
    expect(narrowCuts(eqWith(narrow(240), narrow(600), wide, boost))).toBe(2);
    expect(narrowCuts({ ...eqWith(narrow(240)), on: false })).toBe(0);
  });
  it('stops offering once the EQ holds three narrow cuts', () => {
    expect(cutOffered(eqWith(narrow(240), narrow(600)), ring)).toBe(true);
    expect(cutOffered(eqWith(narrow(240), narrow(600), narrow(4000)), ring)).toBe(false);
  });
  it('ignores a cut that is switched off', () => {
    const off = { ...narrow(1500), on: false };
    expect(narrowCuts(eqWith(narrow(240), narrow(600), off))).toBe(2);
    expect(cutOffered(eqWith(off), ring)).toBe(true);
  });
  it('still refuses a pitch the EQ already cuts', () => {
    expect(cutOffered(eqWith(narrow(1500)), ring)).toBe(false);
  });
});

describe('fadedSpectrum', () => {
  it('lets the latest sound outweigh what came before', () => {
    let sum = addToSpectrum(emptySpectrumSum(RATE), sine(200, 0.5, 2));
    for (let i = 0; i < 40; i++) sum = addToSpectrum(fadedSpectrum(sum, 0.5), sine(2000, 0.5, FFT_SIZE / RATE));
    const db = spectrumDb(sum)!;
    const at = (hz: number) => db[SPECTRUM_FREQS.findIndex((f) => f >= hz)]!;
    expect(at(2000)).toBeGreaterThan(at(200) + 20);
  });
});
