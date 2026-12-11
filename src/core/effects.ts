import type { DistortionKind, ReverbKind, Track, TrackEffects } from './types';

/**
 * A track's effects: reverb, echo, EQ, compression, distortion and a filter, applied to everything on the track as it plays
 * (and in Share mix, and in the headphones while recording onto it). They change nothing in the
 * recordings, so they can be turned off or changed at any time.
 *
 * What a setting means is decided here: `nativeEffects` turns a track's settings into the numbers the
 * engine's built-in effects take (modules/song-audio), which only applies them.
 */

export const REVERB_KINDS: readonly ReverbKind[] = ['room', 'hall', 'plate', 'cathedral'];

export const REVERB_LABEL: Record<ReverbKind, string> = { room: 'Room', hall: 'Hall', plate: 'Plate', cathedral: 'Cathedral' };

export const DISTORTION_KINDS: readonly DistortionKind[] = ['fuzz', 'lofi', 'radio', 'robot'];

export const DISTORTION_LABEL: Record<DistortionKind, string> = { fuzz: 'Fuzz', lofi: 'Lo-fi', radio: 'Radio', robot: 'Robot' };

/** Sweep lengths offered, in bars; 0 holds the filter still. */
export const SWEEP_BARS: readonly number[] = [0, 1, 2, 4];

/** Echo times offered, in beats: an eighth note, a dotted eighth, a quarter note, a half note. */
export const ECHO_BEATS: readonly number[] = [0.5, 0.75, 1, 2];

/** The tempo an echo's time is worked out at when the song has none. */
export const ECHO_FALLBACK_BPM = 120;

/** Most the engine's echo can wait before repeating, in seconds. */
export const ECHO_MAX_TIME = 2;

/** How far bass and treble go either way, in dB. */
export const EQ_RANGE = 12;

/** Every effect off, each set to where it starts when turned on. */
export const DEFAULT_EFFECTS: TrackEffects = {
  reverb: { on: false, kind: 'room', amount: 0.3 },
  echo: { on: false, beats: 0.75, repeats: 0.3, amount: 0.25 },
  eq: { on: false, bass: 0, treble: 0, lowCut: true },
  compression: { on: false, amount: 0.5 },
  distortion: { on: false, kind: 'fuzz', amount: 0.5 },
  filter: { on: false, brightness: 0.5, resonance: 0.4, sweep: 0 },
};

const unit = (v: unknown, fallback: number) => (typeof v === 'number' && Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : fallback);
const flag = (v: unknown, fallback: boolean) => (typeof v === 'boolean' ? v : fallback);
const obj = (v: unknown): Record<string, unknown> => (v && typeof v === 'object' ? (v as Record<string, unknown>) : {});

/** A track's effects as read from a song file: anything missing or out of range is the default. */
export function parseEffects(raw: unknown): TrackEffects {
  const r = obj(raw);
  const reverb = obj(r.reverb);
  const echo = obj(r.echo);
  const eq = obj(r.eq);
  const comp = obj(r.compression);
  const dist = obj(r.distortion);
  const filter = obj(r.filter);
  const d = DEFAULT_EFFECTS;
  const db = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? Math.min(EQ_RANGE, Math.max(-EQ_RANGE, v)) : 0);
  return {
    reverb: {
      on: flag(reverb.on, false),
      kind: REVERB_KINDS.includes(reverb.kind as ReverbKind) ? (reverb.kind as ReverbKind) : d.reverb.kind,
      amount: unit(reverb.amount, d.reverb.amount),
    },
    echo: {
      on: flag(echo.on, false),
      beats: ECHO_BEATS.includes(echo.beats as number) ? (echo.beats as number) : d.echo.beats,
      repeats: unit(echo.repeats, d.echo.repeats),
      amount: unit(echo.amount, d.echo.amount),
    },
    eq: { on: flag(eq.on, false), bass: db(eq.bass), treble: db(eq.treble), lowCut: flag(eq.lowCut, d.eq.lowCut) },
    compression: { on: flag(comp.on, false), amount: unit(comp.amount, d.compression.amount) },
    distortion: {
      on: flag(dist.on, false),
      kind: DISTORTION_KINDS.includes(dist.kind as DistortionKind) ? (dist.kind as DistortionKind) : d.distortion.kind,
      amount: unit(dist.amount, d.distortion.amount),
    },
    filter: {
      on: flag(filter.on, false),
      brightness: unit(filter.brightness, d.filter.brightness),
      resonance: unit(filter.resonance, d.filter.resonance),
      sweep: SWEEP_BARS.includes(filter.sweep as number) ? (filter.sweep as number) : d.filter.sweep,
    },
  };
}

/** The track's effects, or every one off when it has none. */
export function effectsOf(track: Track): TrackEffects {
  return track.effects ?? DEFAULT_EFFECTS;
}

/** Whether any effect is on for the track. */
export function hasEffects(track: Track): boolean {
  const e = effectsOf(track);
  return e.reverb.on || e.echo.on || e.eq.on || e.compression.on || e.distortion.on || e.filter.on;
}

/** Seconds between echoes: `beats` at the song's tempo (or 120 BPM without one), at most 2 seconds. */
export function echoTime(beats: number, bpm: number | null): number {
  return Math.min(ECHO_MAX_TIME, (beats * 60) / (bpm && bpm > 0 ? bpm : ECHO_FALLBACK_BPM));
}

/**
 * What an echo time is called: the note with a tempo ("Dotted 1/8"), else its seconds ("0.38 s"). In 6
 * beats a bar the beat the metronome clicks is an eighth note (6/8), so every note is half as long.
 */
export function echoTimeLabel(beats: number, bpm: number | null, beatsPerBar: number): string {
  if (bpm && bpm > 0) {
    // Short, to fit four across a phone.
    const names: Record<number, string> =
      beatsPerBar === 6 ? { 0.5: '1/16', 0.75: 'Dotted 1/16', 1: '1/8', 2: '1/4' } : { 0.5: '1/8', 0.75: 'Dotted 1/8', 1: '1/4', 2: '1/2' };
    return names[beats] ?? `${beats} beats`;
  }
  return `${echoTime(beats, null).toFixed(2).replace(/0$/, '')} s`;
}

/**
 * The numbers modules/song-audio applies to one track's effects, beside its level and pan. Each effect
 * is bypassed unless its `...On` is true. Units are what Apple's effects take: the dry/wet mixes and
 * echo feedback are percentages, EQ and compression levels are dB, times are seconds.
 */
export interface NativeEffects {
  reverbOn: boolean;
  /** One of `AVAudioUnitReverbPreset`'s names. */
  reverbPreset: 'mediumRoom' | 'largeHall' | 'plate' | 'cathedral';
  reverbMix: number;
  echoOn: boolean;
  echoTime: number;
  echoFeedback: number;
  echoMix: number;
  /** Echoes lose their top end, as a real one does, so they sit behind the voice rather than on it. */
  echoLowPass: number;
  eqOn: boolean;
  eqBass: number;
  eqTreble: number;
  /** Cuts rumble and handling noise below about 80 Hz. */
  eqLowCut: boolean;
  compOn: boolean;
  compThreshold: number;
  compHeadroom: number;
  compGain: number;
  distortionOn: boolean;
  /** One of `AVAudioUnitDistortionPreset`'s names. */
  distortionPreset: 'multiDistortedSquared' | 'multiDecimated2' | 'speechRadioTower' | 'speechAlienChatter';
  distortionMix: number;
  filterOn: boolean;
  /** Where the low-pass filter starts cutting, in Hz. */
  filterFrequency: number;
  /** How wide the filter's peak at the cutoff is, in octaves: narrower rings more. */
  filterBandwidth: number;
  /**
   * Seconds for one sweep of the filter, down and back up; 0 holds it at `filterFrequency`. While
   * sweeping, the cutoff at each moment is `sweepFrequency`, which the engine works out the same way.
   */
  filterSweepPeriod: number;
  /** The bottom of the sweep, in Hz; `filterFrequency` is the top. */
  filterSweepLow: number;
}

const PRESET: Record<ReverbKind, NativeEffects['reverbPreset']> = { room: 'mediumRoom', hall: 'largeHall', plate: 'plate', cathedral: 'cathedral' };

/**
 * Apple's distortion presets for each kind: squared waveshaping for fuzz, a decimator (fewer samples
 * and bits) for lo-fi, a band-limited, crackly radio, and a ring modulator for the robot.
 */
const DISTORTION_PRESET: Record<DistortionKind, NativeEffects['distortionPreset']> = {
  fuzz: 'multiDistortedSquared',
  lofi: 'multiDecimated2',
  radio: 'speechRadioTower',
  robot: 'speechAlienChatter',
};

/** The filter's cutoff at no brightness and at full, in Hz: it sweeps between them on a log scale, the way it's heard. */
export const FILTER_LOWEST = 150;
export const FILTER_HIGHEST = 12000;
/** The filter's bandwidth at no resonance (a gentle slope) and at full (a sharp, ringing peak), in octaves. */
const FILTER_WIDEST = 2;
const FILTER_NARROWEST = 0.1;

/** The filter's cutoff for a brightness from 0 to 1, in Hz. */
export function filterFrequency(brightness: number): number {
  return FILTER_LOWEST * Math.pow(FILTER_HIGHEST / FILTER_LOWEST, Math.min(1, Math.max(0, brightness)));
}

/** How far a sweep goes down from the brightness, in octaves (no lower than `FILTER_LOWEST`). */
export const SWEEP_DEPTH = 3;

/** Seconds a sweep of `bars` takes at the song's tempo, or at 120 BPM without one. */
export function sweepPeriod(bars: number, bpm: number | null, beatsPerBar: number): number {
  return (bars * Math.max(1, beatsPerBar) * 60) / (bpm && bpm > 0 ? bpm : ECHO_FALLBACK_BPM);
}

/** What a sweep length is called: bars with a tempo ("2 bars"), else its seconds ("4 s"); "Off" for none. */
export function sweepLabel(bars: number, bpm: number | null, beatsPerBar: number): string {
  if (bars <= 0) return 'Off';
  if (bpm && bpm > 0) return bars === 1 ? '1 bar' : `${bars} bars`;
  return `${Math.round(sweepPeriod(bars, null, beatsPerBar) * 10) / 10} s`;
}

/**
 * The filter's cutoff at timeline time `t` while it sweeps: open at the top (`filterFrequency`) at the
 * start of the song and every `filterSweepPeriod` after, at `filterSweepLow` halfway between, moving on
 * a log scale (as a cosine), so it stays in time with the bars wherever playback starts.
 * SongAudioModule.swift's `TrackChain.sweep(at:)` is this same formula; change one, change the other.
 */
export function sweepFrequency(n: Pick<NativeEffects, 'filterFrequency' | 'filterSweepPeriod' | 'filterSweepLow'>, t: number): number {
  if (n.filterSweepPeriod <= 0 || n.filterSweepLow >= n.filterFrequency) return n.filterFrequency;
  const position = 0.5 + 0.5 * Math.cos((2 * Math.PI * t) / n.filterSweepPeriod);
  return n.filterSweepLow * Math.pow(n.filterFrequency / n.filterSweepLow, position);
}

/** What a cutoff is called: "450 Hz", "2.4 kHz". */
export function frequencyLabel(hz: number): string {
  if (hz < 1000) return `${Math.round(hz / 10) * 10} Hz`;
  return `${(hz / 1000).toFixed(1).replace(/\.0$/, '')} kHz`;
}

/** Most of the reverb's mix at full amount: fully wet would lose the voice in it. */
const REVERB_MAX_MIX = 60;
/** Most of the echo's mix at full amount. */
const ECHO_MAX_MIX = 50;
/** Most echo feedback at full repeats: past this the echoes would hardly die away. */
const ECHO_MAX_FEEDBACK = 80;

export function nativeEffects(effects: TrackEffects | undefined, bpm: number | null, beatsPerBar: number): NativeEffects {
  const e = effects ?? DEFAULT_EFFECTS;
  // Compression: a gentle amount squeezes only the loudest moments a little; a strong one evens out
  // much more and lifts the result back up so it doesn't come out quieter.
  const squeeze = e.compression.amount;
  const threshold = -6 - 24 * squeeze;
  return {
    reverbOn: e.reverb.on,
    reverbPreset: PRESET[e.reverb.kind],
    reverbMix: Math.round(e.reverb.amount * REVERB_MAX_MIX * 10) / 10,
    echoOn: e.echo.on,
    echoTime: echoTime(e.echo.beats, bpm),
    echoFeedback: Math.round(e.echo.repeats * ECHO_MAX_FEEDBACK * 10) / 10,
    echoMix: Math.round(e.echo.amount * ECHO_MAX_MIX * 10) / 10,
    echoLowPass: 6000,
    eqOn: e.eq.on,
    eqBass: e.eq.bass,
    eqTreble: e.eq.treble,
    eqLowCut: e.eq.lowCut,
    compOn: e.compression.on,
    compThreshold: threshold,
    compHeadroom: 12 - 8 * squeeze,
    compGain: Math.round(-threshold * 0.4 * 10) / 10,
    distortionOn: e.distortion.on,
    distortionPreset: DISTORTION_PRESET[e.distortion.kind],
    distortionMix: Math.round(e.distortion.amount * 100 * 10) / 10,
    filterOn: e.filter.on,
    filterFrequency: Math.round(filterFrequency(e.filter.brightness)),
    filterSweepPeriod: e.filter.sweep > 0 ? Math.round(sweepPeriod(e.filter.sweep, bpm, beatsPerBar) * 1000) / 1000 : 0,
    filterSweepLow: Math.round(Math.max(FILTER_LOWEST, filterFrequency(e.filter.brightness) / Math.pow(2, SWEEP_DEPTH))),
    filterBandwidth: Math.round(FILTER_WIDEST * Math.pow(FILTER_NARROWEST / FILTER_WIDEST, e.filter.resonance) * 1000) / 1000,
  };
}

/** Seconds the reverb rings on after the last note, by kind, roughly. */
const REVERB_TAIL: Record<ReverbKind, number> = { room: 1.5, hall: 3, plate: 2.5, cathedral: 6 };

/**
 * How long the effects ring on after a track's last clip ends: the reverb's tail, or the echoes until
 * they've died away to a thousandth. Share mix adds the longest of these to the song, so a mix doesn't
 * cut off the last echo. Zero for a track that's silent or has neither.
 */
export function effectsTail(track: Track, gain: number, bpm: number | null): number {
  if (gain <= 0) return 0;
  const e = effectsOf(track);
  let tail = 0;
  if (e.reverb.on && e.reverb.amount > 0) tail = Math.max(tail, REVERB_TAIL[e.reverb.kind]);
  if (e.echo.on && e.echo.amount > 0) {
    const feedback = (e.echo.repeats * ECHO_MAX_FEEDBACK) / 100;
    const repeats = feedback > 0 ? Math.ceil(Math.log(0.001) / Math.log(feedback)) : 1;
    tail = Math.max(tail, Math.min(10, echoTime(e.echo.beats, bpm) * Math.max(1, repeats)));
  }
  return tail;
}
