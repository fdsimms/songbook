import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { DEFAULT_EFFECTS } from '../../src/core/effects';
import { EFFECT_STEPS, effectOrderOf, heardOrder, isUsualOrder, parseEffectOrder, pluginStep, withStepMoved, withStepMovedTo } from '../../src/core/effectOrder';
import type { Track, TrackEffects, TrackPlugin } from '../../src/core/types';

const plugin = (id: string, name: string, on = true): TrackPlugin => ({ id, type: 'aufx', subtype: id, manufacturer: 'Test', name, maker: 'Test', on });

const on = (...keys: (keyof TrackEffects)[]): TrackEffects => {
  const e = { ...DEFAULT_EFFECTS } as TrackEffects;
  for (const k of keys) (e as unknown as Record<string, { on: boolean }>)[k] = { ...e[k], on: true };
  return e;
};

type Ordered = Pick<Track, 'plugins' | 'effects' | 'effectOrder'>;
const guitar = (effectOrder?: string[]): Ordered => ({
  plugins: [plugin('amp', 'Tube Amp')],
  effects: on('eq', 'compression', 'echo', 'reverb'),
  ...(effectOrder ? { effectOrder } : {}),
});
const names = (t: Ordered) => heardOrder(t).map((s) => s.name);
/** Moved among what's on, the way a list of the heard steps shows them. */
const moved = (t: Ordered, step: string, by: -1 | 1) => withStepMoved(t, step, by, heardOrder(t).map((s) => s.step));

describe('the order a track plays its plugins and effects in', () => {
  it('is its plugins first, then the effects, with no order saved', () => {
    expect(effectOrderOf(guitar())).toEqual([pluginStep('amp'), ...EFFECT_STEPS]);
    expect(isUsualOrder(guitar())).toBe(true);
    expect(effectOrderOf({})).toEqual([...EFFECT_STEPS]);
  });

  it('lists only what is on, with plugins named and marked', () => {
    expect(names(guitar())).toEqual(['Tube Amp', 'EQ', 'Compression', 'Echo', 'Reverb']);
    expect(heardOrder(guitar())[0]).toEqual({ step: 'plugin:amp', kind: 'plugin', pluginId: 'amp', name: 'Tube Amp' });
    const off = { ...guitar(), plugins: [plugin('amp', 'Tube Amp', false)] };
    expect(names(off)).toEqual(['EQ', 'Compression', 'Echo', 'Reverb']);
  });

  it('moves a step past the next one that is on, leaving those that are off in place', () => {
    // Compression earlier: past EQ, with the gate (off) between them staying where it was.
    const once = moved(guitar(), 'compression', -1);
    expect(once).toEqual(['plugin:amp', 'compression', 'gate', 'eq', 'transientShaper', 'deEsser', 'autoWah', 'saturation', 'distortion', 'amp', 'bitcrusher', 'chorus', 'doubler', 'tremolo', 'phaser', 'filter', 'echo', 'reverb', 'width']);
    const twice = moved(guitar(once), 'compression', -1);
    expect(names(guitar(twice))).toEqual(['Compression', 'Tube Amp', 'EQ', 'Echo', 'Reverb']);
    expect(isUsualOrder(guitar(twice))).toBe(false);
  });

  it('moves past the next step a list shows, an effect that is off included', () => {
    // A list that also shows the gate, switched off: compression moves past it, not past EQ.
    const shown = ['plugin:amp', 'eq', 'gate', 'compression', 'echo', 'reverb'];
    const order = withStepMoved(guitar(), 'compression', -1, shown)!;
    expect(order.slice(0, 4)).toEqual(['plugin:amp', 'eq', 'compression', 'gate']);
  });

  it('moves a step dragged several places, the steps that are not shown keeping theirs', () => {
    const shown = heardOrder(guitar()).map((s) => s.step);
    // Reverb dragged to the top: it plays first, ahead of the amp, and the gate (off) keeps its place in the order.
    const order = withStepMovedTo(guitar(), 'reverb', 0, shown)!;
    expect(names(guitar(order))).toEqual(['Reverb', 'Tube Amp', 'EQ', 'Compression', 'Echo']);
    expect(order.indexOf('gate')).toBe(effectOrderOf(guitar()).indexOf('gate'));
    // Dragged back where it was is the usual order again.
    expect(withStepMovedTo(guitar(order), 'reverb', 4, heardOrder(guitar(order)).map((s) => s.step))).toBeUndefined();
  });

  it('stays put at either end, and saves nothing once it is back to the usual order', () => {
    expect(moved(guitar(), 'plugin:amp', -1)).toBeUndefined();
    expect(moved(guitar(), 'reverb', 1)).toBeUndefined();
    const later = moved(guitar(), 'echo', 1)!;
    expect(names(guitar(later))).toEqual(['Tube Amp', 'EQ', 'Compression', 'Reverb', 'Echo']);
    expect(moved(guitar(later), 'echo', -1)).toBeUndefined();
  });

  it('puts a step the saved order lacks in its usual place, and drops ones that are gone', () => {
    // Saved before the second plugin was added and before the de-esser existed, with a plugin since removed.
    const t: Ordered = {
      plugins: [plugin('amp', 'Tube Amp'), plugin('cab', 'Cabinet')],
      effects: on('compression', 'eq'),
      effectOrder: ['compression', 'plugin:gone', 'plugin:amp', 'eq', 'gate', 'distortion', 'chorus', 'doubler', 'tremolo', 'phaser', 'filter', 'echo', 'reverb', 'compression', 'wobble'],
    };
    // The de-esser follows compression, wherever that was moved to; the new plugin follows the other.
    expect(effectOrderOf(t)).toEqual(['compression', 'transientShaper', 'deEsser', 'autoWah', 'saturation', 'plugin:amp', 'plugin:cab', 'eq', 'gate', 'distortion', 'amp', 'bitcrusher', 'chorus', 'doubler', 'tremolo', 'phaser', 'filter', 'echo', 'reverb', 'width']);
    expect(names(t)).toEqual(['Compression', 'Tube Amp', 'Cabinet', 'EQ']);
  });

  it('reads a saved order from a song file', () => {
    expect(parseEffectOrder(['eq', 3, '', 'gate'])).toEqual(['eq', 'gate']);
    expect(parseEffectOrder([])).toBeNull();
    expect(parseEffectOrder('eq')).toBeNull();
    expect(parseEffectOrder(undefined)).toBeNull();
  });
});

describe('the engine', () => {
  it("plays the effects in the usual order the same as here (SongAudioModule.swift's `TrackChain.usualSteps`)", () => {
    const swift = readFileSync(join(__dirname, '../../modules/song-audio/ios/SongAudioModule.swift'), 'utf8');
    const steps = /static let usualSteps = \[([^\]]*)\]/.exec(swift)?.[1] ?? '';
    expect(steps.split(',').map((s) => s.trim().replace(/"/g, ''))).toEqual([...EFFECT_STEPS]);
  });
});
