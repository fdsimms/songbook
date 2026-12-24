import { describe, expect, it } from 'vitest';
import { addStems, rowEffectSummary, rowEffectsKey, rowHasEffects, rowMix, rowTail, rowTrack } from '../../src/core/drumEffects';
import { cleanSample, rowFields } from '../../src/core/drumRows';
import { brightnessLabel, cutoffAt, cutoffPosition, lowPass, sampleKey, shapeSample, softCutoff } from '../../src/core/drumSamples';
import { kitFrom, parseKit, serializeKit } from '../../src/core/drumKits';
import { drumPlan, newDrumTrack, renderDrums } from '../../src/core/drums';
import { DEFAULT_EFFECTS } from '../../src/core/effects';
import { newSong } from '../../src/core/song';
import type { DrumSample, Drums, TrackEffects } from '../../src/core/types';

const sample: DrumSample = { file: 'samples/a.wav', name: 'A', duration: 1 };
const reverb: TrackEffects = { ...DEFAULT_EFFECTS, reverb: { ...DEFAULT_EFFECTS.reverb, on: true, amount: 0.25 } };
const RATE = 1000;
const ramp = Float32Array.from({ length: 1000 }, (_, i) => (i + 1) / 1000);
const energy = (a: Float32Array) => a.reduce((sum, v) => sum + v * v, 0);

describe('shaping a sample', () => {
  it('keeps the new settings and drops the ones that change nothing', () => {
    expect(cleanSample({ ...sample, attack: 0.2, cutoff: 6000, reverse: true, soft: true })).toEqual({ ...sample, attack: 0.2, cutoff: 6000, reverse: true, soft: true });
    expect(cleanSample({ ...sample, attack: 0, cutoff: 20000, reverse: false, soft: false })).toEqual(sample);
    expect(cleanSample({ ...sample, attack: 9, cutoff: 3 })).toEqual({ ...sample, attack: 1, cutoff: 500 });
  });

  it('plays backwards and fades in', () => {
    const [back] = shapeSample([ramp], RATE, { ...sample, reverse: true });
    expect(back[0]).toBeCloseTo(1);
    expect(back[999]).toBeCloseTo(0.001);
    const [slow] = shapeSample([ramp], RATE, { ...sample, attack: 0.5 });
    expect(slow[0]).toBe(0);
    expect(slow[250]).toBeCloseTo(ramp[250] * 0.5);
    expect(slow[600]).toBeCloseTo(ramp[600]);
  });

  it('takes highs off', () => {
    const high = Float32Array.from({ length: 4800 }, (_, i) => Math.sin((2 * Math.PI * 8000 * i) / 48000));
    expect(energy(lowPass([high], 48000, 1000)[0])).toBeLessThan(energy(high) * 0.01);
  });

  it('cuts a soft hit lower, and a loud one not at all', () => {
    expect(softCutoff(1)).toBeNull();
    expect(softCutoff(0.3)!).toBeLessThan(softCutoff(0.7)!);
  });

  it('names drums made before these settings as it did', () => {
    expect(sampleKey(sample)).toBe('samples/a.wav,0,1,0,0,');
    expect(sampleKey({ ...sample, reverse: true })).not.toBe(sampleKey(sample));
  });

  it('holds brightness on a slider', () => {
    expect(cutoffAt(1)).toBeUndefined();
    expect(cutoffPosition(undefined)).toBe(1);
    expect(cutoffAt(cutoffPosition(6000))).toBe(6000);
    expect(brightnessLabel(6000)).toBe('6 kHz');
    expect(brightnessLabel(undefined)).toBe('As recorded');
  });
});

describe("a row's effects", () => {
  const now = new Date(2026, 11, 1, 12);
  const song = () => {
    const s = newSong('Song', now);
    const track = newDrumTrack(s, now);
    const drums: Drums = { ...track.drums!, rows: { snare: { effects: reverb } } };
    return { ...s, bpm: 120, tracks: [{ ...track, drums }] };
  };

  it('are kept only while something was set', () => {
    expect(rowFields({ effects: DEFAULT_EFFECTS }, 'snare')).toBeNull();
    expect(rowFields({ effects: reverb }, 'snare')?.effects?.reverb.on).toBe(true);
    expect(rowHasEffects({ effects: reverb })).toBe(true);
    expect(rowHasEffects({ effects: DEFAULT_EFFECTS })).toBe(false);
  });

  it('are planned as a render of that row, which rings on', () => {
    const s = song();
    const plan = drumPlan(s, s.tracks[0])!;
    expect(plan.fx.map((f) => f.sound)).toEqual(['snare']);
    expect(plan.fx[0].mix.reverbOn).toBe(true);
    const dry = drumPlan({ ...s, tracks: [{ ...s.tracks[0], drums: { ...s.tracks[0].drums!, rows: {} } }] }, { ...s.tracks[0], drums: { ...s.tracks[0].drums!, rows: {} } })!;
    expect(dry.fx).toEqual([]);
    expect(plan.key).not.toBe(dry.key);
    expect(plan.seconds).toBeGreaterThanOrEqual(dry.seconds);
    expect(rowTail(s, s.tracks[0].drums!.rows!.snare)).toBeGreaterThan(0);
  });

  it('render the row apart from the others', () => {
    const s = song();
    const plan = drumPlan(s, s.tracks[0])!;
    const all = (only: (sound: string) => boolean) => {
      const render = renderDrums(plan.hits, [], plan.bassSound, plan.seconds, 8000, undefined, only);
      let step = render.next();
      while (!step.done) step = render.next();
      return step.value[0];
    };
    const snare = all((x) => x === 'snare');
    const rest = all((x) => x !== 'snare');
    expect(energy(snare)).toBeGreaterThan(0);
    expect(energy(rest)).toBeGreaterThan(0);
    expect(energy(all(() => false))).toBe(0);
  });

  it('are added back, in two channels when the render has two', () => {
    const out = addStems([Float32Array.of(0.1, 0.1)], [[Float32Array.of(0.2, 0), Float32Array.of(0, 0.2)]]);
    expect(out).toHaveLength(2);
    expect(out[0][0]).toBeCloseTo(0.3);
    expect(out[1][1]).toBeCloseTo(0.3);
  });

  it('are mixed alone, with nothing sent to the song', () => {
    const s = song();
    const mix = rowMix(s, rowTrack(s.tracks[0], s.tracks[0].drums!, 'snare'));
    expect(mix).toMatchObject({ gain: 1, pan: 0, send: 0, echoSend: 0, plugins: [] });
    expect(rowEffectsKey(reverb, 90)).not.toBe(rowEffectsKey(reverb, 120));
    expect(rowEffectSummary(rowTrack(s.tracks[0], s.tracks[0].drums!, 'snare'), 'reverb', { bpm: 120, beatsPerBar: 4, beatUnit: 4 })).not.toContain('this track');
  });

  it('go into a saved kit with the row', () => {
    const drums: Drums = { ...song().tracks[0].drums!, rows: { snare: { sample, effects: reverb } } };
    const kit = parseKit(serializeKit(kitFrom(drums, 'k', 'Mine', now).kit))!;
    expect(kit.sounds[0].effects?.reverb.on).toBe(true);
  });
});
