import { describe, expect, it } from 'vitest';
import {
  DEFAULT_EFFECTS,
  FILTER_HIGHEST,
  FILTER_LOWEST,
  echoTime,
  echoTimeLabel,
  effectsTail,
  filterFrequency,
  frequencyLabel,
  hasEffects,
  nativeEffects,
  parseEffects,
} from '../../src/core/effects';
import type { Track, TrackEffects } from '../../src/core/types';

function track(effects?: TrackEffects): Track {
  return { id: 't', name: 'T', volume: 1, pan: 0, muted: false, solo: false, clips: [], ...(effects ? { effects } : {}) };
}

describe('parseEffects', () => {
  it('reads back what was written', () => {
    const fx: TrackEffects = {
      reverb: { on: true, kind: 'plate', amount: 0.4 },
      echo: { on: true, beats: 1, repeats: 0.5, amount: 0.2 },
      eq: { on: true, bass: -3, treble: 4, lowCut: false },
      compression: { on: true, amount: 0.8 },
      distortion: { on: true, kind: 'robot', amount: 0.7 },
      filter: { on: true, brightness: 0.2, resonance: 0.9 },
    };
    expect(parseEffects(JSON.parse(JSON.stringify(fx)))).toEqual(fx);
  });

  it('fills in what is missing or out of range with the defaults', () => {
    const fx = parseEffects({ reverb: { on: true, kind: 'spring', amount: 4 }, echo: { beats: 3 }, eq: { bass: -40 } });
    expect(fx.reverb).toEqual({ on: true, kind: 'room', amount: 1 });
    expect(fx.echo.beats).toBe(DEFAULT_EFFECTS.echo.beats);
    expect(fx.eq.bass).toBe(-12);
    expect(fx.compression).toEqual(DEFAULT_EFFECTS.compression);
    expect(parseEffects('nonsense')).toEqual(DEFAULT_EFFECTS);
  });

  it('reads a song saved before distortion and the filter with both off', () => {
    const fx = parseEffects({ reverb: { on: true, kind: 'hall', amount: 0.5 } });
    expect(fx.distortion).toEqual(DEFAULT_EFFECTS.distortion);
    expect(fx.filter).toEqual(DEFAULT_EFFECTS.filter);
    expect(parseEffects({ distortion: { on: true, kind: 'chorus', amount: 2 } }).distortion).toEqual({ on: true, kind: 'fuzz', amount: 1 });
  });
});

describe('echo time', () => {
  it('follows the song\'s tempo, or 120 BPM without one, up to 2 seconds', () => {
    expect(echoTime(0.75, 100)).toBeCloseTo(0.45);
    expect(echoTime(1, null)).toBe(0.5);
    expect(echoTime(2, 40)).toBe(2);
  });

  it('is named as a note with a tempo, and in seconds without', () => {
    expect(echoTimeLabel(0.75, 92)).toBe('Dotted 1/8');
    expect(echoTimeLabel(0.75, null)).toBe('0.38 s');
    expect(echoTimeLabel(1, null)).toBe('0.5 s');
  });
});

describe('nativeEffects', () => {
  it('leaves everything off for a track with none', () => {
    const n = nativeEffects(undefined, 120);
    expect([n.reverbOn, n.echoOn, n.eqOn, n.compOn]).toEqual([false, false, false, false]);
  });

  it('turns the settings into what the engine takes', () => {
    const n = nativeEffects(
      {
        reverb: { on: true, kind: 'cathedral', amount: 0.5 },
        echo: { on: true, beats: 0.5, repeats: 0.5, amount: 1 },
        eq: { on: true, bass: 2, treble: -1, lowCut: true },
        compression: { on: true, amount: 1 },
        distortion: { on: true, kind: 'lofi', amount: 0.25 },
        filter: { on: true, brightness: 0, resonance: 1 },
      },
      120,
    );
    expect(n).toMatchObject({ reverbPreset: 'cathedral', reverbMix: 30, echoTime: 0.25, echoFeedback: 40, echoMix: 50, eqBass: 2, eqTreble: -1, eqLowCut: true });
    expect(n).toMatchObject({ compThreshold: -30, compHeadroom: 4, compGain: 12 });
    expect(n).toMatchObject({ distortionOn: true, distortionPreset: 'multiDecimated2', distortionMix: 25, filterOn: true, filterFrequency: 150, filterBandwidth: 0.1 });
  });

  it('gives every distortion kind its own preset', () => {
    const presets = (['fuzz', 'lofi', 'radio', 'robot'] as const).map((kind) => nativeEffects({ ...DEFAULT_EFFECTS, distortion: { on: true, kind, amount: 1 } }, null).distortionPreset);
    expect(new Set(presets).size).toBe(4);
  });

  it('opens the filter on a log scale and rings more as resonance goes up', () => {
    expect(filterFrequency(0)).toBe(FILTER_LOWEST);
    expect(filterFrequency(1)).toBeCloseTo(FILTER_HIGHEST);
    // Halfway is the geometric middle, about 1.3 kHz, not 6 kHz.
    expect(filterFrequency(0.5)).toBeCloseTo(Math.sqrt(FILTER_LOWEST * FILTER_HIGHEST));
    const at = (resonance: number) => nativeEffects({ ...DEFAULT_EFFECTS, filter: { on: true, brightness: 0.5, resonance } }, null).filterBandwidth;
    expect(at(0)).toBe(2);
    expect(at(0.5)).toBeLessThan(at(0));
    expect(at(1)).toBeLessThan(at(0.5));
  });

  it('names a cutoff in Hz or kHz', () => {
    expect(frequencyLabel(150)).toBe('150 Hz');
    expect(frequencyLabel(1342)).toBe('1.3 kHz');
    expect(frequencyLabel(12000)).toBe('12 kHz');
  });

  it('compresses harder, and makes up more level, as the amount goes up', () => {
    const at = (amount: number) => nativeEffects({ ...DEFAULT_EFFECTS, compression: { on: true, amount } }, null);
    expect(at(0.2).compThreshold).toBeGreaterThan(at(0.8).compThreshold);
    expect(at(0.2).compHeadroom).toBeGreaterThan(at(0.8).compHeadroom);
    expect(at(0.2).compGain).toBeLessThan(at(0.8).compGain);
  });
});

describe('effects on a track', () => {
  it('says whether any is on', () => {
    expect(hasEffects(track())).toBe(false);
    expect(hasEffects(track(DEFAULT_EFFECTS))).toBe(false);
    expect(hasEffects(track({ ...DEFAULT_EFFECTS, eq: { ...DEFAULT_EFFECTS.eq, on: true } }))).toBe(true);
    expect(hasEffects(track({ ...DEFAULT_EFFECTS, filter: { ...DEFAULT_EFFECTS.filter, on: true } }))).toBe(true);
    expect(hasEffects(track({ ...DEFAULT_EFFECTS, distortion: { ...DEFAULT_EFFECTS.distortion, on: true } }))).toBe(true);
  });

  it('rings on for the reverb\'s tail, or until the echoes die away', () => {
    expect(effectsTail(track(), 1, 120)).toBe(0);
    expect(effectsTail(track({ ...DEFAULT_EFFECTS, reverb: { on: true, kind: 'cathedral', amount: 0.3 } }), 1, 120)).toBe(6);
    // Feedback 0.4: 8 repeats to a thousandth, a quarter second apart.
    expect(effectsTail(track({ ...DEFAULT_EFFECTS, echo: { on: true, beats: 0.5, repeats: 0.5, amount: 0.3 } }), 1, 120)).toBe(2);
    expect(effectsTail(track({ ...DEFAULT_EFFECTS, reverb: { on: true, kind: 'hall', amount: 0.3 } }), 0, 120)).toBe(0);
  });
});
