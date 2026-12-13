import { describe, expect, it } from 'vitest';
import { DEFAULT_EQ } from '../../src/core/eq';
import {
  FFT_SIZE,
  SPECTRUM_FREQS,
  addToSpectrum,
  alreadyCut,
  blendSpectra,
  blockSpectrum,
  cutFor,
  emptySpectrumSum,
  fadedSpectrum,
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
  const spectrumOf = (samples: Float32Array) => spectrumDb(addToSpectrum(emptySpectrumSum(RATE), samples))!;

  it('finds a pitch that rings out above the rest', () => {
    const n = noise(0.1, 4);
    const tone = sine(420, 0.02, 4);
    const ring = ringingPitch(spectrumOf(n.map((v, i) => v + tone[i])))!;
    expect(Math.abs(Math.log2(ring.at / 420))).toBeLessThan(1 / 12);
    expect(ring.by).toBeGreaterThanOrEqual(6);
  });

  it('finds nothing in an even spectrum', () => {
    expect(ringingPitch(spectrumOf(noise(0.1, 4)))).toBeNull();
  });

  it('offers a narrow cut by what it stands out, within 3 to 9 dB', () => {
    expect(cutFor({ at: 423, by: 7.4 })).toEqual({ kind: 'bell', at: 420, db: -7, width: 0.25 });
    expect(cutFor({ at: 3162, by: 20 })).toEqual({ kind: 'bell', at: 3160, db: -9, width: 0.25 });
    expect(cutFor({ at: 200, by: 1 }).db).toBe(-3);
  });

  it('knows when the EQ already cuts there', () => {
    const ring = { at: 420, by: 8 };
    const cut = { ...DEFAULT_EQ, on: true, bands: [...DEFAULT_EQ.bands, { kind: 'bell' as const, at: 430, db: -5, width: 0.25 }] };
    expect(alreadyCut(cut, ring)).toBe(true);
    expect(alreadyCut({ ...cut, on: false }, ring)).toBe(false);
    expect(alreadyCut({ ...DEFAULT_EQ, on: true }, ring)).toBe(false);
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
