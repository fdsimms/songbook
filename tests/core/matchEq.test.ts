import { describe, expect, it } from 'vitest';
import { DEFAULT_EQ, EQ_MOST_BANDS, STARTING_BANDS, eqResponse } from '../../src/core/eq';
import { MATCH_MOST_BANDS, MATCH_MOST_DB, matchBands, matchedLabel, withMatch } from '../../src/core/matchEq';
import { spectrumDifferences } from '../../src/core/reference';
import { SPECTRUM_FREQS, type Spectrum } from '../../src/core/spectrum';
import type { Eq, EqBand } from '../../src/core/types';

const of = (fn: (f: number) => number): Spectrum => SPECTRUM_FREQS.map(fn);
// A reference with a gentle slope, so the balance is something to match rather than a flat line.
const shape = (f: number) => -20 - 3 * Math.log2(f / 1000);
const ref = of(shape);
// The mix: louder around 300 Hz by 6 dB, and 10 dB quieter above 8 kHz.
const mix = of((f) => shape(f) + 5 + (f > 220 && f < 420 ? 6 : 0) - (f > 8000 ? 10 : 0));

describe('matchBands', () => {
  it('makes one band for each difference the panel lists, the other way round', () => {
    const differences = spectrumDifferences(mix, ref, MATCH_MOST_BANDS);
    const bands = matchBands(mix, ref, 'all');
    expect(bands).toHaveLength(differences.length);
    const bell = bands.find((b) => b.kind === 'bell')!;
    expect(bell.db).toBeLessThan(0);
    expect(bell.at).toBeGreaterThan(220);
    expect(bell.at).toBeLessThan(420);
    const high = bands.find((b) => b.kind === 'high')!;
    expect(high.db).toBeGreaterThan(0);
    expect(high.at).toBeGreaterThan(7000);
  });

  it('holds each band to the most a match turns anything, however far apart the two are', () => {
    const far = of((f) => shape(f) + (f > 8000 ? -30 : 0));
    for (const b of matchBands(far, ref, 'all')) expect(Math.abs(b.db)).toBeLessThanOrEqual(MATCH_MOST_DB);
  });

  it('goes less far for a little than all the way, in half dB steps', () => {
    const all = matchBands(mix, ref, 'all');
    const little = matchBands(mix, ref, 'little');
    expect(little.length).toBeGreaterThan(0);
    little.forEach((b, i) => {
      expect(Math.abs(b.db)).toBeLessThan(Math.abs(all[i].db));
      expect(b.db * 2).toBe(Math.round(b.db * 2));
    });
  });

  it('brings the mix closer to the reference where they differed', () => {
    const eq: Eq = { on: true, lowCut: false, bands: matchBands(mix, ref, 'all') };
    const after = mix.map((v, i) => (v === null ? null : v + eqResponse(eq, SPECTRUM_FREQS[i])));
    const at300 = SPECTRUM_FREQS.findIndex((f) => f >= 300);
    const median = 5;
    const before = Math.abs((mix[at300] as number) - median - (ref[at300] as number));
    const now = Math.abs((after[at300] as number) - median - (ref[at300] as number));
    expect(now).toBeLessThan(before);
  });

  it('is empty when the balance is already the same, or too little was heard', () => {
    expect(matchBands(of((f) => shape(f) + 8), ref, 'all')).toEqual([]);
    expect(matchBands(SPECTRUM_FREQS.map(() => null), ref, 'all')).toEqual([]);
  });

  it('never makes a bell narrower than half an octave', () => {
    for (const b of matchBands(mix, ref, 'all')) if (b.kind === 'bell') expect(b.width).toBeGreaterThanOrEqual(0.5);
  });
});

describe('withMatch', () => {
  const bands: EqBand[] = [
    { kind: 'bell', on: true, at: 300, db: -4, width: 1 },
    { kind: 'high', on: true, at: 8000, db: 3, width: 1 },
  ];

  it("replaces an EQ that was off, with its low cut off too, since neither was heard", () => {
    const result = withMatch({ ...DEFAULT_EQ, on: false }, bands);
    expect(result).toEqual({ ok: true, eq: { on: true, lowCut: false, bands }, added: 2 });
  });

  it('adds to an EQ that was on, after its own bands, letting its flat ones go', () => {
    const own: EqBand = { kind: 'bell', on: true, at: 1000, db: 2, width: 1 };
    const eq: Eq = { on: true, lowCut: true, bands: [STARTING_BANDS[0], own, STARTING_BANDS[2]] };
    const result = withMatch(eq, bands);
    expect(result).toEqual({ ok: true, eq: { on: true, lowCut: true, bands: [own, ...bands] }, added: 2 });
  });

  it('adds only as many as fit, biggest first, and refuses when none does', () => {
    const own = (at: number): EqBand => ({ kind: 'bell', on: true, at, db: 1, width: 1 });
    const almost: Eq = { on: true, lowCut: true, bands: Array.from({ length: EQ_MOST_BANDS - 1 }, (_, i) => own(100 * (i + 1))) };
    const one = withMatch(almost, bands);
    expect(one.ok && one.eq.bands.at(-1)).toEqual(bands[0]);
    expect(one.ok && one.added).toBe(1);
    const full: Eq = { ...almost, bands: [...almost.bands, own(5000)] };
    expect(withMatch(full, bands).ok).toBe(false);
  });

  it('refuses with nothing to match', () => {
    expect(withMatch(DEFAULT_EQ, [])).toEqual({ ok: false, reason: 'Your mix and the reference already have much the same balance.' });
  });
});

describe('matchedLabel', () => {
  it('says how many went on, and how many did not fit', () => {
    expect(matchedLabel(3, 3)).toBe("Added 3 bands to the whole mix's EQ. Play the song to hear it and compare again.");
    expect(matchedLabel(1, 3)).toBe("Added one band to the whole mix's EQ. 2 more didn't fit. Play the song to hear it and compare again.");
  });
});
