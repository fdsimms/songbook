import { describe, expect, it } from 'vitest';
import { DEFAULT_EFFECTS } from '../../src/core/effects';
import { EFFECT_STEPS, STEP_LABEL, effectOrderOf, heardOrder, isUsualOrder, parseEffectOrder, pluginStep, withStepMoved } from '../../src/core/effectOrder';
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
    const once = withStepMoved(guitar(), 'compression', -1);
    expect(once).toEqual(['plugin:amp', 'compression', 'gate', 'eq', 'deEsser', 'saturation', 'distortion', 'filter', 'chorus', 'doubler', 'phaser', 'tremolo', 'echo', 'reverb', 'width']);
    const twice = withStepMoved(guitar(once), 'compression', -1);
    expect(names(guitar(twice))).toEqual(['Compression', 'Tube Amp', 'EQ', 'Echo', 'Reverb']);
    expect(isUsualOrder(guitar(twice))).toBe(false);
  });

  it('stays put at either end, and saves nothing once it is back to the usual order', () => {
    expect(withStepMoved(guitar(), 'plugin:amp', -1)).toBeUndefined();
    expect(withStepMoved(guitar(), 'reverb', 1)).toBeUndefined();
    const moved = withStepMoved(guitar(), 'echo', 1)!;
    expect(names(guitar(moved))).toEqual(['Tube Amp', 'EQ', 'Compression', 'Reverb', 'Echo']);
    expect(withStepMoved(guitar(moved), 'echo', -1)).toBeUndefined();
  });

  it('puts a step the saved order lacks in its usual place, and drops ones that are gone', () => {
    // Saved before the second plugin was added and before the de-esser existed, with a plugin since removed.
    const t: Ordered = {
      plugins: [plugin('amp', 'Tube Amp'), plugin('cab', 'Cabinet')],
      effects: on('compression', 'eq'),
      effectOrder: ['compression', 'plugin:gone', 'plugin:amp', 'eq', 'gate', 'distortion', 'filter', 'echo', 'reverb', 'compression', 'wobble'],
    };
    // The de-esser follows compression, wherever that was moved to; the new plugin follows the other.
    expect(effectOrderOf(t)).toEqual(['compression', 'deEsser', 'saturation', 'plugin:amp', 'plugin:cab', 'eq', 'gate', 'distortion', 'filter', 'chorus', 'doubler', 'phaser', 'tremolo', 'echo', 'reverb', 'width']);
    expect(names(t)).toEqual(['Compression', 'Tube Amp', 'Cabinet', 'EQ']);
  });

  it('reads a saved order from a song file', () => {
    expect(parseEffectOrder(['eq', 3, '', 'gate'])).toEqual(['eq', 'gate']);
    expect(parseEffectOrder([])).toBeNull();
    expect(parseEffectOrder('eq')).toBeNull();
    expect(parseEffectOrder(undefined)).toBeNull();
  });
});

describe('modulation steps', () => {
  it('play after the filter and before echo, in the order chorus, doubler, phaser, tremolo, and are named as their panels are', () => {
    const order = effectOrderOf({});
    expect(order.slice(order.indexOf('filter'), order.indexOf('echo'))).toEqual(['filter', 'chorus', 'doubler', 'phaser', 'tremolo']);
    expect([STEP_LABEL.chorus, STEP_LABEL.doubler, STEP_LABEL.phaser, STEP_LABEL.tremolo]).toEqual(['Chorus', 'Doubler', 'Phaser', 'Tremolo']);
  });

  it('go in their usual place in an order saved before they existed', () => {
    const saved = ['echo', 'reverb', 'filter', 'eq'];
    const order = effectOrderOf({ effectOrder: saved });
    expect(order.indexOf('chorus')).toBe(order.indexOf('filter') + 1);
    expect(order.indexOf('tremolo')).toBe(order.indexOf('phaser') + 1);
  });
});
