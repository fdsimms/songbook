import { describe, expect, it } from 'vitest';
import {
  bandQ,
  widthReadout,
  DEFAULT_EQ,
  EQ_MOST_BANDS,
  STARTING_BANDS,
  bandName,
  boostLabel,
  eqResponse,
  heardBands,
  nativeEq,
  parseEq,
  pitchLabel,
  pitchToSlider,
  sliderToPitch,
  widthLabel,
  withBandAdded,
  withBandChanged,
  withBandRemoved,
  markEqs,
} from '../../src/core/eq';
import type { Eq } from '../../src/core/types';

const on = (bands: Eq['bands'], lowCut = false): Eq => ({ on: true, lowCut, bands });

describe('parseEq', () => {
  it('reads an EQ from before bands as the three it had, set the same way', () => {
    expect(parseEq({ on: true, bass: -3, middle: 5, middleAt: 3000, treble: 4, lowCut: false })).toEqual({
      on: true,
      lowCut: false,
      bands: [
        { kind: 'low', on: true, at: 200, db: -3, width: 1 },
        { kind: 'bell', on: true, at: 3000, db: 5, width: 1 },
        { kind: 'high', on: true, at: 5000, db: 4, width: 1 },
      ],
    });
  });

  it('starts as the three flat bands with the low cut off', () => {
    expect(parseEq(undefined)).toEqual(DEFAULT_EQ);
    expect(DEFAULT_EQ.lowCut).toBe(false);
    expect(DEFAULT_EQ.bands).toEqual(STARTING_BANDS);
    expect(DEFAULT_EQ.bands.every((b) => b.db === 0)).toBe(true);
  });

  it('reads an untouched EQ saved when the low cut started on as a new one, so turning it on adds no cut', () => {
    const untouched = JSON.parse(JSON.stringify({ on: false, lowCut: true, bands: STARTING_BANDS }));
    expect(parseEq(untouched)).toEqual(DEFAULT_EQ);
    expect(eqResponse({ ...parseEq(untouched), on: true }, 40)).toBe(0);
    expect(parseEq({ on: false, lowCut: true, bass: 0 }).lowCut).toBe(false);
  });

  it('keeps a low cut that was saved on an EQ that is on, or one whose bands were moved', () => {
    expect(parseEq({ on: true, lowCut: true, bands: STARTING_BANDS }).lowCut).toBe(true);
    expect(parseEq({ on: false, lowCut: true, bands: [{ kind: 'bell', at: 420, db: -6, width: 0.25 }] }).lowCut).toBe(true);
    expect(parseEq({ on: true, lowCut: false, bands: STARTING_BANDS }).lowCut).toBe(false);
  });

  it('keeps a low cut turned on by hand with the EQ off, through any number of saves (markEqs)', () => {
    const write = (eq: Eq) => JSON.parse(JSON.stringify({ eq }, markEqs)).eq;
    const once = parseEq(write({ ...DEFAULT_EQ, lowCut: true }));
    expect(once).toEqual({ ...DEFAULT_EQ, lowCut: true });
    expect(parseEq(write(once)).lowCut).toBe(true);
  });

  it('brings bands into range, drops what is not a band, and keeps at most six', () => {
    const many = Array.from({ length: 9 }, () => ({ kind: 'bell', at: 500, db: 1, width: 1 }));
    expect(parseEq({ bands: many }).bands).toHaveLength(EQ_MOST_BANDS);
    expect(parseEq({ bands: [{ kind: 'notch', at: 500 }, 'loud', { kind: 'high', at: 90000, db: 30, width: 0 }] }).bands).toEqual([{ kind: 'high', on: true, at: 20000, db: 18, width: 0.1 }]);
    expect(parseEq({ bands: [] }).bands).toEqual([]);
  });
});

describe('a band that is switched off', () => {
  const cut = { kind: 'bell' as const, on: true, at: 1000, db: -9, width: 0.25 };
  it('is read as on when a song saved before the field has none', () => {
    const saved = JSON.parse('{"on":true,"lowCut":true,"bands":[{"kind":"bell","at":420,"db":-6,"width":0.25}]}');
    expect(parseEq(saved).bands).toEqual([{ kind: 'bell', on: true, at: 420, db: -6, width: 0.25 }]);
    // An EQ from before bands too: the three it had are on.
    expect(parseEq({ on: true, bass: 2 }).bands.every((b) => b.on)).toBe(true);
  });
  it('keeps being off, with its settings, through parse and a save', () => {
    const off = { ...cut, on: false };
    expect(parseEq(JSON.parse(JSON.stringify(on([off])))).bands).toEqual([off]);
    expect(parseEq({ bands: [{ ...off, on: 'no' }] }).bands[0].on).toBe(true);
  });
  it('leaves the curve and the engine alone, as if it were not there', () => {
    const with_ = on([cut, { ...cut, on: false, at: 3000 }]);
    const without = on([cut]);
    for (const hz of [200, 1000, 3000, 9000]) expect(eqResponse(with_, hz)).toBe(eqResponse(without, hz));
    expect(eqResponse(with_, 3000)).toBeCloseTo(eqResponse(without, 3000), 9);
    expect(nativeEq(with_)).toEqual(nativeEq(without));
    expect(heardBands(with_)).toEqual([cut]);
  });
  it('is back in the curve and the engine when turned on again', () => {
    const eq = withBandChanged(on([{ ...cut, on: false }]), 0, { on: true });
    expect(eqResponse(eq, 1000)).toBeCloseTo(-9, 1);
    expect(nativeEq(eq).eqBands).toHaveLength(1);
  });
  it('does not use up a slot in what the engine is given', () => {
    const many = Array.from({ length: EQ_MOST_BANDS }, (_, i) => ({ ...cut, at: 100 * (i + 1), on: i % 2 === 0 }));
    expect(nativeEq(on(many)).eqBands).toHaveLength(EQ_MOST_BANDS / 2);
  });
});

describe('eqResponse', () => {
  it('is flat while off or with every band flat', () => {
    expect(eqResponse({ ...on([{ kind: 'bell', on: true, at: 1000, db: 6, width: 1 }]), on: false }, 1000)).toBe(0);
    for (const hz of [30, 300, 3000, 15000]) expect(eqResponse(on([...STARTING_BANDS]), hz)).toBeCloseTo(0, 6);
  });

  it('turns a bell up at its pitch and leaves pitches far from it alone', () => {
    const eq = on([{ kind: 'bell', on: true, at: 1000, db: 6, width: 1 }]);
    expect(eqResponse(eq, 1000)).toBeCloseTo(6, 1);
    expect(Math.abs(eqResponse(eq, 100))).toBeLessThan(0.3);
    expect(Math.abs(eqResponse(eq, 10000))).toBeLessThan(0.3);
  });

  it('reaches less far from a narrow bell than a wide one', () => {
    const narrow = on([{ kind: 'bell', on: true, at: 1000, db: -9, width: 0.25 }]);
    const wide = on([{ kind: 'bell', on: true, at: 1000, db: -9, width: 2 }]);
    expect(eqResponse(narrow, 1000)).toBeCloseTo(-9, 1);
    expect(eqResponse(narrow, 1500)).toBeGreaterThan(eqResponse(wide, 1500) + 3);
  });

  it('lifts everything below a low shelf and everything above a high shelf', () => {
    const low = on([{ kind: 'low', on: true, at: 200, db: 6, width: 1 }]);
    expect(eqResponse(low, 30)).toBeCloseTo(6, 0);
    expect(eqResponse(low, 200)).toBeCloseTo(3, 0);
    expect(Math.abs(eqResponse(low, 5000))).toBeLessThan(0.2);
    const high = on([{ kind: 'high', on: true, at: 5000, db: -6, width: 1 }]);
    expect(eqResponse(high, 18000)).toBeCloseTo(-6, 0);
    expect(Math.abs(eqResponse(high, 200))).toBeLessThan(0.2);
  });

  it('cuts below 80 Hz with the low cut', () => {
    const eq = on([], true);
    expect(eqResponse(eq, 80)).toBeCloseTo(-3, 0);
    expect(eqResponse(eq, 20)).toBeLessThan(-20);
    expect(Math.abs(eqResponse(eq, 1000))).toBeLessThan(0.1);
  });
});

describe('editing bands', () => {
  it('adds a flat bell, up to the most', () => {
    const added = withBandAdded(DEFAULT_EQ);
    expect(added.bands).toHaveLength(4);
    expect(added.bands[3]).toEqual({ kind: 'bell', on: true, at: 1000, db: 0, width: 1 });
    let full = DEFAULT_EQ;
    for (let i = 0; i < 10; i++) full = withBandAdded(full);
    expect(full.bands).toHaveLength(EQ_MOST_BANDS);
  });

  it('changes and removes one band', () => {
    const changed = withBandChanged(DEFAULT_EQ, 1, { at: 420, db: -6 });
    expect(changed.bands[1]).toEqual({ kind: 'bell', on: true, at: 420, db: -6, width: 1 });
    expect(changed.bands[0]).toBe(DEFAULT_EQ.bands[0]);
    expect(withBandRemoved(changed, 1).bands.map((b) => b.kind)).toEqual(['low', 'high']);
  });

  it('moves pitch on a log slider and saves it as shown', () => {
    expect(pitchToSlider(20)).toBe(0);
    expect(pitchToSlider(20000)).toBeCloseTo(1);
    expect(sliderToPitch(pitchToSlider(420))).toBe(420);
    expect(sliderToPitch(pitchToSlider(3150))).toBe(3150);
    expect(sliderToPitch(5)).toBe(20000);
  });
});

describe('labels', () => {
  it('names bands, pitches, boosts and widths', () => {
    expect(STARTING_BANDS.map(bandName)).toEqual(['Bass', '1 kHz', 'Treble']);
    expect(pitchLabel(420)).toBe('420 Hz');
    expect(pitchLabel(3150)).toBe('3.15 kHz');
    expect(pitchLabel(1000)).toBe('1 kHz');
    expect(pitchLabel(12345)).toBe('12.3 kHz');
    expect(pitchLabel(44.6)).toBe('45 Hz');
    expect(boostLabel(0.3)).toBe('Flat');
    expect(boostLabel(3)).toBe('+3 dB');
    expect(boostLabel(-6)).toBe('−6 dB');
    expect([0.25, 1, 2].map(widthLabel)).toEqual(['Narrow', 'Medium', 'Wide']);
  });

  it("gives a bell's width as the Q other EQs use, narrower being higher", () => {
    expect(bandQ(1)).toBeCloseTo(1.414, 3);
    expect(bandQ(2)).toBeCloseTo(0.667, 3);
    expect(bandQ(0.25)).toBeGreaterThan(5);
    expect(widthReadout(1)).toBe('Medium, Q 1.4');
  });
});

describe('nativeEq', () => {
  it('gives the engine each band in Hz, dB and octaves', () => {
    expect(nativeEq(on([{ kind: 'bell', on: true, at: 420, db: -6, width: 0.25 }], true))).toEqual({
      eqOn: true,
      eqLowCut: true,
      eqBands: [{ kind: 'bell', frequency: 420, gain: -6, bandwidth: 0.25 }],
    });
    expect(nativeEq(on([]), false).eqOn).toBe(false);
  });
});
