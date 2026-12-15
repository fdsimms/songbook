import { DEFAULT_SONG_ECHO } from '../../src/core/songEcho';
import { describe, expect, it } from 'vitest';
import { tuneStart } from '../../src/core/tune';
import {
  DEFAULT_EFFECTS,
  FILTER_HIGHEST,
  FILTER_LOWEST,
  compressionSettings,
  echoTime,
  makeupLabel,
  thresholdLabel,
  echoTimeLabel,
  effectsTail,
  filterFrequency,
  frequencyLabel,
  hasEffects,
  nativeEffects,
  parseEffects,
  sweepFrequency,
  sweepLabel,
  reverbSpaceOf,
  gateLabel,
  reverbLengthLabel,
  reverbShape,
  reverbToneLabel,
  reverbWaitLabel,
  withReverbKind,
} from '../../src/core/effects';
import type { Track, TrackEffects } from '../../src/core/types';

function track(effects?: TrackEffects): Track {
  return { id: 't', name: 'T', volume: 1, pan: 0, muted: false, solo: false, clips: [], ...(effects ? { effects } : {}) };
}

describe('parseEffects', () => {
  it('reads back what was written', () => {
    const fx: TrackEffects = {
      reverb: { on: true, kind: 'plate', amount: 0.4, length: 3.2, wait: 0.05, tone: 0.9 },
      echo: { on: true, beats: 1, repeats: 0.5, amount: 0.2 },
      eq: { on: true, lowCut: false, bands: [{ kind: 'low', at: 150, db: -3, width: 1 }, { kind: 'bell', at: 420, db: -6, width: 0.25 }] },
      compression: { on: true, amount: 0.8, attack: 'slow', release: 'long' },
      deEsser: { on: true, amount: 0.3, at: 8000 },
      gate: { on: true, below: -42 },
      distortion: { on: true, kind: 'robot', amount: 0.7 },
      saturation: { on: true, amount: 0.6 },
      filter: { on: true, brightness: 0.2, resonance: 0.9, sweep: 2 },
      width: { on: true, amount: 0.6 },
      chorus: { on: true, amount: 0.7, beats: 16 },
      doubler: { on: true, amount: 0.2 },
      tremolo: { on: true, amount: 0.9, beats: 0.25 },
      phaser: { on: true, amount: 0.3, beats: 4 },
    };
    expect(parseEffects(JSON.parse(JSON.stringify(fx)))).toEqual(fx);
  });

  it('fills in what is missing or out of range with the defaults', () => {
    const fx = parseEffects({ reverb: { on: true, kind: 'spring', amount: 4 }, echo: { beats: 3 }, eq: { bands: [{ kind: 'bell', at: 9, db: -40, width: 9 }] } });
    expect(fx.reverb).toEqual({ on: true, amount: 1, ...reverbSpaceOf('room') });
    expect(fx.echo.beats).toBe(DEFAULT_EFFECTS.echo.beats);
    expect(fx.eq.bands).toEqual([{ kind: 'bell', at: 20, db: -18, width: 3 }]);
    expect(fx.compression).toEqual(DEFAULT_EFFECTS.compression);
    expect(parseEffects('nonsense')).toEqual(DEFAULT_EFFECTS);
    expect(parseEffects({ compression: { attack: 'instant', release: 9 }, gate: { on: true, below: -200 } })).toMatchObject({
      compression: { attack: 'medium', release: 'medium' },
      gate: { on: true, below: -70 },
    });
    expect(parseEffects({ deEsser: { on: true, amount: 7, at: 5000 } }).deEsser).toEqual({ on: true, amount: 1, at: 6000 });
    expect(parseEffects({ reverb: { length: 40, wait: -1, tone: 3 } }).reverb).toMatchObject({ length: 8, wait: 0, tone: 1 });
  });

  it('starts a reverb saved before length, wait and tone where its kind starts', () => {
    expect(parseEffects({ reverb: { on: true, kind: 'cathedral', amount: 0.5 } }).reverb).toEqual({ on: true, amount: 0.5, ...reverbSpaceOf('cathedral') });
    expect(parseEffects({}).gate).toEqual(DEFAULT_EFFECTS.gate);
  });

  it('reads a song saved before distortion and the filter with both off', () => {
    const fx = parseEffects({ reverb: { on: true, kind: 'hall', amount: 0.5 } });
    expect(fx.distortion).toEqual(DEFAULT_EFFECTS.distortion);
    expect(fx.filter).toEqual(DEFAULT_EFFECTS.filter);
    expect(parseEffects({ distortion: { on: true, kind: 'chorus', amount: 2 } }).distortion).toEqual({ on: true, kind: 'fuzz', amount: 1 });
    expect(parseEffects({ filter: { on: true, sweep: 3 } }).filter.sweep).toBe(0);
  });
});

describe('reverb', () => {
  it('sets length and tone to suit a kind picked, and keeps the wait', () => {
    const plate = { ...reverbSpaceOf('plate'), wait: 0.06, amount: 0.4, on: true };
    expect(withReverbKind(plate, 'cathedral')).toEqual({ on: true, amount: 0.4, kind: 'cathedral', length: 5, tone: 0.35, wait: 0.06 });
  });

  it('dies away sooner at the top the darker it is, and waits before its reflections', () => {
    const hall = reverbSpaceOf('hall');
    expect(reverbShape({ ...hall, tone: 1 }).decayHigh).toBe(2.4);
    expect(reverbShape({ ...hall, tone: 0 }).decayHigh).toBeCloseTo(0.48);
    expect(reverbShape({ ...hall, wait: 0 }).firstReflection).toBe(0.005);
    expect(reverbShape({ ...hall, wait: 0.05 })).toMatchObject({ firstReflection: 0.055, lastReflection: 0.125 });
    expect(reverbShape({ ...hall, length: 30 }).decay).toBe(8);
  });

  it('names its settings', () => {
    expect(reverbLengthLabel(2.4)).toBe('2.4 s');
    expect(reverbWaitLabel(0.02)).toBe('20 ms');
    expect([0, 0.5, 1].map(reverbToneLabel)).toEqual(['Darker', 'Natural', 'Brighter']);
  });
});

describe('gate', () => {
  it('is its own step, on without the compressor', () => {
    const n = nativeEffects({ ...DEFAULT_EFFECTS, gate: { on: true, below: -40 } }, null, 4);
    expect(n).toMatchObject({ gateOn: true, compOn: false, gateThreshold: -40, gateRatio: 20 });
  });

  it('is off with the compressor on, and both off to start', () => {
    expect(nativeEffects({ ...DEFAULT_EFFECTS, compression: { ...DEFAULT_EFFECTS.compression, on: true } }, null, 4)).toMatchObject({ gateOn: false, compOn: true });
    expect(nativeEffects(undefined, null, 4)).toMatchObject({ gateOn: false, compOn: false });
  });

  it('names its level', () => {
    expect(gateLabel(-45)).toBe('−45 dB');
  });
});

describe('echo time', () => {
  it('follows the song\'s tempo, or 120 BPM without one, up to 2 seconds', () => {
    expect(echoTime(0.75, 100)).toBeCloseTo(0.45);
    expect(echoTime(1, null)).toBe(0.5);
    expect(echoTime(2, 40)).toBe(2);
  });

  it('is named as a note with a tempo, and in seconds without', () => {
    expect(echoTimeLabel(0.75, 92, 4)).toBe('Dotted 1/8');
    expect(echoTimeLabel(0.75, null, 4)).toBe('0.38 s');
    expect(echoTimeLabel(1, null, 4)).toBe('0.5 s');
    // In 6/8 the beat is an eighth note.
    expect(echoTimeLabel(1, 92, 8)).toBe('1/8');
    expect(echoTimeLabel(0.75, 92, 8)).toBe('Dotted 1/16');
  });
});

describe('nativeEffects', () => {
  it('leaves everything off for a track with none', () => {
    const n = nativeEffects(undefined, 120, 4);
    expect([n.reverbOn, n.echoOn, n.eqOn, n.compOn]).toEqual([false, false, false, false]);
  });

  it('turns the settings into what the engine takes', () => {
    const n = nativeEffects(
      {
        reverb: { on: true, kind: 'cathedral', amount: 0.5, length: 5, wait: 0.02, tone: 0.5 },
        echo: { on: true, beats: 0.5, repeats: 0.5, amount: 1 },
        eq: { on: true, lowCut: true, bands: [{ kind: 'high', at: 6000, db: -1, width: 1 }] },
        compression: { on: true, amount: 1, attack: 'slow', release: 'short' },
        deEsser: { on: true, amount: 1, at: 4000 },
        gate: { on: true, below: -45 },
        distortion: { on: true, kind: 'lofi', amount: 0.25 },
        saturation: { on: true, amount: 0.5 },
        filter: { on: true, brightness: 0, resonance: 1, sweep: 0 },
        width: { on: true, amount: 1.5 },
        chorus: { on: true, amount: 0.5, beats: 4 },
        doubler: { on: false, amount: 0.25 },
        tremolo: { on: true, amount: 1, beats: 0.5 },
        phaser: { on: true, amount: 0.1, beats: 8 },
      },
      120,
      4,
    );
    expect(n).toMatchObject({ chorusOn: true, chorusAmount: 0.5, chorusRate: 0.5, doublerOn: false, doublerAmount: 0.25, tremoloOn: true, tremoloAmount: 1, tremoloRate: 4, phaserOn: true, phaserAmount: 0.1, phaserRate: 0.25 });
    expect(n).toMatchObject({ reverbMix: 30, reverbDecay: 5, reverbDecayHigh: 3, reverbFirstReflection: 0.025, reverbLastReflection: 0.125 });
    expect(n).toMatchObject({ echoTime: 0.25, echoFeedback: 40, echoMix: 50, eqOn: true, eqLowCut: true });
    expect(n.eqBands).toEqual([{ kind: 'high', frequency: 6000, gain: -1, bandwidth: 1 }]);
    expect(n).toMatchObject({ compOn: true, compThreshold: -30, compHeadroom: 4, compGain: 12, compAttack: 0.03, compRelease: 0.06, gateThreshold: -45, gateRatio: 20 });
    expect(n).toMatchObject({ deEssOn: true, deEssFrequency: 4000, deEssThreshold: -15, deEssRange: 10, deEssRatio: 4 });
    expect(n).toMatchObject({ distortionOn: true, distortionPreset: 'multiDecimated2', distortionMix: 25, filterOn: true, filterFrequency: 150, filterBandwidth: 0.1 });
    expect(n).toMatchObject({ widthOn: true, widthSides: 1.5 });
  });

  it('gives every distortion kind its own preset', () => {
    const presets = (['fuzz', 'lofi', 'radio', 'robot'] as const).map((kind) => nativeEffects({ ...DEFAULT_EFFECTS, distortion: { on: true, kind, amount: 1 } }, null, 4).distortionPreset);
    expect(new Set(presets).size).toBe(4);
  });

  it('opens the filter on a log scale and rings more as resonance goes up', () => {
    expect(filterFrequency(0)).toBe(FILTER_LOWEST);
    expect(filterFrequency(1)).toBeCloseTo(FILTER_HIGHEST);
    // Halfway is the geometric middle, about 1.3 kHz, not 6 kHz.
    expect(filterFrequency(0.5)).toBeCloseTo(Math.sqrt(FILTER_LOWEST * FILTER_HIGHEST));
    const at = (resonance: number) => nativeEffects({ ...DEFAULT_EFFECTS, filter: { on: true, brightness: 0.5, resonance, sweep: 0 } }, null, 4).filterBandwidth;
    expect(at(0)).toBe(2);
    expect(at(0.5)).toBeLessThan(at(0));
    expect(at(1)).toBeLessThan(at(0.5));
  });

  it('holds the filter still without a sweep', () => {
    const n = nativeEffects({ ...DEFAULT_EFFECTS, filter: { on: true, brightness: 0.5, resonance: 0.5, sweep: 0 } }, 120, 4);
    expect(n.filterSweepPeriod).toBe(0);
    expect(sweepFrequency(n, 3.7)).toBe(n.filterFrequency);
  });

  it('sweeps down three octaves and back once every so many bars, in time with the song', () => {
    const n = nativeEffects({ ...DEFAULT_EFFECTS, filter: { on: true, brightness: 0.8, resonance: 0.5, sweep: 2 } }, 120, 4);
    // Two bars of 4/4 at 120 BPM.
    expect(n.filterSweepPeriod).toBe(4);
    expect(n.filterSweepLow).toBe(Math.round(n.filterFrequency / 8));
    expect(sweepFrequency(n, 0)).toBeCloseTo(n.filterFrequency);
    expect(sweepFrequency(n, 2)).toBeCloseTo(n.filterSweepLow);
    expect(sweepFrequency(n, 4)).toBeCloseTo(n.filterFrequency);
    // A quarter of the way, it's at the geometric middle.
    expect(sweepFrequency(n, 1)).toBeCloseTo(Math.sqrt(n.filterFrequency * n.filterSweepLow));
    // Before the song starts (a count-in), it carries on the same way.
    expect(sweepFrequency(n, -2)).toBeCloseTo(n.filterSweepLow);
  });

  it('never sweeps below the lowest cutoff', () => {
    const n = nativeEffects({ ...DEFAULT_EFFECTS, filter: { on: true, brightness: 0.1, resonance: 0.5, sweep: 1 } }, 90, 3);
    expect(n.filterSweepLow).toBe(FILTER_LOWEST);
    expect(n.filterSweepPeriod).toBe(2);
    const still = nativeEffects({ ...DEFAULT_EFFECTS, filter: { on: true, brightness: 0, resonance: 0.5, sweep: 1 } }, 90, 3);
    expect(sweepFrequency(still, 0.5)).toBe(FILTER_LOWEST);
  });

  it('names a sweep in bars, or seconds without a tempo', () => {
    expect(sweepLabel(0, 120, 4)).toBe('Off');
    expect(sweepLabel(1, 120, 4)).toBe('1 bar');
    expect(sweepLabel(4, 92, 4)).toBe('4 bars');
    expect(sweepLabel(2, null, 4)).toBe('4 s');
    expect(sweepLabel(1, null, 3)).toBe('1.5 s');
  });

  it('names a cutoff in Hz or kHz', () => {
    expect(frequencyLabel(150)).toBe('150 Hz');
    expect(frequencyLabel(1342)).toBe('1.3 kHz');
    expect(frequencyLabel(12000)).toBe('12 kHz');
  });

  it('compresses harder, and makes up more level, as the amount goes up', () => {
    const at = (amount: number) => nativeEffects({ ...DEFAULT_EFFECTS, compression: { ...DEFAULT_EFFECTS.compression, on: true, amount } }, null, 4);
    expect(at(0.2).compThreshold).toBeGreaterThan(at(0.8).compThreshold);
    expect(at(0.2).compHeadroom).toBeGreaterThan(at(0.8).compHeadroom);
    expect(at(0.2).compGain).toBeLessThan(at(0.8).compGain);
  });
});

describe('compression settings', () => {
  const comp = (changes: object) => ({ ...DEFAULT_EFFECTS, compression: { ...DEFAULT_EFFECTS.compression, on: true, ...changes } });

  it('are set together by Amount until the owner sets them', () => {
    expect(compressionSettings({ amount: 0.5 })).toEqual({ threshold: -18, headroom: 8, makeup: 7.2, autoMakeup: 7.2 });
    expect(nativeEffects(comp({ amount: 0.5 }), null, 4)).toMatchObject({ compThreshold: -18, compHeadroom: 8, compGain: 7.2 });
  });

  it('use a threshold the owner set, with automatic makeup following it', () => {
    const n = nativeEffects(comp({ amount: 0.5, threshold: -30 }), null, 4);
    expect(n).toMatchObject({ compThreshold: -30, compHeadroom: 8, compGain: 12 });
  });

  it('use a makeup gain the owner set over the automatic one', () => {
    expect(nativeEffects(comp({ makeup: 3 }), null, 4).compGain).toBe(3);
    expect(nativeEffects(comp({ threshold: -10, makeup: 0 }), null, 4)).toMatchObject({ compThreshold: -10, compGain: 0 });
  });

  it('are read from a song file only when they are numbers, held to their range', () => {
    expect(parseEffects({ compression: { threshold: -90, makeup: 99 } }).compression).toMatchObject({ threshold: -40, makeup: 24 });
    const none = parseEffects({ compression: { threshold: 'low', makeup: null } }).compression;
    expect('threshold' in none).toBe(false);
    expect('makeup' in none).toBe(false);
    expect(parseEffects({}).compression).toEqual(DEFAULT_EFFECTS.compression);
  });

  it('are named in dB', () => {
    expect(thresholdLabel(-18.4)).toBe('−18 dB');
    expect(makeupLabel(7.2, false)).toBe('+7.2 dB');
    expect(makeupLabel(7.2, true)).toBe('Automatic (+7.2 dB)');
  });
});

describe('effects on a track', () => {
  it('says whether any is on', () => {
    expect(hasEffects(track())).toBe(false);
    expect(hasEffects(track(DEFAULT_EFFECTS))).toBe(false);
    expect(hasEffects(track({ ...DEFAULT_EFFECTS, eq: { ...DEFAULT_EFFECTS.eq, on: true } }))).toBe(true);
    expect(hasEffects(track({ ...DEFAULT_EFFECTS, filter: { ...DEFAULT_EFFECTS.filter, on: true } }))).toBe(true);
    expect(hasEffects(track({ ...DEFAULT_EFFECTS, distortion: { ...DEFAULT_EFFECTS.distortion, on: true } }))).toBe(true);
    expect(hasEffects(track({ ...DEFAULT_EFFECTS, gate: { ...DEFAULT_EFFECTS.gate, on: true } }))).toBe(true);
    expect(hasEffects(track({ ...DEFAULT_EFFECTS, deEsser: { ...DEFAULT_EFFECTS.deEsser, on: true } }))).toBe(true);
    expect(hasEffects({ ...track(), tune: { ...tuneStart('G'), on: true } })).toBe(true);
    expect(hasEffects({ ...track(), tune: { ...tuneStart('G'), on: false } })).toBe(false);
  });

  it('rings on for the reverb\'s tail, or until the echoes die away', () => {
    const room = reverbSpaceOf('room');
    expect(effectsTail(track(), 1, 120, room, DEFAULT_SONG_ECHO)).toBe(0);
    expect(effectsTail(track({ ...DEFAULT_EFFECTS, reverb: { on: true, amount: 0.3, ...reverbSpaceOf('cathedral') } }), 1, 120, room, DEFAULT_SONG_ECHO)).toBeCloseTo(5.02);
    // Feedback 0.4: 8 repeats to a thousandth, a quarter second apart.
    expect(effectsTail(track({ ...DEFAULT_EFFECTS, echo: { on: true, beats: 0.5, repeats: 0.5, amount: 0.3 } }), 1, 120, room, DEFAULT_SONG_ECHO)).toBe(2);
    expect(effectsTail(track({ ...DEFAULT_EFFECTS, reverb: { on: true, amount: 0.3, ...reverbSpaceOf('hall') } }), 0, 120, room, DEFAULT_SONG_ECHO)).toBe(0);
  });

  it("rings on for the song reverb's tail when the track sends to it", () => {
    const hall = reverbSpaceOf('hall');
    expect(effectsTail({ ...track(), songReverbSend: 0.3 }, 1, 120, hall, DEFAULT_SONG_ECHO)).toBeCloseTo(2.42);
    expect(effectsTail({ ...track(), songReverbSend: 0.3 }, 0, 120, hall, DEFAULT_SONG_ECHO)).toBe(0);
    expect(effectsTail(track(), 1, 120, hall, DEFAULT_SONG_ECHO)).toBe(0);
  });

  it("rings on for the song echo's repeats when the track sends to it", () => {
    const hall = reverbSpaceOf('hall');
    // Feedback 0.4 (repeats 0.5): 8 repeats to a thousandth, a quarter second apart at 120 BPM.
    const echo = { beats: 0.5, repeats: 0.5, tone: 0.5 };
    expect(effectsTail({ ...track(), songEchoSend: 0.3 }, 1, 120, hall, echo)).toBe(2);
    expect(effectsTail({ ...track(), songEchoSend: 0.3 }, 0, 120, hall, echo)).toBe(0);
    expect(effectsTail(track(), 1, 120, hall, echo)).toBe(0);
  });
});
