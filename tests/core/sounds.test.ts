import { describe, expect, it } from 'vitest';
import { DEFAULT_EFFECTS, parseEffects } from '../../src/core/effects';
import { EQ_MOST_BANDS, EQ_RANGE } from '../../src/core/eq';
import { SOUND_NAME, STARTING_SOUNDS, soundHint, soundOf, withSound } from '../../src/core/sounds';
import type { TrackEffects } from '../../src/core/types';

const reverbOn: TrackEffects = { ...DEFAULT_EFFECTS, reverb: { ...DEFAULT_EFFECTS.reverb, on: true }, gate: { on: true, below: -40 } };

describe('starting sounds', () => {
  it('switch on EQ and compression and leave every other effect alone', () => {
    for (const sound of STARTING_SOUNDS) {
      const e = withSound(reverbOn, sound);
      expect(e.eq.on).toBe(true);
      expect(e.compression.on).toBe(true);
      const { eq: _eq, compression: _c, ...rest } = e;
      const { eq: _eq2, compression: _c2, ...before } = reverbOn;
      expect(rest).toEqual(before);
    }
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

  it('As recorded turns both off and keeps their settings', () => {
    const voice = withSound(reverbOn, 'voice');
    const off = withSound(voice, null);
    expect(off.eq).toEqual({ ...voice.eq, on: false });
    expect(off.compression).toEqual({ ...voice.compression, on: false });
    expect(off.reverb.on).toBe(true);
    expect(soundOf(off)).toBeNull();
    expect(soundOf(DEFAULT_EFFECTS)).toBeNull();
  });

  it('marks nothing once a setting is changed by hand, or only one of the two is on', () => {
    const voice = withSound(DEFAULT_EFFECTS, 'voice');
    expect(soundOf({ ...voice, compression: { ...voice.compression, amount: 0.9 } })).toBeUndefined();
    expect(soundOf({ ...voice, eq: { ...voice.eq, bands: voice.eq.bands.slice(1) } })).toBeUndefined();
    expect(soundOf({ ...voice, eq: { ...voice.eq, on: false } })).toBeUndefined();
  });

  it('gives each sound its own picked settings, not shared ones', () => {
    const a = withSound(DEFAULT_EFFECTS, 'voice');
    a.eq.bands[0].db = 9;
    expect(soundOf(withSound(DEFAULT_EFFECTS, 'voice'))).toBe('voice');
  });

  it('says what a pick did', () => {
    expect(soundHint(null)).toContain('switches on EQ and Compression');
    expect(soundHint('acoustic')).toBe(`EQ and Compression are set for ${SOUND_NAME.acoustic.toLowerCase()}. Change them under Everything.`);
    expect(soundHint(undefined)).toContain('settings of your own');
  });
});

describe('a compression threshold or makeup the owner set', () => {
  it('means no starting sound is marked, and picking one clears it', () => {
    const picked = withSound(DEFAULT_EFFECTS, 'voice');
    expect(soundOf(picked)).toBe('voice');
    expect(soundOf({ ...picked, compression: { ...picked.compression, threshold: -30 } })).toBeUndefined();
    expect(soundOf({ ...picked, compression: { ...picked.compression, makeup: 2 } })).toBeUndefined();
    expect(withSound({ ...picked, compression: { ...picked.compression, threshold: -30, makeup: 2 } }, 'voice').compression).toEqual(picked.compression);
  });
});
