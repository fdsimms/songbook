import { echoSendHeard, effectLineHeard, nativeLine, sendHeard } from './lines';
import { DE_ESS_AT, deEssSettings } from './deess';
import { hasPluginsOn, PLUGIN_TAIL } from './plugins';
import { DEFAULT_EQ, nativeEq, parseEq, type NativeEq } from './eq';
import type { ChorusSpeed, CompressionAttack, CompressionRelease, DeEssAt, DistortionKind, EffectLineKind, ReverbKind, ReverbSpace, SongEcho, SongReverb, Track, TrackEffects } from './types';
import { nativeWidth, parseWidth, WIDTH_START } from './width';
import { AUTO_WAH_START, nativeAutoWah, parseAutoWah, type NativeAutoWah } from './autoWah';
import { TRANSIENT_START, nativeTransientShaper, parseTransientShaper, type NativeTransientShaper } from './transientShaper';
import { BITCRUSHER_START, nativeBitcrusher, parseBitcrusher, type NativeBitcrusher } from './bitcrusher';
import { nativeSaturation, parseSaturation, saturationDrive, SATURATION_START, type NativeSaturation } from './saturation';
import { FILTER_LOWEST, filterFrequency } from './frequency';
import { CHORUS_SPEEDS, chorusPeriod, MODULATION_START, PHASER_BARS, phaserPeriod, TREMOLO_BEATS, tremoloPeriod } from './modulation';

export { FILTER_HIGHEST, FILTER_LOWEST, filterFrequency, frequencyLabel } from './frequency';

/**
 * A track's effects: reverb, echo, EQ, compression, a de-esser, a gate, distortion, saturation, a bitcrusher, a transient shaper, an auto-wah, chorus, a doubler, tremolo, a phaser and a filter, applied to everything on the track as it plays
 * (and in Share mix, and in the headphones while recording onto it). They change nothing in the
 * recordings, so they can be turned off or changed at any time.
 *
 * What a setting means is decided here: `nativeEffects` turns a track's settings into the numbers the
 * engine's built-in effects take (modules/song-audio), which only applies them.
 */

export const REVERB_KINDS: readonly ReverbKind[] = ['room', 'hall', 'plate', 'cathedral'];

export const REVERB_LABEL: Record<ReverbKind, string> = { room: 'Room', hall: 'Hall', plate: 'Plate', cathedral: 'Cathedral' };

/** Where each kind of reverb starts: picking a kind sets length and tone to these (`withReverbKind`). */
export const REVERB_START: Record<ReverbKind, Pick<ReverbSpace, 'length' | 'tone'>> = {
  room: { length: 0.8, tone: 0.5 },
  hall: { length: 2.4, tone: 0.45 },
  plate: { length: 1.8, tone: 0.75 },
  cathedral: { length: 5, tone: 0.35 },
};

/**
 * How far apart each kind's reflections are spread, in seconds after the wait: a small room's come
 * close together, a cathedral's far apart. The kind's character beyond length and tone.
 */
const REVERB_SPREAD: Record<ReverbKind, number> = { room: 0.03, hall: 0.07, plate: 0.02, cathedral: 0.1 };

/** The shortest and longest a reverb rings on, in seconds, and the longest wait before it starts. */
export const REVERB_SHORTEST = 0.4;
export const REVERB_LONGEST = 8;
export const REVERB_MOST_WAIT = 0.1;

/** The wait a reverb starts with: a little, so the words stay clear in front of it. */
export const REVERB_WAIT = 0.02;

/** A reverb's space as picked by kind, with the wait it starts with. */
export function reverbSpaceOf(kind: ReverbKind): ReverbSpace {
  return { kind, ...REVERB_START[kind], wait: REVERB_WAIT };
}

/** A reverb switched to `kind`: its length and tone set to suit it, its wait kept. */
export function withReverbKind<T extends ReverbSpace>(space: T, kind: ReverbKind): T {
  return { ...space, kind, ...REVERB_START[kind] };
}

/** "2.4 s". */
export function reverbLengthLabel(length: number): string {
  return `${length.toFixed(1)} s`;
}

/** "20 ms". */
export function reverbWaitLabel(wait: number): string {
  return `${Math.round(wait * 1000)} ms`;
}

/** What a tone is called: darker, natural or brighter. */
export function reverbToneLabel(tone: number): string {
  return tone < 0.34 ? 'Darker' : tone < 0.67 ? 'Natural' : 'Brighter';
}

/** What a Tone slider says beside it: the word, then where the slider is, as a percent. */
export function toneReadout(tone: number): string {
  return `${reverbToneLabel(tone)}, ${Math.round(tone * 100)}%`;
}

/** A reverb's space as read from a song file: anything missing or out of range is what `fallback` (or its kind) has. */
export function parseReverbSpace(raw: unknown, fallback: ReverbSpace): ReverbSpace {
  const r = obj(raw);
  const kind = REVERB_KINDS.includes(r.kind as ReverbKind) ? (r.kind as ReverbKind) : fallback.kind;
  const start = kind === fallback.kind ? fallback : reverbSpaceOf(kind);
  return {
    kind,
    length: within(r.length, REVERB_SHORTEST, REVERB_LONGEST, start.length),
    wait: within(r.wait, 0, REVERB_MOST_WAIT, start.wait),
    tone: unit(r.tone, start.tone),
  };
}

/** How quickly the low end and the high end of a reverb die away, and when its reflections start and end, in seconds (Apple's second reverb). */
export interface ReverbShape {
  decay: number;
  decayHigh: number;
  firstReflection: number;
  lastReflection: number;
}

/**
 * The numbers for Apple's second reverb: `length` is how long the low end rings on; the high end dies
 * away sooner the darker the tone (at a fifth of the length when darkest, as long when brightest); the
 * reflections start after the wait and spread out by the kind's size.
 */
export function reverbShape(space: ReverbSpace): ReverbShape {
  const length = Math.min(REVERB_LONGEST, Math.max(REVERB_SHORTEST, space.length));
  const tone = Math.min(1, Math.max(0, space.tone));
  const first = 0.005 + Math.min(REVERB_MOST_WAIT, Math.max(0, space.wait));
  const round = (v: number) => Math.round(v * 10000) / 10000;
  return {
    decay: round(length),
    decayHigh: round(length * (0.2 + 0.8 * tone)),
    firstReflection: round(first),
    lastReflection: round(first + REVERB_SPREAD[space.kind]),
  };
}

/** Seconds a reverb rings on after the last note: its length, after its wait. */
export function reverbTail(space: ReverbSpace): number {
  return space.length + space.wait;
}

export const COMPRESSION_ATTACKS: readonly CompressionAttack[] = ['fast', 'medium', 'slow'];
export const COMPRESSION_RELEASES: readonly CompressionRelease[] = ['short', 'medium', 'long'];
export const ATTACK_LABEL: Record<CompressionAttack, string> = { fast: 'Fast', medium: 'Medium', slow: 'Slow' };
export const RELEASE_LABEL: Record<CompressionRelease, string> = { short: 'Short', medium: 'Medium', long: 'Long' };

/** Seconds each attack and release takes. Medium is what compression always had before they could be picked. */
const ATTACK_TIME: Record<CompressionAttack, number> = { fast: 0.001, medium: 0.005, slow: 0.03 };
const RELEASE_TIME: Record<CompressionRelease, number> = { short: 0.06, medium: 0.15, long: 0.5 };

/** Where "Starts turning down at" can be set by hand, in dB under full scale (what Apple's compressor takes, up to 0). */
export const COMPRESSION_LOWEST = -40;
export const COMPRESSION_HIGHEST = 0;
/** The most "Turn it back up" can be set to by hand, in dB. */
export const MAKEUP_MOST = 20;

type Compression = TrackEffects['compression'];

/**
 * Where the compressor starts turning down, in dB: set by hand, or by Amount. A gentle amount squeezes
 * only the loudest moments (from −6 dB), a strong one much more of the track (from −30 dB).
 */
export function compressionThreshold(c: Pick<Compression, 'amount' | 'threshold'>): number {
  if (c.threshold !== undefined) return c.threshold;
  return -6 - 24 * Math.min(1, Math.max(0, c.amount));
}

/**
 * How far the track is turned back up for a compressor starting at `threshold` dB: about as much as it
 * takes off the loud parts, so turning Amount up doesn't leave the track quieter.
 */
export function autoMakeup(threshold: number): number {
  return Math.round(-threshold * 0.4 * 10) / 10;
}

/** How far the track is turned back up, in dB: set by hand, or by what it took off (`autoMakeup`). */
export function compressionMakeup(c: Pick<Compression, 'amount' | 'threshold' | 'makeup'>): number {
  return c.makeup ?? autoMakeup(compressionThreshold(c));
}

/** Compression at a new Amount, which sets where it starts and how far it turns back up again: anything set by hand is taken out. */
export function withCompressionAmount(c: Compression, amount: number): Compression {
  const { threshold: _threshold, makeup: _makeup, ...rest } = c;
  return { ...rest, amount };
}

/** "−24 dB", for where it starts turning down. */
export function thresholdLabel(db: number): string {
  const r = Math.round(db);
  return r < 0 ? `−${-r} dB` : `${r} dB`;
}

/** "+5.1 dB", for how far it turns back up. */
export function makeupLabel(db: number): string {
  const r = Math.round(db * 10) / 10;
  return r > 0 ? `+${r.toFixed(1)} dB` : '0 dB';
}

/** What the compression's folded More controls say: each setting, and whether Amount or a hand set it. */
export function compressionSummary(c: Compression): string {
  const start = `Starts at ${thresholdLabel(compressionThreshold(c))}, set by ${c.threshold === undefined ? 'Amount' : 'hand'}.`;
  const up = c.makeup === undefined ? 'Turned back up by what it took off.' : `Turned back up by ${makeupLabel(c.makeup)}, set by hand.`;
  return `${start} ${up} Attack: ${ATTACK_LABEL[c.attack]}. Release: ${RELEASE_LABEL[c.release]}.`;
}

/** How strong an amount from 0 to 1 is, for compression, the de-esser and Glue. */
export function strength(v: number): string {
  return v < 0.34 ? 'Gentle' : v < 0.67 ? 'Medium' : 'Strong';
}

/** What an Amount slider says beside it when the word alone is vague: the word, then where the slider is, as a percent. */
export function strengthReadout(v: number): string {
  return `${strength(v)}, ${Math.round(v * 100)}%`;
}

/** How long an echo goes on, from its `repeats` 0 to 1. */
export function repeatsName(repeats: number): string {
  return repeats < 0.15 ? 'One' : repeats < 0.5 ? 'A few' : 'Many';
}

/** What an echo's Repeats says beside its slider: the word, then the feedback it sets. */
export function repeatsReadout(repeats: number): string {
  return `${repeatsName(repeats)}, ${Math.round(echoFeedback(repeats))}% feedback`;
}

/**
 * What compression's Amount says beside its slider: how strong, then where it starts turning down.
 * `amount` is where the slider is; while it's where the compression was left, a start set by hand
 * counts, and once it's moved, Amount sets the start again (`withCompressionAmount`).
 */
export function compressionReadout(c: Compression, amount: number): string {
  const start = amount === c.amount ? compressionThreshold(c) : compressionThreshold({ amount });
  return `${strength(amount)}, starts at ${thresholdLabel(start)}`;
}

/** The gate's level can be set between these, in dB under full scale. */
export const GATE_LOWEST = -70;
export const GATE_HIGHEST = -20;

/** "−45 dB". */
export function gateLabel(below: number): string {
  return `−${Math.abs(Math.round(below))} dB`;
}

/** The kinds Distortion's sounds are grouped in: one is picked on the card, then a sound in it. */
export type DistortionGroup = 'drums' | 'broken' | 'lofi' | 'fuzz' | 'echo' | 'voice';

/** Every distortion sound, by kind, in the order the card shows them (Apple's order within a kind). */
export const DISTORTION_GROUPS: readonly { group: DistortionGroup; title: string; kinds: readonly DistortionKind[] }[] = [
  { group: 'drums', title: 'Drums', kinds: ['bitBrush', 'bufferBeats', 'lofiDrums'] },
  { group: 'broken', title: 'Broken', kinds: ['brokenSpeaker', 'phoneSpeaker', 'everythingBroken'] },
  { group: 'lofi', title: 'Lo-fi', kinds: ['lofi1', 'lofi', 'lofi3', 'lofi4'] },
  { group: 'fuzz', title: 'Fuzz', kinds: ['fuzz', 'heavyFuzz', 'funk'] },
  { group: 'echo', title: 'Echo', kinds: ['echo1', 'echo2', 'tightEcho1', 'tightEcho2'] },
  { group: 'voice', title: 'Voice', kinds: ['radio', 'robot', 'interference', 'goldenPi', 'waves'] },
];

export const DISTORTION_KINDS: readonly DistortionKind[] = DISTORTION_GROUPS.flatMap((g) => g.kinds);

/** Named from Apple's preset names (`DISTORTION_PRESET`), not by ear. */
export const DISTORTION_LABEL: Record<DistortionKind, string> = {
  bitBrush: 'Bit brush',
  bufferBeats: 'Buffer beats',
  lofiDrums: 'Lo-fi drums',
  brokenSpeaker: 'Broken speaker',
  phoneSpeaker: 'Phone speaker',
  everythingBroken: 'Everything broken',
  lofi1: 'Lo-fi 1',
  lofi: 'Lo-fi 2',
  lofi3: 'Lo-fi 3',
  lofi4: 'Lo-fi 4',
  fuzz: 'Fuzz',
  heavyFuzz: 'Heavy fuzz',
  funk: 'Funk',
  echo1: 'Echo 1',
  echo2: 'Echo 2',
  tightEcho1: 'Tight echo 1',
  tightEcho2: 'Tight echo 2',
  radio: 'Radio',
  robot: 'Robot',
  interference: 'Interference',
  goldenPi: 'Golden Pi',
  waves: 'Waves',
};

/** The kind a distortion sound is listed under. */
export function distortionGroupOf(kind: DistortionKind): DistortionGroup {
  return (DISTORTION_GROUPS.find((g) => g.kinds.includes(kind)) ?? DISTORTION_GROUPS[0]).group;
}

/** Sweep lengths offered, in bars; 0 holds the filter still. */
export const SWEEP_BARS: readonly number[] = [0, 1, 2, 4];

/** Echo times offered, in beats: an eighth note, a dotted eighth, a quarter note, a half note. */
export const ECHO_BEATS: readonly number[] = [0.5, 0.75, 1, 2];

/** The tempo an echo's time is worked out at when the song has none. */
export const ECHO_FALLBACK_BPM = 120;

/** Most the engine's echo can wait before repeating, in seconds. */
export const ECHO_MAX_TIME = 2;

/** Every effect off, each set to where it starts when turned on. */
export const DEFAULT_EFFECTS: TrackEffects = {
  reverb: { on: false, amount: 0.3, ...reverbSpaceOf('room') },
  echo: { on: false, beats: 0.75, repeats: 0.3, amount: 0.25 },
  eq: DEFAULT_EQ,
  compression: { on: false, amount: 0.5, attack: 'medium', release: 'medium' },
  deEsser: { on: false, amount: 0.5, at: 6000 },
  gate: { on: false, below: -50 },
  distortion: { on: false, kind: 'fuzz', amount: 0.5 },
  saturation: { on: false, amount: SATURATION_START },
  bitcrusher: { on: false, ...BITCRUSHER_START },
  transientShaper: { on: false, ...TRANSIENT_START },
  autoWah: { on: false, ...AUTO_WAH_START },
  filter: { on: false, brightness: 0.5, resonance: 0.4, sweep: 0 },
  width: { on: false, amount: WIDTH_START },
  chorus: { on: false, amount: MODULATION_START.chorus, speed: 'bar' },
  doubler: { on: false, amount: MODULATION_START.doubler, spread: true },
  tremolo: { on: false, amount: MODULATION_START.tremolo, beats: 0.5, choppy: false },
  phaser: { on: false, amount: MODULATION_START.phaser, bars: 2 },
};

const unit = (v: unknown, fallback: number) => (typeof v === 'number' && Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : fallback);
const flag = (v: unknown, fallback: boolean) => (typeof v === 'boolean' ? v : fallback);
const obj = (v: unknown): Record<string, unknown> => (v && typeof v === 'object' ? (v as Record<string, unknown>) : {});
const within = (v: unknown, lo: number, hi: number, fallback: number) => (typeof v === 'number' && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : fallback);
const oneOf = <T>(v: unknown, options: readonly T[], fallback: T): T => (options.includes(v as T) ? (v as T) : fallback);

/** A track's effects as read from a song file: anything missing or out of range is the default. */
export function parseEffects(raw: unknown): TrackEffects {
  const r = obj(raw);
  const reverb = obj(r.reverb);
  const echo = obj(r.echo);
  const comp = obj(r.compression);
  const deEsser = obj(r.deEsser);
  const gate = obj(r.gate);
  const dist = obj(r.distortion);
  const filter = obj(r.filter);
  const width = obj(r.width);
  const chorus = obj(r.chorus);
  const doubler = obj(r.doubler);
  const tremolo = obj(r.tremolo);
  const phaser = obj(r.phaser);
  const d = DEFAULT_EFFECTS;
  return {
    // A reverb from before length, wait and tone could be set starts where its kind does.
    reverb: { on: flag(reverb.on, false), amount: unit(reverb.amount, d.reverb.amount), ...parseReverbSpace(reverb, d.reverb) },
    echo: {
      on: flag(echo.on, false),
      beats: ECHO_BEATS.includes(echo.beats as number) ? (echo.beats as number) : d.echo.beats,
      repeats: unit(echo.repeats, d.echo.repeats),
      amount: unit(echo.amount, d.echo.amount),
    },
    eq: parseEq(r.eq),
    compression: {
      on: flag(comp.on, false),
      amount: unit(comp.amount, d.compression.amount),
      attack: oneOf(comp.attack, COMPRESSION_ATTACKS, d.compression.attack),
      release: oneOf(comp.release, COMPRESSION_RELEASES, d.compression.release),
      // Set by hand only when the file says so: left out, Amount sets them.
      ...(typeof comp.threshold === 'number' && Number.isFinite(comp.threshold) ? { threshold: within(comp.threshold, COMPRESSION_LOWEST, COMPRESSION_HIGHEST, 0) } : {}),
      ...(typeof comp.makeup === 'number' && Number.isFinite(comp.makeup) ? { makeup: within(comp.makeup, 0, MAKEUP_MOST, 0) } : {}),
    },
    deEsser: { on: flag(deEsser.on, false), amount: unit(deEsser.amount, d.deEsser.amount), at: oneOf<DeEssAt>(deEsser.at, DE_ESS_AT, d.deEsser.at) },
    gate: { on: flag(gate.on, false), below: within(gate.below, GATE_LOWEST, GATE_HIGHEST, d.gate.below) },
    distortion: {
      on: flag(dist.on, false),
      kind: DISTORTION_KINDS.includes(dist.kind as DistortionKind) ? (dist.kind as DistortionKind) : d.distortion.kind,
      amount: unit(dist.amount, d.distortion.amount),
    },
    saturation: parseSaturation(r.saturation, d.saturation),
    bitcrusher: parseBitcrusher(r.bitcrusher, d.bitcrusher),
    transientShaper: parseTransientShaper(r.transientShaper, d.transientShaper),
    autoWah: parseAutoWah(r.autoWah, d.autoWah),
    filter: {
      on: flag(filter.on, false),
      brightness: unit(filter.brightness, d.filter.brightness),
      resonance: unit(filter.resonance, d.filter.resonance),
      sweep: SWEEP_BARS.includes(filter.sweep as number) ? (filter.sweep as number) : d.filter.sweep,
    },
    width: { on: flag(width.on, false), amount: parseWidth(width.amount, d.width.amount) },
    chorus: { on: flag(chorus.on, false), amount: unit(chorus.amount, d.chorus.amount), speed: oneOf<ChorusSpeed>(chorus.speed, CHORUS_SPEEDS, d.chorus.speed) },
    doubler: { on: flag(doubler.on, false), amount: unit(doubler.amount, d.doubler.amount), spread: flag(doubler.spread, d.doubler.spread) },
    tremolo: {
      on: flag(tremolo.on, false),
      amount: unit(tremolo.amount, d.tremolo.amount),
      beats: oneOf(tremolo.beats, TREMOLO_BEATS, d.tremolo.beats),
      choppy: flag(tremolo.choppy, d.tremolo.choppy),
    },
    phaser: { on: flag(phaser.on, false), amount: unit(phaser.amount, d.phaser.amount), bars: oneOf(phaser.bars, PHASER_BARS, d.phaser.bars) },
  };
}

/** The track's effects, or every one off when it has none. */
export function effectsOf(track: Pick<Track, 'effects'>): TrackEffects {
  return track.effects ?? DEFAULT_EFFECTS;
}

/** Whether any effect is on for the track, pitch correction and plugins included. */
export function hasEffects(track: Track): boolean {
  const e = effectsOf(track);
  return !!track.tune?.on || hasPluginsOn(track) || e.reverb.on || e.echo.on || e.eq.on || e.compression.on || e.deEsser.on || e.gate.on || e.distortion.on || e.saturation.on || e.bitcrusher.on || e.transientShaper.on || e.autoWah.on || e.filter.on || e.width.on || e.chorus.on || e.doubler.on || e.tremolo.on || e.phaser.on;
}

/** Seconds between echoes: `beats` at the song's tempo (or 120 BPM without one), at most 2 seconds. */
export function echoTime(beats: number, bpm: number | null): number {
  return Math.min(ECHO_MAX_TIME, (beats * 60) / (bpm && bpm > 0 ? bpm : ECHO_FALLBACK_BPM));
}

/**
 * What an echo time is called: the note with a tempo ("Dotted 1/8"), else its seconds ("0.38 s"). A
 * beat is the song's `unit` note (the bottom of the time signature: an eighth in 6/8), so in 6/8 every
 * note is half as long as it is in 4/4.
 */
export function echoTimeLabel(beats: number, bpm: number | null, unit: number): string {
  if (bpm && bpm > 0) {
    // Short, to fit four across a phone.
    const names: Record<number, string> = { 0.5: `1/${unit * 2}`, 0.75: `Dotted 1/${unit * 2}`, 1: `1/${unit}`, 2: unit === 2 ? 'Whole' : `1/${unit / 2}` };
    return names[beats] ?? `${beats} beats`;
  }
  return `${echoTime(beats, null).toFixed(2).replace(/0$/, '')} s`;
}

/**
 * The numbers modules/song-audio applies to one track's effects, beside its level and pan. Each effect
 * is bypassed unless its `...On` is true. Units are what Apple's effects take: the dry/wet mixes and
 * echo feedback are percentages, EQ and compression levels are dB, times are seconds.
 */
export interface NativeEffects extends NativeEq, NativeSaturation, NativeBitcrusher, NativeTransientShaper, NativeAutoWah {
  reverbOn: boolean;
  reverbMix: number;
  /** `reverbShape`: seconds the low and the high end ring on, and when the reflections start and end. */
  reverbDecay: number;
  reverbDecayHigh: number;
  reverbFirstReflection: number;
  reverbLastReflection: number;
  echoOn: boolean;
  echoTime: number;
  echoFeedback: number;
  echoMix: number;
  /** Echoes lose their top end, as a real one does, so they sit behind the voice rather than on it. */
  echoLowPass: number;
  /** Whether the compressor (Apple's dynamics processor) is in. */
  compOn: boolean;
  compThreshold: number;
  compHeadroom: number;
  compGain: number;
  compAttack: number;
  compRelease: number;
  /** The de-esser (src/core/deess.ts `deEssSettings`): where the highs start in Hz, the threshold and range in dB, times in seconds. */
  deEssOn: boolean;
  deEssFrequency: number;
  deEssThreshold: number;
  deEssRange: number;
  deEssRatio: number;
  deEssAttack: number;
  deEssRelease: number;
  /**
   * The gate, a dynamics processor of its own that only expands downward: under `gateThreshold` dB,
   * turned down `gateRatio` times as fast. It opens in `gateAttack` seconds and closes over `gateRelease`,
   * its own (`GATE_ATTACK`, `GATE_RELEASE`), whatever the compressor's are.
   */
  gateOn: boolean;
  gateThreshold: number;
  gateRatio: number;
  gateAttack: number;
  gateRelease: number;
  distortionOn: boolean;
  /** One of `AVAudioUnitDistortionPreset`'s names. */
  distortionPreset: DistortionPreset;
  distortionMix: number;
  filterOn: boolean;
  /** Where the low-pass filter starts cutting, in Hz. */
  filterFrequency: number;
  /** How wide the filter's peak at the cutoff is, in octaves: narrower rings more. */
  filterBandwidth: number;
  /** Stereo width (src/core/width.ts `nativeWidth`). */
  widthOn: boolean;
  widthSides: number;
  /**
   * The moving effects (src/core/modulation.ts): each on or off, its amount 0 to 1, and seconds per
   * cycle at the song's tempo. The doubler's `doublerSpread` puts a copy on each side; the tremolo's
   * `tremoloChoppy` turns it down in steps.
   */
  chorusOn: boolean;
  chorusAmount: number;
  chorusPeriod: number;
  doublerOn: boolean;
  doublerAmount: number;
  doublerSpread: boolean;
  tremoloOn: boolean;
  tremoloAmount: number;
  tremoloPeriod: number;
  tremoloChoppy: boolean;
  phaserOn: boolean;
  phaserAmount: number;
  phaserPeriod: number;
  /**
   * Seconds for one sweep of the filter, down and back up; 0 holds it at `filterFrequency`. While
   * sweeping, the cutoff at each moment is `sweepFrequency`, which the engine works out the same way.
   */
  filterSweepPeriod: number;
  /** The bottom of the sweep, in Hz; `filterFrequency` is the top. */
  filterSweepLow: number;
  /**
   * The song time, in seconds, the cycles that keep time with the song count from: where bar 1 starts
   * (src/core/grid.ts), so the filter's sweep and the chorus's, tremolo's and phaser's cycles start on bar 1's
   * downbeat, not at the song's start, when a pickup comes before it (`cycleTime`).
   */
  cycleStart: number;
}

/** Where song time `t` is in the cycles that keep time with the song: seconds from bar 1 (`NativeEffects.cycleStart`). */
export function cycleTime(n: Pick<NativeEffects, 'cycleStart'>, t: number): number {
  return t - n.cycleStart;
}

/**
 * `AVAudioUnitDistortionPreset`'s cases, by the names its Swift spells them with
 * (SongAudioModule.swift `distortionPreset` maps each name to its case).
 */
export type DistortionPreset =
  | 'drumsBitBrush'
  | 'drumsBufferBeats'
  | 'drumsLoFi'
  | 'multiBrokenSpeaker'
  | 'multiCellphoneConcert'
  | 'multiDecimated1'
  | 'multiDecimated2'
  | 'multiDecimated3'
  | 'multiDecimated4'
  | 'multiDistortedFunk'
  | 'multiDistortedCubed'
  | 'multiDistortedSquared'
  | 'multiEcho1'
  | 'multiEcho2'
  | 'multiEchoTight1'
  | 'multiEchoTight2'
  | 'multiEverythingIsBroken'
  | 'speechAlienChatter'
  | 'speechCosmicInterference'
  | 'speechGoldenPi'
  | 'speechRadioTower'
  | 'speechWaves';

/** Apple's distortion preset for each sound, every one of them used once. */
const DISTORTION_PRESET: Record<DistortionKind, DistortionPreset> = {
  bitBrush: 'drumsBitBrush',
  bufferBeats: 'drumsBufferBeats',
  lofiDrums: 'drumsLoFi',
  brokenSpeaker: 'multiBrokenSpeaker',
  phoneSpeaker: 'multiCellphoneConcert',
  everythingBroken: 'multiEverythingIsBroken',
  lofi1: 'multiDecimated1',
  lofi: 'multiDecimated2',
  lofi3: 'multiDecimated3',
  lofi4: 'multiDecimated4',
  fuzz: 'multiDistortedSquared',
  heavyFuzz: 'multiDistortedCubed',
  funk: 'multiDistortedFunk',
  echo1: 'multiEcho1',
  echo2: 'multiEcho2',
  tightEcho1: 'multiEchoTight1',
  tightEcho2: 'multiEchoTight2',
  radio: 'speechRadioTower',
  robot: 'speechAlienChatter',
  interference: 'speechCosmicInterference',
  goldenPi: 'speechGoldenPi',
  waves: 'speechWaves',
};

/** The filter's bandwidth at no resonance (a gentle slope) and at full (a sharp, ringing peak), in octaves. */
const FILTER_WIDEST = 2;
const FILTER_NARROWEST = 0.1;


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
 * The filter's cutoff at timeline time `t` while it sweeps: open at the top (`filterFrequency`) on bar 1's
 * downbeat (`cycleStart`) and every `filterSweepPeriod` either side of it, at `filterSweepLow` halfway between,
 * moving on a log scale (as a cosine), so it stays in time with the bars wherever playback starts.
 * SongAudioModule.swift's `TrackChain.sweep(at:)` is this same formula; change one, change the other.
 */
export function sweepFrequency(n: Pick<NativeEffects, 'filterFrequency' | 'filterSweepPeriod' | 'filterSweepLow' | 'cycleStart'>, t: number): number {
  if (n.filterSweepPeriod <= 0 || n.filterSweepLow >= n.filterFrequency) return n.filterFrequency;
  const position = 0.5 + 0.5 * Math.cos((2 * Math.PI * cycleTime(n, t)) / n.filterSweepPeriod);
  return n.filterSweepLow * Math.pow(n.filterFrequency / n.filterSweepLow, position);
}


/** How hard the gate turns down what's under its level: steep enough to sound like silence, short of a hard cut that clicks. */
const GATE_RATIO = 20;
/**
 * How quickly the gate opens, in seconds: fast, so the start of a word or a hit isn't cut. And how long
 * it takes to close, so it fades the gap in rather than chattering on a note's tail.
 */
export const GATE_ATTACK = 0.001;
export const GATE_RELEASE = 0.12;

/** Most of the reverb's mix at full amount: fully wet would lose the voice in it. */
const REVERB_MAX_MIX = 60;
/** Most of the echo's mix at full amount. */
const ECHO_MAX_MIX = 50;
/** Most echo feedback at full repeats: past this the echoes would hardly die away. */
const ECHO_MAX_FEEDBACK = 80;

/**
 * The numbers the engine sets on a track's effects at the song's tempo, its bar's beats, and where bar 1
 * starts (`barOne`, src/core/grid.ts `barOneOf`), which the cycles that keep time with the song count from.
 */
export function nativeEffects(effects: TrackEffects | undefined, bpm: number | null, beatsPerBar: number, barOne: number): NativeEffects {
  const e = effects ?? DEFAULT_EFFECTS;
  // Compression: a gentle amount squeezes only the loudest moments a little; a strong one evens out
  // much more and lifts the result back up so it doesn't come out quieter. Where it starts and how far
  // it turns back up can each be set by hand instead (`compressionThreshold`, `compressionMakeup`).
  const squeeze = e.compression.amount;
  const shape = reverbShape(e.reverb);
  const deEss = deEssSettings(e.deEsser.amount, e.deEsser.at);
  return {
    reverbOn: e.reverb.on,
    reverbMix: Math.round(e.reverb.amount * REVERB_MAX_MIX * 10) / 10,
    reverbDecay: shape.decay,
    reverbDecayHigh: shape.decayHigh,
    reverbFirstReflection: shape.firstReflection,
    reverbLastReflection: shape.lastReflection,
    echoOn: e.echo.on,
    echoTime: echoTime(e.echo.beats, bpm),
    echoFeedback: echoFeedback(e.echo.repeats),
    echoMix: Math.round(e.echo.amount * ECHO_MAX_MIX * 10) / 10,
    echoLowPass: 6000,
    ...nativeEq(e.eq),
    compOn: e.compression.on,
    compThreshold: compressionThreshold(e.compression),
    compHeadroom: 12 - 8 * squeeze,
    compGain: compressionMakeup(e.compression),
    compAttack: ATTACK_TIME[e.compression.attack],
    compRelease: RELEASE_TIME[e.compression.release],
    deEssOn: e.deEsser.on,
    deEssFrequency: deEss.frequency,
    deEssThreshold: deEss.threshold,
    deEssRange: deEss.range,
    deEssRatio: deEss.ratio,
    deEssAttack: deEss.attack,
    deEssRelease: deEss.release,
    gateOn: e.gate.on,
    gateThreshold: e.gate.below,
    gateRatio: GATE_RATIO,
    gateAttack: GATE_ATTACK,
    gateRelease: GATE_RELEASE,
    distortionOn: e.distortion.on,
    distortionPreset: DISTORTION_PRESET[e.distortion.kind],
    distortionMix: Math.round(e.distortion.amount * 100 * 10) / 10,
    ...nativeSaturation(e.saturation),
    ...nativeBitcrusher(e.bitcrusher),
    ...nativeTransientShaper(e.transientShaper),
    ...nativeAutoWah(e.autoWah),
    filterOn: e.filter.on,
    filterFrequency: Math.round(filterFrequency(e.filter.brightness)),
    filterSweepPeriod: e.filter.sweep > 0 ? Math.round(sweepPeriod(e.filter.sweep, bpm, beatsPerBar) * 1000) / 1000 : 0,
    filterSweepLow: Math.round(Math.max(FILTER_LOWEST, filterFrequency(e.filter.brightness) / Math.pow(2, SWEEP_DEPTH))),
    filterBandwidth: Math.round(FILTER_WIDEST * Math.pow(FILTER_NARROWEST / FILTER_WIDEST, e.filter.resonance) * 1000) / 1000,
    ...nativeWidth(e.width),
    chorusOn: e.chorus.on,
    chorusAmount: e.chorus.amount,
    chorusPeriod: Math.round(chorusPeriod(e.chorus.speed, bpm, beatsPerBar) * 1000) / 1000,
    doublerOn: e.doubler.on,
    doublerAmount: e.doubler.amount,
    doublerSpread: e.doubler.spread,
    tremoloOn: e.tremolo.on,
    tremoloAmount: e.tremolo.amount,
    tremoloPeriod: Math.round(tremoloPeriod(e.tremolo.beats, bpm) * 1000) / 1000,
    tremoloChoppy: e.tremolo.choppy,
    phaserOn: e.phaser.on,
    phaserAmount: e.phaser.amount,
    phaserPeriod: Math.round(phaserPeriod(e.phaser.bars, bpm, beatsPerBar) * 1000) / 1000,
    cycleStart: Math.max(0, barOne),
  };
}

/**
 * A track's effect lines (src/core/lines.ts) as the engine follows them, each as time and value point
 * after point, in the unit the effect's setting takes, so the engine only goes straight between points:
 * the reverb's, echo's and distortion's mix in percent, saturation's drive in dB, the moving effects'
 * amount 0 to 1, and the filter's
 * cutoff as octaves above 1 Hz (log2 of Hz), so going straight between two is a steady sweep as heard.
 * Empty while a line is off or its effect is.
 */
export interface NativeEffectLines {
  reverbLine: number[];
  echoLine: number[];
  distortionLine: number[];
  saturationLine: number[];
  chorusLine: number[];
  doublerLine: number[];
  tremoloLine: number[];
  phaserLine: number[];
  filterLine: number[];
  /** While the filter follows its line and sweeps, the sweep's bottom is this many octaves under the line, and no lower than `filterLowest` Hz. */
  filterSweepOctaves: number;
  filterLowest: number;
}

/** What each effect's line value becomes for the engine. */
const LINE_SCALE: Record<EffectLineKind, (value: number) => number> = {
  reverb: (v) => Math.round(v * REVERB_MAX_MIX * 10) / 10,
  echo: (v) => Math.round(v * ECHO_MAX_MIX * 10) / 10,
  distortion: (v) => Math.round(v * 1000) / 10,
  saturation: (v) => saturationDrive(v),
  chorus: (v) => v,
  doubler: (v) => v,
  tremolo: (v) => v,
  phaser: (v) => v,
  filter: (v) => Math.round(Math.log2(filterFrequency(v)) * 1000) / 1000,
};

export function nativeEffectLines(track: Pick<Track, 'effects' | 'effectLines'>): NativeEffectLines {
  const line = (kind: EffectLineKind) => (effectLineHeard(track, kind) ? nativeLine(track, kind, LINE_SCALE[kind]) : []);
  return {
    reverbLine: line('reverb'),
    echoLine: line('echo'),
    distortionLine: line('distortion'),
    saturationLine: line('saturation'),
    chorusLine: line('chorus'),
    doublerLine: line('doubler'),
    tremoloLine: line('tremolo'),
    phaserLine: line('phaser'),
    filterLine: line('filter'),
    filterSweepOctaves: SWEEP_DEPTH,
    filterLowest: FILTER_LOWEST,
  };
}

/** No effect lines: for a track played as recorded. */
export const NO_EFFECT_LINES: NativeEffectLines = nativeEffectLines({});

/** The distortion sounds that echo (Apple's multi-echo presets), which ring on after the track stops. */
const ECHOING_DISTORTION: readonly DistortionKind[] = ['echo1', 'echo2', 'tightEcho1', 'tightEcho2'];

/**
 * How long one of `ECHOING_DISTORTION` rings on, in seconds: Apple doesn't say how long its presets'
 * echoes are, so a mix allows this much, as it does for a plugin (`PLUGIN_TAIL`).
 */
export const DISTORTION_ECHO_TAIL = 2;

/**
 * How long the effects ring on after a track's last clip ends. Its own effects play one after another,
 * each ringing on through the next (an echo into the reverb rings for both), so their tails add up: its
 * reverb's, its echo's until the repeats die away to a thousandth, a distortion sound that echoes
 * (`DISTORTION_ECHO_TAIL`) and `PLUGIN_TAIL` with a plugin on. Then the song reverb or the song echo
 * (`songReverb` and `songEcho`, the song's), which take what the track sends after its effects, side by
 * side, so the longer of the two is added. Share mix adds this to the track's last clip, so a mix
 * doesn't cut off the last echo. Zero for a track that's silent or has none of them.
 */
export function effectsTail(track: Track, gain: number, bpm: number | null, songReverb: SongReverb, songEcho: SongEcho): number {
  if (gain <= 0) return 0;
  const e = effectsOf(track);
  let own = 0;
  if (e.reverb.on && e.reverb.amount > 0) own += reverbTail(e.reverb);
  if (e.echo.on && e.echo.amount > 0) own += echoTail(e.echo.beats, e.echo.repeats, bpm);
  if (e.distortion.on && e.distortion.amount > 0 && ECHOING_DISTORTION.includes(e.distortion.kind)) own += DISTORTION_ECHO_TAIL;
  if (hasPluginsOn(track)) own += PLUGIN_TAIL;
  let sent = 0;
  if (songReverb.on && sendHeard(track)) sent = Math.max(sent, reverbTail(songReverb));
  if (songEcho.on && echoSendHeard(track)) sent = Math.max(sent, echoTail(songEcho.beats, songEcho.repeats, bpm));
  return own + sent;
}

/** An echo's feedback as the engine takes it, a percentage, for `repeats` 0 to 1. */
export function echoFeedback(repeats: number): number {
  return Math.round(Math.min(1, Math.max(0, repeats)) * ECHO_MAX_FEEDBACK * 10) / 10;
}

/** Seconds until an echo's repeats have died away to a thousandth, at most 10. */
export function echoTail(beats: number, repeats: number, bpm: number | null): number {
  const feedback = echoFeedback(repeats) / 100;
  const count = feedback > 0 ? Math.ceil(Math.log(0.001) / Math.log(feedback)) : 1;
  return Math.min(10, echoTime(beats, bpm) * Math.max(1, count));
}
