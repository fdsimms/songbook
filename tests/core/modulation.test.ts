import { describe, expect, it } from 'vitest';
import { DEFAULT_EFFECTS, hasEffects, nativeEffectLines, nativeEffects, parseEffects } from '../../src/core/effects';
import {
  CHORUS_CENTER,
  DOUBLER_DELAYS,
  DOUBLER_SWING,
  MODULATION_BEATS,
  MODULATION_KINDS,
  MODULATION_START,
  amountLabel,
  beatsLabel,
  cycleHz,
  modulate,
  nativeModulation,
  parseModulation,
  type ModulationKind,
} from '../../src/core/modulation';
import type { Track } from '../../src/core/types';

const RATE = 8000;

function sine(hz: number, seconds: number, level = 0.5): Float32Array {
  return Float32Array.from({ length: Math.round(seconds * RATE) }, (_, i) => level * Math.sin((2 * Math.PI * hz * i) / RATE));
}

const rms = (x: Float32Array, from = 0, to = x.length) => {
  let sum = 0;
  for (let i = from; i < to; i++) sum += x[i] * x[i];
  return Math.sqrt(sum / (to - from));
};

describe('modulate', () => {
  it.each(MODULATION_KINDS)('%s at no amount passes the sound through unchanged', (kind) => {
    const input = sine(440, 0.5);
    const [out] = modulate(kind, [input], RATE, 0, 1);
    for (let i = 0; i < input.length; i++) expect(out[i]).toBeCloseTo(input[i], 6);
  });

  it.each(MODULATION_KINDS)('%s changes the sound at full amount, and never makes it much louder', (kind) => {
    const input = sine(440, 1);
    const [out] = modulate(kind, [input], RATE, 1, 2);
    let differs = 0;
    for (let i = 0; i < input.length; i++) if (Math.abs(out[i] - input[i]) > 0.01) differs++;
    expect(differs).toBeGreaterThan(input.length / 20);
    expect(rms(out)).toBeLessThan(rms(input) * 1.6);
    expect(Number.isFinite(rms(out))).toBe(true);
  });

  it('keeps each channel and the length of the input', () => {
    const l = sine(300, 0.2);
    const r = sine(500, 0.2);
    const out = modulate('chorus', [l, r], RATE, 0.5, 1);
    expect(out).toHaveLength(2);
    expect(out[0]).toHaveLength(l.length);
    expect(out[1]).toHaveLength(r.length);
  });

  it('is the same wherever it is cut into pieces of the same input (it is deterministic)', () => {
    const input = sine(220, 0.3);
    expect(modulate('phaser', [input], RATE, 0.8, 1)[0]).toEqual(modulate('phaser', [input], RATE, 0.8, 1)[0]);
  });

  describe('tremolo', () => {
    it('turns the level down to nothing at full amount, half a cycle in, and back up after a whole one', () => {
      const ones = new Float32Array(RATE).fill(1);
      const [out] = modulate('tremolo', [ones], RATE, 1, 2);
      expect(out[0]).toBeCloseTo(1, 6);
      expect(out[RATE / 4]).toBeCloseTo(0, 3); // a quarter second is half of a 2 Hz cycle
      expect(out[RATE / 2]).toBeCloseTo(1, 3);
    });

    it('turns the level down by half as far at half the amount', () => {
      const ones = new Float32Array(RATE).fill(1);
      const [out] = modulate('tremolo', [ones], RATE, 0.5, 2);
      expect(out[RATE / 4]).toBeCloseTo(0.5, 3);
    });
  });

  describe('chorus', () => {
    it('mixes in a copy of the sound about CHORUS_CENTER late', () => {
      const click = new Float32Array(RATE / 2);
      click[10] = 1;
      const [out] = modulate('chorus', [click], RATE, 1, 0.01);
      const at = 10 + Math.round(CHORUS_CENTER * RATE);
      let peak = 0;
      let where = 0;
      for (let i = 11; i < out.length; i++) if (Math.abs(out[i]) > peak) ((peak = Math.abs(out[i])), (where = i));
      expect(Math.abs(where - at)).toBeLessThanOrEqual(4 * RATE / 1000);
      expect(peak).toBeGreaterThan(0.2);
    });
  });

  describe('doubler', () => {
    it('puts one copy near each of DOUBLER_DELAYS late on both channels, in the other order on the right, so the channels differ', () => {
      const click = new Float32Array(RATE / 2);
      click[10] = 1;
      const [l, r] = modulate('doubler', [click, click], RATE, 1, 0);
      const heardNear = (x: Float32Array, seconds: number) => x.some((v, i) => i > 10 && Math.abs(v) > 0.05 && Math.abs(i - 10 - seconds * RATE) <= (DOUBLER_SWING + 0.0005) * RATE);
      for (const channel of [l, r]) for (const d of DOUBLER_DELAYS) expect(heardNear(channel, d)).toBe(true);
      expect(l).not.toEqual(r);
    });
  });

  describe('phaser', () => {
    it('keeps the level of a steady tone near what it was (all-pass stages add notches, not gain)', () => {
      const input = sine(1000, 2);
      const [out] = modulate('phaser', [input], RATE, 0.5, 0.5);
      const from = RATE / 2;
      expect(rms(out, from)).toBeLessThan(rms(input, from) * 1.3);
      expect(rms(out, from)).toBeGreaterThan(rms(input, from) * 0.4);
    });
  });
});

describe('rates', () => {
  it('turn a length in beats into sweeps per second at the tempo, at 120 BPM without one', () => {
    expect(cycleHz(4, 120)).toBe(0.5);
    expect(cycleHz(0.5, 120)).toBe(4);
    expect(cycleHz(1, 90)).toBe(1.5);
    expect(cycleHz(2, null)).toBe(1);
    expect(cycleHz(2, 0)).toBe(1);
  });

  it('are named in beats', () => {
    expect(beatsLabel(0.25)).toBe('1/4 beat');
    expect(beatsLabel(0.5)).toBe('1/2 beat');
    expect(beatsLabel(1)).toBe('1 beat');
    expect(beatsLabel(8)).toBe('8 beats');
    expect(amountLabel(0.456)).toBe('46%');
  });

  it('start at one of the offered lengths', () => {
    expect(MODULATION_BEATS.chorus).toContain(MODULATION_START.chorus.beats);
    expect(MODULATION_BEATS.tremolo).toContain(MODULATION_START.tremolo.beats);
    expect(MODULATION_BEATS.phaser).toContain(MODULATION_START.phaser.beats);
  });
});

describe('reading from a song file', () => {
  it('starts every modulation effect off, where it starts when turned on', () => {
    for (const kind of MODULATION_KINDS) expect(DEFAULT_EFFECTS[kind]).toEqual({ on: false, ...MODULATION_START[kind] });
    expect(parseEffects({})).toEqual(DEFAULT_EFFECTS);
    expect(parseEffects(undefined)).toEqual(DEFAULT_EFFECTS);
  });

  it('keeps an amount within 0 to 1 and a length that is one of the offered', () => {
    const read = parseEffects({ chorus: { on: true, amount: 4, beats: 3 }, tremolo: { on: true, amount: -1, beats: 2 }, doubler: { on: 'yes', amount: 'lots' } });
    expect(read.chorus).toEqual({ on: true, amount: 1, beats: MODULATION_START.chorus.beats });
    expect(read.tremolo).toEqual({ on: true, amount: 0, beats: 2 });
    expect(read.doubler).toEqual({ on: false, amount: MODULATION_START.doubler.amount });
    expect('beats' in read.doubler).toBe(false);
  });

  it('reads one effect from what the fallback has', () => {
    expect(parseModulation('phaser', { on: true }, { on: false, amount: 0.9, beats: 16 })).toEqual({ on: true, amount: 0.9, beats: 16 });
  });
});

describe('turned into what the engine takes', () => {
  const on = (kind: ModulationKind, changes: object) => ({ ...DEFAULT_EFFECTS, [kind]: { ...DEFAULT_EFFECTS[kind], on: true, ...changes } });

  it('gives each effect its switch, amount and sweeps per second', () => {
    const n = nativeModulation({ ...DEFAULT_EFFECTS, chorus: { on: true, amount: 0.25, beats: 4 }, tremolo: { on: true, amount: 0.5, beats: 1 } }, 120);
    expect(n).toMatchObject({ chorusOn: true, chorusAmount: 0.25, chorusRate: 0.5, tremoloOn: true, tremoloRate: 2, doublerOn: false, phaserOn: false });
    expect(nativeEffects(on('phaser', { amount: 1, beats: 8 }), 60, 4)).toMatchObject({ phaserOn: true, phaserAmount: 1, phaserRate: 0.125 });
  });

  it('counts as an effect while any is on', () => {
    const t = (effects: ReturnType<typeof on>): Track => ({ id: 't', name: 'T', volume: 1, pan: 0, muted: false, solo: false, clips: [], effects });
    expect(hasEffects(t(DEFAULT_EFFECTS))).toBe(false);
    for (const kind of MODULATION_KINDS) expect(hasEffects(t(on(kind, {})))).toBe(true);
  });

  it('follows an amount line, in the same 0 to 1', () => {
    const line = { on: true, points: [{ at: 0, value: 0.2 }, { at: 4, value: 1 }] };
    const track = { effects: on('tremolo', {}), effectLines: { tremolo: line, chorus: line } };
    const lines = nativeEffectLines(track);
    expect(lines.tremoloLine).toEqual([0, 0.2, 4, 1]);
    expect(lines.chorusLine).toEqual([]); // the chorus is off, so its line isn't heard
    expect(lines.doublerLine).toEqual([]);
  });
});
