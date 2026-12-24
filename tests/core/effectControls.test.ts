import { describe, expect, it } from 'vitest';
import { bandControls, effectControls, reverbSpaceControls, songEchoControls, wholeMixControls } from '../../src/core/effectControls';
import { EFFECT_STEPS } from '../../src/core/effectOrder';
import { DEFAULT_EFFECTS, reverbSpaceOf } from '../../src/core/effects';
import { DEFAULT_WHOLE_MIX } from '../../src/core/wholeMix';
import { DEFAULT_SONG_ECHO } from '../../src/core/songEcho';
import type { TrackEffects } from '../../src/core/types';

const TIMES = { bpm: 92, beatsPerBar: 4, beatUnit: 4 };
const e = DEFAULT_EFFECTS;
const knob = (effects: TrackEffects, step: Parameters<typeof effectControls>[1], id: string) => effectControls(effects, step, TIMES).knobs.find((k) => k.id === id)!;
const choice = (effects: TrackEffects, step: Parameters<typeof effectControls>[1], id: string) => effectControls(effects, step, TIMES).choices.find((k) => k.id === id)!;

describe('effectControls', () => {
  it('gives every effect but the EQ a knob, with a value inside its ends', () => {
    for (const step of EFFECT_STEPS) {
      const { knobs } = effectControls(e, step, TIMES);
      if (step === 'eq') expect(knobs).toEqual([]);
      else expect(knobs.length, step).toBeGreaterThan(0);
      for (const k of knobs) {
        expect(k.value, `${step} ${k.id}`).toBeGreaterThanOrEqual(k.min);
        expect(k.value, `${step} ${k.id}`).toBeLessThanOrEqual(k.max);
        expect(k.from).toBeGreaterThanOrEqual(k.min);
        expect(k.from).toBeLessThanOrEqual(k.max);
      }
    }
  });

  it('sets only its own setting, and keeps the effect on', () => {
    for (const step of EFFECT_STEPS) {
      const on = { ...e, [step]: { ...e[step], on: true } } as TrackEffects;
      for (const k of effectControls(on, step, TIMES).knobs) {
        const next = k.set((k.min + k.max) / 2);
        expect(next[step].on, `${step} ${k.id}`).toBe(true);
        for (const other of EFFECT_STEPS) if (other !== step) expect(next[other]).toBe(on[other]);
      }
    }
  });

  it('has the picked option of every choice among its options, and picks each one', () => {
    for (const step of EFFECT_STEPS) {
      for (const ch of effectControls(e, step, TIMES).choices) {
        expect(ch.options.map((o) => o.value), `${step} ${ch.id}`).toContain(ch.value);
        for (const o of ch.options) {
          const after = effectControls(ch.set(o.value), step, TIMES).choices.find((x) => x.id === ch.id)!;
          expect(after.value, `${step} ${ch.id}`).toBe(o.value);
        }
      }
    }
  });

  it("puts a knob back to what the effect starts at", () => {
    const moved = knob(e, 'gate', 'below').set(-30);
    expect(moved.gate.below).toBe(-30);
    expect(knob(moved, 'gate', 'below').reset().gate.below).toBe(e.gate.below);
  });

  it('moves where compression starts and how far it turns up with Amount, until a hand sets them', () => {
    const amount = knob(e, 'compression', 'amount').set(1);
    expect(knob(amount, 'compression', 'threshold').shown(knob(amount, 'compression', 'threshold').value)).toBe('−30 dB');
    const byHand = knob(amount, 'compression', 'threshold').set(-12.4);
    expect(byHand.compression.threshold).toBe(-12);
    expect('threshold' in knob(byHand, 'compression', 'threshold').reset().compression).toBe(false);
    expect('threshold' in knob(byHand, 'compression', 'amount').set(0.5).compression).toBe(false);
  });

  it('turns compression back up by hand from where it was, and by what it took off again', () => {
    const auto = choice(e, 'compression', 'turnUp');
    expect(auto.value).toBe('auto');
    const hand = auto.set('hand');
    expect(hand.compression.makeup).toBe(knob(e, 'compression', 'makeup').value);
    expect(choice(hand, 'compression', 'turnUp').value).toBe('hand');
    expect('makeup' in choice(hand, 'compression', 'turnUp').set('auto').compression).toBe(false);
  });

  it("sets a reverb's length and tone with its kind, and keeps its amount", () => {
    const loud = knob(e, 'reverb', 'amount').set(0.8);
    const next = choice(loud, 'reverb', 'kind').set('cathedral');
    expect(next.reverb.amount).toBe(0.8);
    expect(next.reverb.length).toBe(reverbSpaceOf('cathedral').length);
  });

  it('settles width near as recorded on it', () => {
    expect(knob(e, 'width', 'amount').set(1.02).width.amount).toBe(1);
    expect(knob(e, 'width', 'amount').set(1.2).width.amount).toBe(1.2);
  });

  it('names the line that can set a knob over the song', () => {
    expect(knob(e, 'reverb', 'amount').line).toBe('reverb');
    expect(knob(e, 'filter', 'brightness').line).toBe('filter');
    expect(knob(e, 'filter', 'resonance').line).toBeUndefined();
  });

  it('says which of the settings a song reverb and a song echo have', () => {
    const space = reverbSpaceControls(reverbSpaceOf('hall'));
    expect(space.knobs.map((k) => k.label)).toEqual(['Length', 'Wait', 'Tone']);
    expect(space.knobs[0].set(2.04)).toEqual({ ...reverbSpaceOf('hall'), length: 2 });
    const echo = songEchoControls({ ...DEFAULT_SONG_ECHO, level: 0.5 }, DEFAULT_SONG_ECHO, TIMES);
    expect(echo.knobs[0].set(0.9)).toEqual({ ...DEFAULT_SONG_ECHO, level: 0.5, repeats: 0.9 });
  });
});

describe('bandControls', () => {
  const eq = e.eq;
  const bell = eq.bands.findIndex((b) => b.kind === 'bell');
  const shelf = eq.bands.findIndex((b) => b.kind !== 'bell');
  it('has a width only for a bell, and nothing for a band that is not there', () => {
    expect(bandControls(eq, bell).knobs.map((k) => k.id)).toEqual(['at', 'db', 'width']);
    if (shelf >= 0) expect(bandControls(eq, shelf).knobs.map((k) => k.id)).toEqual(['at', 'db']);
    expect(bandControls(eq, 99)).toEqual({ knobs: [], choices: [] });
  });
  it('changes only the picked band', () => {
    const next = bandControls(eq, bell).knobs[1]!.set(4.4);
    expect(next.bands[bell]!.db).toBe(4);
    expect(next.bands.filter((_, i) => i !== bell)).toEqual(eq.bands.filter((_, i) => i !== bell));
    expect(bandControls(next, bell).knobs[1]!.reset().bands[bell]!.db).toBe(0);
  });
});

describe('wholeMixControls', () => {
  it('is one knob for each, and two taps go back to where it starts', () => {
    for (const effect of ['saturation', 'glue', 'width'] as const) {
      const [k, ...rest] = wholeMixControls(DEFAULT_WHOLE_MIX, effect).knobs;
      expect(rest).toEqual([]);
      const turned = k!.set(k!.max);
      expect(turned[effect].amount).toBe(k!.max);
      expect(wholeMixControls(turned, effect).knobs[0]!.reset()).toEqual(DEFAULT_WHOLE_MIX);
    }
  });
  it('catches the width at the middle, as recorded', () => {
    expect(wholeMixControls(DEFAULT_WHOLE_MIX, 'width').knobs[0]!.set(1.02).width.amount).toBe(1);
    expect(wholeMixControls(DEFAULT_WHOLE_MIX, 'width').knobs[0]!.set(1.2).width.amount).toBe(1.2);
  });
});
