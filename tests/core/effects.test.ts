import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { DEFAULT_SONG_ECHO } from '../../src/core/songEcho';
import { describe, expect, it } from 'vitest';
import { cycleAt } from '../../src/core/modulation';
import { tuneStart } from '../../src/core/tune';
import {
  autoMakeup,
  compressionReadout,
  repeatsReadout,
  strengthReadout,
  toneReadout,
  compressionMakeup,
  compressionSummary,
  compressionThreshold,
  makeupLabel,
  thresholdLabel,
  withCompressionAmount,
  DEFAULT_EFFECTS,
  DISTORTION_GROUPS,
  DISTORTION_KINDS,
  DISTORTION_LABEL,
  distortionGroupOf,
  FILTER_HIGHEST,
  FILTER_LOWEST,
  echoTime,
  echoTimeLabel,
  effectsTail,
  GATE_ATTACK,
  GATE_RELEASE,
  DISTORTION_ECHO_TAIL,
  reverbTail,
  filterFrequency,
  frequencyLabel,
  hasEffects,
  nativeEffects,
  parseEffects,
  sweepFrequency,
  cycleTime,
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
  it('reads a song saved before EQ bands could be switched off with every band on', () => {
    const saved = JSON.parse('{"eq":{"on":true,"lowCut":false,"bands":[{"kind":"bell","at":420,"db":-6,"width":0.25}]}}');
    expect(parseEffects(saved).eq.bands).toEqual([{ kind: 'bell', on: true, at: 420, db: -6, width: 0.25 }]);
  });
  it('plays, shares and merges only the bands that are on, since all of them use nativeEffects', () => {
    const eq = { on: true, lowCut: false, bands: [{ kind: 'bell' as const, on: false, at: 420, db: -6, width: 0.25 }, { kind: 'bell' as const, on: true, at: 900, db: -3, width: 1 }] };
    expect(nativeEffects({ ...DEFAULT_EFFECTS, eq }, null, 4, 0).eqBands).toEqual([{ kind: 'bell', frequency: 900, gain: -3, bandwidth: 1 }]);
  });
  it('reads back what was written', () => {
    const fx: TrackEffects = {
      reverb: { on: true, kind: 'plate', amount: 0.4, length: 3.2, wait: 0.05, tone: 0.9 },
      echo: { on: true, beats: 1, repeats: 0.5, amount: 0.2 },
      eq: { on: true, lowCut: false, bands: [{ kind: 'low', on: true, at: 150, db: -3, width: 1 }, { kind: 'bell', on: true, at: 420, db: -6, width: 0.25 }] },
      compression: { on: true, amount: 0.8, attack: 'slow', release: 'long' },
      deEsser: { on: true, amount: 0.3, at: 8000 },
      gate: { on: true, below: -42 },
      distortion: { on: true, kind: 'robot', amount: 0.7 },
      saturation: { on: true, amount: 0.6 },
      bitcrusher: { on: true, crush: 0.7, rate: 0.4, amount: 0.8 },
      transientShaper: { on: true, attack: 0.6, sustain: -0.4 },
      autoWah: { on: true, sensitivity: 0.3, resonance: 0.7, direction: 'down', amount: 0.9 },
      filter: { on: true, brightness: 0.2, resonance: 0.9, sweep: 2 },
      width: { on: true, amount: 0.6 },
      chorus: { on: true, amount: 0.4, speed: 'twoBars' },
      doubler: { on: true, amount: 0.7, spread: false },
      tremolo: { on: true, amount: 0.9, beats: 0.25, choppy: true },
      phaser: { on: true, amount: 0.3, bars: 8 },
    };
    expect(parseEffects(JSON.parse(JSON.stringify(fx)))).toEqual(fx);
    const byHand = { ...fx, compression: { ...fx.compression, threshold: -24, makeup: 6 } };
    expect(parseEffects(JSON.parse(JSON.stringify(byHand)))).toEqual(byHand);
  });

  it('fills in what is missing or out of range with the defaults', () => {
    const fx = parseEffects({ reverb: { on: true, kind: 'spring', amount: 4 }, echo: { beats: 3 }, eq: { bands: [{ kind: 'bell', on: true, at: 9, db: -40, width: 9 }] } });
    expect(fx.reverb).toEqual({ on: true, amount: 1, ...reverbSpaceOf('room') });
    expect(fx.echo.beats).toBe(DEFAULT_EFFECTS.echo.beats);
    expect(fx.eq.bands).toEqual([{ kind: 'bell', on: true, at: 20, db: -18, width: 3 }]);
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
    expect([0, 0.5, 1].map(toneReadout)).toEqual(['Darker, 0%', 'Natural, 50%', 'Brighter, 100%']);
    expect([0.1, 0.5, 0.9].map(strengthReadout)).toEqual(['Gentle, 10%', 'Medium, 50%', 'Strong, 90%']);
  });
});

describe('gate', () => {
  it('is its own step, on without the compressor', () => {
    const n = nativeEffects({ ...DEFAULT_EFFECTS, gate: { on: true, below: -40 } }, null, 4, 0);
    expect(n).toMatchObject({ gateOn: true, compOn: false, gateThreshold: -40, gateRatio: 20 });
  });

  it('is off with the compressor on, and both off to start', () => {
    expect(nativeEffects({ ...DEFAULT_EFFECTS, compression: { ...DEFAULT_EFFECTS.compression, on: true } }, null, 4, 0)).toMatchObject({ gateOn: false, compOn: true });
    expect(nativeEffects(undefined, null, 4, 0)).toMatchObject({ gateOn: false, compOn: false });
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
    const n = nativeEffects(undefined, 120, 4, 0);
    expect([n.reverbOn, n.echoOn, n.eqOn, n.compOn]).toEqual([false, false, false, false]);
  });

  it('turns the settings into what the engine takes', () => {
    const n = nativeEffects(
      {
        reverb: { on: true, kind: 'cathedral', amount: 0.5, length: 5, wait: 0.02, tone: 0.5 },
        echo: { on: true, beats: 0.5, repeats: 0.5, amount: 1 },
        eq: { on: true, lowCut: true, bands: [{ kind: 'high', on: true, at: 6000, db: -1, width: 1 }] },
        compression: { on: true, amount: 1, attack: 'slow', release: 'short' },
        deEsser: { on: true, amount: 1, at: 4000 },
        gate: { on: true, below: -45 },
        distortion: { on: true, kind: 'lofi', amount: 0.25 },
        saturation: { on: true, amount: 0.5 },
        bitcrusher: { on: false, crush: 0.5, rate: 0.25, amount: 0.6 },
        transientShaper: { on: false, attack: 0.5, sustain: 0 },
        autoWah: { on: false, sensitivity: 0.5, resonance: 0.5, direction: 'up', amount: 0.8 },
        filter: { on: true, brightness: 0, resonance: 1, sweep: 0 },
        width: { on: true, amount: 1.5 },
        chorus: { on: true, amount: 0.4, speed: 'bar' },
        doubler: { on: true, amount: 0.7, spread: false },
        tremolo: { on: true, amount: 0.9, beats: 0.5, choppy: true },
        phaser: { on: true, amount: 0.3, bars: 4 },
      },
      120,
      4,
      1.5,
    );
    // The cycles that keep time with the song count from bar 1.
    expect(n.cycleStart).toBe(1.5);
    expect(n).toMatchObject({ chorusOn: true, chorusAmount: 0.4, chorusPeriod: 2, doublerOn: true, doublerAmount: 0.7, doublerSpread: false });
    expect(n).toMatchObject({ tremoloOn: true, tremoloAmount: 0.9, tremoloPeriod: 0.25, tremoloChoppy: true, phaserOn: true, phaserAmount: 0.3, phaserPeriod: 8 });
    expect(n).toMatchObject({ reverbMix: 30, reverbDecay: 5, reverbDecayHigh: 3, reverbFirstReflection: 0.025, reverbLastReflection: 0.125 });
    expect(n).toMatchObject({ echoTime: 0.25, echoFeedback: 40, echoMix: 50, eqOn: true, eqLowCut: true });
    expect(n.eqBands).toEqual([{ kind: 'high', frequency: 6000, gain: -1, bandwidth: 1 }]);
    expect(n).toMatchObject({ compOn: true, compThreshold: -30, compHeadroom: 4, compGain: 12, compAttack: 0.03, compRelease: 0.06, gateThreshold: -45, gateRatio: 20 });
    // The gate keeps its own quick opening and release, whatever compression's Attack is set to.
    expect(n).toMatchObject({ gateAttack: GATE_ATTACK, gateRelease: GATE_RELEASE });
    expect(GATE_ATTACK).toBeLessThan(n.compAttack);
    expect(n).toMatchObject({ deEssOn: true, deEssFrequency: 4000, deEssThreshold: -15, deEssRange: 10, deEssRatio: 4 });
    expect(n).toMatchObject({ distortionOn: true, distortionPreset: 'multiDecimated2', distortionMix: 25, filterOn: true, filterFrequency: 150, filterBandwidth: 0.1 });
    expect(n).toMatchObject({ widthOn: true, widthSides: 1.5 });
  });

  it("gives every distortion sound its own of Apple's 22 presets", () => {
    const presets = DISTORTION_KINDS.map((kind) => nativeEffects({ ...DEFAULT_EFFECTS, distortion: { on: true, kind, amount: 1 } }, null, 4, 0).distortionPreset);
    expect(new Set(presets).size).toBe(22);
    // Songs saved with the first four sounds keep them.
    const kept = (['fuzz', 'lofi', 'radio', 'robot'] as const).map((kind) => nativeEffects({ ...DEFAULT_EFFECTS, distortion: { on: true, kind, amount: 1 } }, null, 4, 0).distortionPreset);
    expect(kept).toEqual(['multiDistortedSquared', 'multiDecimated2', 'speechRadioTower', 'speechAlienChatter']);
  });

  it('lists every distortion sound under exactly one kind, with a label', () => {
    expect(new Set(DISTORTION_KINDS).size).toBe(DISTORTION_KINDS.length);
    expect(Object.keys(DISTORTION_LABEL).sort()).toEqual([...DISTORTION_KINDS].sort());
    for (const g of DISTORTION_GROUPS) for (const k of g.kinds) expect(distortionGroupOf(k)).toBe(g.group);
    expect(distortionGroupOf('radio')).toBe('voice');
    expect(parseEffects({ distortion: { on: true, kind: 'goldenPi', amount: 0.5 } }).distortion.kind).toBe('goldenPi');
  });

  it('has a case in the Swift for every distortion preset it sends', () => {
    // A name the Swift doesn't know plays as Fuzz, with no error.
    const swift = readFileSync(join(__dirname, '../../modules/song-audio/ios/SongAudioModule.swift'), 'utf8');
    for (const kind of DISTORTION_KINDS) {
      const preset = nativeEffects({ ...DEFAULT_EFFECTS, distortion: { on: true, kind, amount: 1 } }, null, 4, 0).distortionPreset;
      expect(swift).toContain(`case "${preset}": return .${preset}`);
    }
  });

  it('opens the filter on a log scale and rings more as resonance goes up', () => {
    expect(filterFrequency(0)).toBe(FILTER_LOWEST);
    expect(filterFrequency(1)).toBeCloseTo(FILTER_HIGHEST);
    // Halfway is the geometric middle, about 1.3 kHz, not 6 kHz.
    expect(filterFrequency(0.5)).toBeCloseTo(Math.sqrt(FILTER_LOWEST * FILTER_HIGHEST));
    const at = (resonance: number) => nativeEffects({ ...DEFAULT_EFFECTS, filter: { on: true, brightness: 0.5, resonance, sweep: 0 } }, null, 4, 0).filterBandwidth;
    expect(at(0)).toBe(2);
    expect(at(0.5)).toBeLessThan(at(0));
    expect(at(1)).toBeLessThan(at(0.5));
  });

  it('holds the filter still without a sweep', () => {
    const n = nativeEffects({ ...DEFAULT_EFFECTS, filter: { on: true, brightness: 0.5, resonance: 0.5, sweep: 0 } }, 120, 4, 0);
    expect(n.filterSweepPeriod).toBe(0);
    expect(sweepFrequency(n, 3.7)).toBe(n.filterFrequency);
  });

  it('sweeps down three octaves and back once every so many bars, in time with the song', () => {
    const n = nativeEffects({ ...DEFAULT_EFFECTS, filter: { on: true, brightness: 0.8, resonance: 0.5, sweep: 2 } }, 120, 4, 0);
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

  it('starts its sweep, and the moving effects their cycles, on bar 1 rather than the song start', () => {
    // Bar 1 at 1.5 s, after a pickup: the sweep is open there and every two bars on, at the bottom halfway.
    const n = nativeEffects({ ...DEFAULT_EFFECTS, filter: { on: true, brightness: 0.8, resonance: 0.5, sweep: 2 }, tremolo: { on: true, amount: 1, beats: 1, choppy: false } }, 120, 4, 1.5);
    expect(sweepFrequency(n, 1.5)).toBeCloseTo(n.filterFrequency);
    expect(sweepFrequency(n, 3.5)).toBeCloseTo(n.filterSweepLow);
    expect(sweepFrequency(n, 5.5)).toBeCloseTo(n.filterFrequency);
    // The moving effects are handed the song time from bar 1, so a tremolo's cycle starts on its downbeat.
    expect(cycleTime(n, 1.5)).toBe(0);
    expect(cycleAt(cycleTime(n, 1.5), n.tremoloPeriod)).toBeCloseTo(0);
    expect(cycleAt(cycleTime(n, 1.75), n.tremoloPeriod)).toBeCloseTo(1);
  });

  it("counts the engine's sweep and moving effects from bar 1 as here (SongAudioModule.swift's `TrackChain`)", () => {
    const swift = readFileSync(join(__dirname, '../../modules/song-audio/ios/SongAudioModule.swift'), 'utf8');
    expect(swift).toContain('@Field var cycleStart: Double = 0');
    expect(swift).toContain('cos(2 * Double.pi * (t - cycleStart) / sweepPeriod)');
    expect(swift).toContain('ModulationUnit.setTime(unit, t - cycleStart)');
  });

  it('never sweeps below the lowest cutoff', () => {
    const n = nativeEffects({ ...DEFAULT_EFFECTS, filter: { on: true, brightness: 0.1, resonance: 0.5, sweep: 1 } }, 90, 3, 0);
    expect(n.filterSweepLow).toBe(FILTER_LOWEST);
    expect(n.filterSweepPeriod).toBe(2);
    const still = nativeEffects({ ...DEFAULT_EFFECTS, filter: { on: true, brightness: 0, resonance: 0.5, sweep: 1 } }, 90, 3, 0);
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
    const at = (amount: number) => nativeEffects({ ...DEFAULT_EFFECTS, compression: { ...DEFAULT_EFFECTS.compression, on: true, amount } }, null, 4, 0);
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
    expect(hasEffects(track({ ...DEFAULT_EFFECTS, gate: { ...DEFAULT_EFFECTS.gate, on: true } }))).toBe(true);
    expect(hasEffects(track({ ...DEFAULT_EFFECTS, deEsser: { ...DEFAULT_EFFECTS.deEsser, on: true } }))).toBe(true);
    expect(hasEffects({ ...track(), tune: { ...tuneStart('G'), on: true } })).toBe(true);
    expect(hasEffects({ ...track(), tune: { ...tuneStart('G'), on: false } })).toBe(false);
  });

  it('rings on for the reverb\'s tail, or until the echoes die away', () => {
    const room = { on: true, ...reverbSpaceOf('room') };
    expect(effectsTail(track(), 1, 120, room, DEFAULT_SONG_ECHO)).toBe(0);
    expect(effectsTail(track({ ...DEFAULT_EFFECTS, reverb: { on: true, amount: 0.3, ...reverbSpaceOf('cathedral') } }), 1, 120, room, DEFAULT_SONG_ECHO)).toBeCloseTo(5.02);
    // Feedback 0.4: 8 repeats to a thousandth, a quarter second apart.
    expect(effectsTail(track({ ...DEFAULT_EFFECTS, echo: { on: true, beats: 0.5, repeats: 0.5, amount: 0.3 } }), 1, 120, room, DEFAULT_SONG_ECHO)).toBe(2);
    expect(effectsTail(track({ ...DEFAULT_EFFECTS, reverb: { on: true, amount: 0.3, ...reverbSpaceOf('hall') } }), 0, 120, room, DEFAULT_SONG_ECHO)).toBe(0);
  });

  it("rings on for the song reverb's tail when the track sends to it", () => {
    const hall = { on: true, ...reverbSpaceOf('hall') };
    expect(effectsTail({ ...track(), songReverbSend: 0.3 }, 1, 120, hall, DEFAULT_SONG_ECHO)).toBeCloseTo(2.42);
    expect(effectsTail({ ...track(), songReverbSend: 0.3 }, 0, 120, hall, DEFAULT_SONG_ECHO)).toBe(0);
    expect(effectsTail(track(), 1, 120, hall, DEFAULT_SONG_ECHO)).toBe(0);
  });

  it("rings on for the song echo's repeats when the track sends to it", () => {
    const hall = { on: true, ...reverbSpaceOf('hall') };
    // Feedback 0.4 (repeats 0.5): 8 repeats to a thousandth, a quarter second apart at 120 BPM.
    const echo = { on: true, beats: 0.5, repeats: 0.5, tone: 0.5 };
    expect(effectsTail({ ...track(), songEchoSend: 0.3 }, 1, 120, hall, echo)).toBe(2);
    expect(effectsTail({ ...track(), songEchoSend: 0.3 }, 0, 120, hall, echo)).toBe(0);
    expect(effectsTail(track(), 1, 120, hall, echo)).toBe(0);
  });

  it('adds up the tails of effects that ring one through the next', () => {
    const room = { on: true, ...reverbSpaceOf('room') };
    const echo = { on: true, beats: 0.5, repeats: 0.5, amount: 0.3 };
    const cathedral = { on: true, amount: 0.3, ...reverbSpaceOf('cathedral') };
    // The echo's 2 s go into the cathedral's 5.02 s.
    expect(effectsTail(track({ ...DEFAULT_EFFECTS, echo, reverb: cathedral }), 1, 120, room, DEFAULT_SONG_ECHO)).toBeCloseTo(7.02);
    // And the song reverb takes what comes out of them.
    expect(effectsTail({ ...track({ ...DEFAULT_EFFECTS, echo }), songReverbSend: 0.3 }, 1, 120, room, DEFAULT_SONG_ECHO)).toBeCloseTo(2 + reverbTail(room));
  });

  it('rings on for a distortion sound that echoes, and not for one that does not', () => {
    const room = { on: true, ...reverbSpaceOf('room') };
    expect(effectsTail(track({ ...DEFAULT_EFFECTS, distortion: { on: true, kind: 'echo1', amount: 0.5 } }), 1, 120, room, DEFAULT_SONG_ECHO)).toBe(DISTORTION_ECHO_TAIL);
    expect(effectsTail(track({ ...DEFAULT_EFFECTS, distortion: { on: true, kind: 'tightEcho2', amount: 0.5 } }), 1, 120, room, DEFAULT_SONG_ECHO)).toBe(DISTORTION_ECHO_TAIL);
    expect(effectsTail(track({ ...DEFAULT_EFFECTS, distortion: { on: true, kind: 'fuzz', amount: 0.5 } }), 1, 120, room, DEFAULT_SONG_ECHO)).toBe(0);
    expect(effectsTail(track({ ...DEFAULT_EFFECTS, distortion: { on: false, kind: 'echo1', amount: 0.5 } }), 1, 120, room, DEFAULT_SONG_ECHO)).toBe(0);
  });

  it('has no song reverb or song echo tail while they are turned off', () => {
    const hall = { on: false, ...reverbSpaceOf('hall') };
    const echo = { on: false, beats: 0.5, repeats: 0.5, tone: 0.5 };
    expect(effectsTail({ ...track(), songReverbSend: 0.3, songEchoSend: 0.3 }, 1, 120, hall, echo)).toBe(0);
    expect(effectsTail({ ...track(), songReverbSend: 0.3 }, 1, 120, { ...hall, on: true }, echo)).toBeCloseTo(2.42);
  });
});

describe('echo repeats', () => {
  it('says the feedback beside the word', () => {
    expect(repeatsReadout(0)).toBe('One, 0% feedback');
    expect(repeatsReadout(0.3)).toBe('A few, 24% feedback');
    expect(repeatsReadout(1)).toBe('Many, 80% feedback');
  });
});

describe('compression set by hand', () => {
  const c = DEFAULT_EFFECTS.compression;

  it("says how strong Amount is and where it starts, a hand's start until Amount moves", () => {
    expect(compressionReadout(c, c.amount)).toBe('Medium, starts at −18 dB');
    expect(compressionReadout({ ...c, threshold: -30 }, c.amount)).toBe('Medium, starts at −30 dB');
    expect(compressionReadout({ ...c, threshold: -30 }, 0.9)).toBe(`Strong, starts at ${thresholdLabel(compressionThreshold({ amount: 0.9 }))}`);
  });

  it('starts and turns back up where Amount puts it, until a hand sets either', () => {
    expect(compressionThreshold(c)).toBe(-18);
    expect(compressionMakeup(c)).toBe(autoMakeup(-18));
    expect(compressionThreshold({ ...c, threshold: -30 })).toBe(-30);
    // Turned back up by what it took off, from where a hand set it to start.
    expect(compressionMakeup({ ...c, threshold: -30 })).toBe(12);
    expect(compressionMakeup({ ...c, threshold: -30, makeup: 3 })).toBe(3);
  });

  it('gives the engine what was set by hand', () => {
    const n = nativeEffects({ ...DEFAULT_EFFECTS, compression: { ...c, on: true, threshold: -24, makeup: 2.5 } }, 120, 4, 0);
    expect(n).toMatchObject({ compOn: true, compThreshold: -24, compGain: 2.5, compHeadroom: 8 });
  });

  it('moving Amount takes out what a hand set', () => {
    const moved = withCompressionAmount({ ...c, threshold: -24, makeup: 2.5 }, 0.8);
    expect(moved).toEqual({ ...c, amount: 0.8 });
    expect('threshold' in moved || 'makeup' in moved).toBe(false);
  });

  it('reads a hand setting back only when the file has one, within range', () => {
    expect(parseEffects({ compression: { on: true } }).compression).not.toHaveProperty('threshold');
    expect(parseEffects({ compression: { threshold: -90, makeup: 50 } }).compression).toMatchObject({ threshold: -40, makeup: 20 });
  });

  it('says what each setting is and who set it', () => {
    expect(thresholdLabel(-24)).toBe('−24 dB');
    expect(makeupLabel(5.06)).toBe('+5.1 dB');
    expect(makeupLabel(0)).toBe('0 dB');
    expect(compressionSummary(c)).toBe('Starts at −18 dB, set by Amount. Turned back up by what it took off. Attack: Medium. Release: Medium.');
    expect(compressionSummary({ ...c, threshold: -24, makeup: 3 })).toBe('Starts at −24 dB, set by hand. Turned back up by +3.0 dB, set by hand. Attack: Medium. Release: Medium.');
  });
});

describe('the moving effects', () => {
  it('are off and count as effects once on', () => {
    for (const k of ['chorus', 'doubler', 'tremolo', 'phaser'] as const) {
      expect(DEFAULT_EFFECTS[k].on).toBe(false);
      expect(hasEffects(track({ ...DEFAULT_EFFECTS, [k]: { ...DEFAULT_EFFECTS[k], on: true } }))).toBe(true);
    }
    expect(hasEffects(track(DEFAULT_EFFECTS))).toBe(false);
  });

  it('keep their pace at 120 BPM without a tempo, and follow the bar', () => {
    const n = nativeEffects(DEFAULT_EFFECTS, null, 3, 0);
    expect(n.chorusPeriod).toBe(1.5);
    expect(n.tremoloPeriod).toBe(0.25);
    expect(n.phaserPeriod).toBe(3);
  });

  it('read back what is out of range as the defaults', () => {
    const fx = parseEffects({ chorus: { on: true, speed: 'fast', amount: 3 }, tremolo: { beats: 3, choppy: 'yes' }, phaser: { bars: 5 }, doubler: { spread: 1 } });
    expect(fx.chorus).toEqual({ on: true, amount: 1, speed: DEFAULT_EFFECTS.chorus.speed });
    expect(fx.tremolo).toEqual({ ...DEFAULT_EFFECTS.tremolo });
    expect(fx.phaser.bars).toBe(DEFAULT_EFFECTS.phaser.bars);
    expect(fx.doubler.spread).toBe(DEFAULT_EFFECTS.doubler.spread);
  });
});

describe("the engine's gate", () => {
  it('opens and closes at its own times, not the compressor\'s', () => {
    const swift = readFileSync(join(__dirname, '../../modules/song-audio/ios/SongAudioModule.swift'), 'utf8');
    expect(swift).toMatch(/put\(gate, 4, [^\n]*m\.gateAttack/);
    expect(swift).toMatch(/put\(gate, 5, [^\n]*m\.gateRelease/);
    expect(swift).not.toMatch(/put\(gate, [45], [^\n]*m\.comp/);
  });
});
