import { describe, expect, it } from 'vitest';
import { DEFAULT_EFFECTS, parseEffects } from '../../src/core/effects';
import { EQ_MOST_BANDS, EQ_RANGE } from '../../src/core/eq';
import { SOUND_NAME, STARTING_SOUNDS, soundEffectNames, soundHint, soundOf, withSound } from '../../src/core/sounds';
import { SOUND_ROW_EFFECTS } from '../../src/core/trackPanel';
import type { TrackEffects } from '../../src/core/types';

const reverbOn: TrackEffects = { ...DEFAULT_EFFECTS, reverb: { ...DEFAULT_EFFECTS.reverb, on: true, amount: 0.8 }, gate: { on: true, below: -40 } };

describe('starting sounds', () => {
  it("set the Sound row's five effects, and leave every other effect alone", () => {
    for (const sound of STARTING_SOUNDS) {
      const e = withSound(reverbOn, sound);
      expect(e.eq.on).toBe(true);
      expect(e.compression.on).toBe(true);
      const rest = (x: TrackEffects) => Object.fromEntries(Object.entries(x).filter(([k]) => !SOUND_ROW_EFFECTS.includes(k as keyof TrackEffects)));
      expect(rest(e)).toEqual(rest(reverbOn));
    }
  });

  it("turn off what they don't use, so switching sounds leaves nothing of the last one behind", () => {
    const roomy = withSound(DEFAULT_EFFECTS, 'roomy');
    expect(roomy.reverb.on).toBe(true);
    const voice = withSound(roomy, 'voice');
    expect(voice.reverb.on).toBe(false);
    expect(soundOf(voice)).toBe('voice');
    const lofi = withSound(DEFAULT_EFFECTS, 'lofi');
    expect(lofi.saturation.on && lofi.distortion.on).toBe(true);
    expect(withSound(lofi, 'radio').saturation.on).toBe(false);
    expect(withSound(lofi, 'radio').distortion.kind).toBe('radio');
  });

  it('take back compression set by hand, and no longer match once it is', () => {
    const voice = withSound(DEFAULT_EFFECTS, 'voice');
    const byHand = { ...voice, compression: { ...voice.compression, threshold: -30 } };
    expect(soundOf(byHand)).not.toBe('voice');
    expect(withSound(byHand, 'voice').compression).not.toHaveProperty('threshold');
  });

  it('turn a reverb set by hand off when the sound has none', () => {
    expect(withSound(reverbOn, 'voice').reverb).toEqual({ ...reverbOn.reverb, on: false });
  });

  it('are read back off the settings, so nothing has to remember the pick', () => {
    for (const sound of STARTING_SOUNDS) expect(soundOf(withSound(DEFAULT_EFFECTS, sound))).toBe(sound);
    // Each is told from the others.
    expect(new Set(STARTING_SOUNDS.map((s) => JSON.stringify(withSound(DEFAULT_EFFECTS, s)))).size).toBe(STARTING_SOUNDS.length);
  });

  it('survive being saved and read again', () => {
    for (const sound of STARTING_SOUNDS) {
      const saved = JSON.parse(JSON.stringify(withSound(DEFAULT_EFFECTS, sound)));
      expect(soundOf(parseEffects(saved))).toBe(sound);
    }
  });

  it('stay gentle and inside what the EQ takes', () => {
    for (const sound of STARTING_SOUNDS) {
      const { eq } = withSound(DEFAULT_EFFECTS, sound);
      expect(eq.bands.length).toBeLessThanOrEqual(EQ_MOST_BANDS);
      for (const b of eq.bands) {
        expect(Math.abs(b.db)).toBeLessThanOrEqual(3);
        expect(Math.abs(b.db)).toBeLessThanOrEqual(EQ_RANGE);
      }
    }
    // A bass keeps its bottom.
    expect(withSound(DEFAULT_EFFECTS, 'bass').eq.lowCut).toBe(false);
  });

  it('As recorded turns all five off and keeps their settings', () => {
    const lofi = withSound(reverbOn, 'lofi');
    const off = withSound(lofi, null);
    for (const key of SOUND_ROW_EFFECTS) expect(off[key]).toEqual({ ...lofi[key], on: false });
    expect(off.gate.on).toBe(true);
    expect(soundOf(off)).toBeNull();
    expect(soundOf(DEFAULT_EFFECTS)).toBeNull();
  });

  it('marks nothing once a setting is changed by hand, or only one of the two is on', () => {
    const voice = withSound(DEFAULT_EFFECTS, 'voice');
    expect(soundOf({ ...voice, compression: { ...voice.compression, amount: 0.9 } })).toBeUndefined();
    expect(soundOf({ ...voice, eq: { ...voice.eq, bands: voice.eq.bands.slice(1) } })).toBeUndefined();
    expect(soundOf({ ...voice, eq: { ...voice.eq, on: false } })).toBeUndefined();
    // Any of the five turned on by hand too.
    expect(soundOf({ ...voice, reverb: { ...voice.reverb, on: true } })).toBeUndefined();
    expect(soundOf({ ...DEFAULT_EFFECTS, saturation: { on: true, amount: 0.3 } })).toBeUndefined();
  });

  it('gives each sound its own picked settings, not shared ones', () => {
    const a = withSound(DEFAULT_EFFECTS, 'voice');
    a.eq.bands[0].db = 9;
    expect(soundOf(withSound(DEFAULT_EFFECTS, 'voice'))).toBe('voice');
  });

  it('says what a pick did', () => {
    expect(soundHint(null, 'simple')).toContain('switches on EQ and Compression');
    expect(soundHint('acoustic', 'simple')).toBe(`EQ and Compression are set for the ${SOUND_NAME.acoustic.toLowerCase()} sound. Change them under Everything.`);
    expect(soundHint('acoustic', 'everything')).toMatch(/Change them below\.$/);
    expect(soundHint('lofi', 'simple')).toBe('EQ, Compression, Saturation and Distortion are set for the lo-fi vocal sound. Change them under Everything.');
    expect(soundEffectNames('roomy')).toBe('EQ, Compression and Reverb');
    expect(soundHint(undefined, 'simple')).toContain('settings of your own');
  });
});
