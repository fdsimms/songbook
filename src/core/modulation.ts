import type { TrackEffects } from './types';

/**
 * The four modulation effects on a track: chorus, a doubler, tremolo and a phaser. Each changes
 * something about the sound a little at a time, over and over: chorus and the doubler mix in a copy
 * delayed by a wandering few milliseconds, tremolo turns the level up and down, and the phaser sweeps
 * notches through the sound.
 *
 * How: `modulate` is every one of them, sample by sample, on channels of samples. Each has one
 * `amount` from 0 (nothing) to 1 (the most), which a line can move over the song (src/core/lines.ts).
 * Chorus, tremolo and the phaser sweep at `rate` Hz, worked out from a number of beats at the song's
 * tempo (`cycleHz`); the doubler wanders at slow rates of its own and has no rate to set.
 *
 * modules/song-audio/ios/Modulation.swift (`ModulationKernel.process`) runs the same steps on every
 * sample, with each `amount` gliding to a new value over about 10 ms so a line moving it doesn't
 * click. Held still, it's exactly `modulate`. Change one, change the other: nothing compiles or runs
 * the Swift but a device build.
 *
 * Unconfirmed without a device: how each sounds, and that the sweep stays in time with the bars. The
 * sweep runs from when the engine starts rendering, at the song's tempo, so it keeps the tempo but
 * isn't aligned to the downbeat after a seek (unlike the filter's sweep, which the transport places).
 */

export type ModulationKind = 'chorus' | 'doubler' | 'tremolo' | 'phaser';

export const MODULATION_KINDS: readonly ModulationKind[] = ['chorus', 'doubler', 'tremolo', 'phaser'];

/** The lengths of one sweep offered, in beats, for the effects that have a rate: how long it takes to go down and back. */
export const MODULATION_BEATS: Record<Exclude<ModulationKind, 'doubler'>, readonly number[]> = {
  chorus: [4, 8, 16],
  tremolo: [0.25, 0.5, 1, 2],
  phaser: [4, 8, 16],
};

/** Where each effect's Amount starts when it is turned on, and its rate in beats. */
export const MODULATION_START = {
  chorus: { amount: 0.5, beats: 8 },
  doubler: { amount: 0.5 },
  tremolo: { amount: 0.5, beats: 0.5 },
  phaser: { amount: 0.5, beats: 8 },
} as const;

/** The tempo a rate is worked out at when the song has none. */
const FALLBACK_BPM = 120;

/** Cycles per second for one sweep of `beats` beats at `bpm` (120 without one). */
export function cycleHz(beats: number, bpm: number | null): number {
  const perMinute = bpm && bpm > 0 ? bpm : FALLBACK_BPM;
  return Math.round((perMinute / (60 * Math.max(0.01, beats))) * 1000) / 1000;
}

/** What a rate is called: the length of one sweep in beats ("4 beats", "1/2 beat"). */
export function beatsLabel(beats: number): string {
  if (beats === 0.25) return '1/4 beat';
  if (beats === 0.5) return '1/2 beat';
  return beats === 1 ? '1 beat' : `${beats} beats`;
}

/** What an amount is called, as a percentage. */
export function amountLabel(amount: number): string {
  return `${Math.round(amount * 100)}%`;
}

const clampUnit = (v: number) => Math.min(1, Math.max(0, v));

/** One effect's settings as read from a song file: on only when it says so, an amount within 0 to 1, and a rate that is one of the offered ones. */
export function parseModulation<K extends ModulationKind>(
  kind: K,
  raw: unknown,
  fallback: TrackEffects[K],
): TrackEffects[K] {
  const r = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  const amount = typeof r.amount === 'number' && Number.isFinite(r.amount) ? clampUnit(r.amount) : fallback.amount;
  const out: { on: boolean; amount: number; beats?: number } = { on: r.on === true, amount };
  if (kind !== 'doubler') {
    const options = MODULATION_BEATS[kind as Exclude<ModulationKind, 'doubler'>];
    const fallbackBeats = (fallback as { beats: number }).beats;
    out.beats = options.includes(r.beats as number) ? (r.beats as number) : fallbackBeats;
  }
  return out as TrackEffects[K];
}

/** The numbers the engine's modulation units take (`ModulationUnit.set`), for a track's four. */
export interface NativeModulation {
  chorusOn: boolean;
  chorusAmount: number;
  /** Hz: sweeps per second, from the rate in beats at the song's tempo. */
  chorusRate: number;
  doublerOn: boolean;
  doublerAmount: number;
  tremoloOn: boolean;
  tremoloAmount: number;
  tremoloRate: number;
  phaserOn: boolean;
  phaserAmount: number;
  phaserRate: number;
}

const tidy = (v: number) => Math.round(clampUnit(v) * 1000) / 1000;

export function nativeModulation(e: Pick<TrackEffects, ModulationKind>, bpm: number | null): NativeModulation {
  return {
    chorusOn: e.chorus.on,
    chorusAmount: tidy(e.chorus.amount),
    chorusRate: cycleHz(e.chorus.beats, bpm),
    doublerOn: e.doubler.on,
    doublerAmount: tidy(e.doubler.amount),
    tremoloOn: e.tremolo.on,
    tremoloAmount: tidy(e.tremolo.amount),
    tremoloRate: cycleHz(e.tremolo.beats, bpm),
    phaserOn: e.phaser.on,
    phaserAmount: tidy(e.phaser.amount),
    phaserRate: cycleHz(e.phaser.beats, bpm),
  };
}

/** The chorus's delay: 12 ms in the middle, swinging by 1 ms plus up to 4 ms more with `amount`. */
export const CHORUS_CENTER = 0.012;
export const CHORUS_SWING_LEAST = 0.001;
export const CHORUS_SWING_MOST = 0.004;
/** How much of the chorus's mix is the delayed copy at full amount: half. */
export const CHORUS_MIX = 0.5;

/** The doubler's two delays, in seconds (the second channel swaps them), how far each wanders, and how fast (Hz). */
export const DOUBLER_DELAYS: readonly [number, number] = [0.022, 0.034];
export const DOUBLER_SWING = 0.0015;
export const DOUBLER_RATES: readonly [number, number] = [0.31, 0.23];
/** Where in its wander the second delay starts, as a fraction of a cycle, so the two aren't in step. */
export const DOUBLER_OFFSET = 0.37;

/** The phaser's sweep: the lowest and highest frequency its notches reach, in Hz, how many all-pass stages there are, and the feedback at full amount. */
export const PHASER_LOW = 250;
export const PHASER_HIGH = 3500;
export const PHASER_STAGES = 4;
export const PHASER_FEEDBACK = 0.6;

/** The longest any delay here is, in seconds, which sets how much sound the engine keeps (a little past the longest delay plus its swing). */
export const LONGEST_DELAY = 0.04;

/**
 * Runs one effect over `channels` (each a channel's samples at `rate`) at `amount`, sweeping at `hz`
 * (not used by the doubler), and returns new ones. Nothing is delayed: the first sample out is the
 * first in, mixed with what the effect adds. Steps, per sample and channel (`ch` is the channel's
 * index, and `phase` the sweep's place in its cycle, 0 to 1, advancing by `hz / rate`):
 *
 * - chorus: a delay of `CHORUS_CENTER + swing * sin(2π (phase + ch / 4))` seconds, read from the
 *   latest samples with the two nearest ones blended, and mixed in at `CHORUS_MIX * amount`.
 * - doubler: two such delays (`DOUBLER_DELAYS`, swapped on odd channels) each wandering by
 *   `DOUBLER_SWING` at `DOUBLER_RATES` (the second offset by `DOUBLER_OFFSET`), out = (dry +
 *   amount / 2 * (first + second)) / (1 + amount / 2).
 * - tremolo: level `1 - amount * (0.5 - 0.5 cos(2π phase))`.
 * - phaser: `PHASER_STAGES` all-pass stages at a frequency sweeping from `PHASER_LOW` to
 *   `PHASER_HIGH` on a log scale (`0.5 - 0.5 cos(2π phase)` of the way up), the last stage's output
 *   fed back at `PHASER_FEEDBACK * amount`, mixed in at half of `amount`.
 */
export function modulate(kind: ModulationKind, channels: readonly Float32Array[], rate: number, amount: number, hz: number): Float32Array[] {
  const a = clampUnit(amount);
  const size = Math.ceil(LONGEST_DELAY * rate) + 4;
  return channels.map((input, ch) => {
    const out = new Float32Array(input.length);
    const ring = new Float64Array(size);
    // The wet part's state: the phaser's four stages (last input and output of each) and its feedback.
    const xs = new Float64Array(PHASER_STAGES);
    const ys = new Float64Array(PHASER_STAGES);
    let fed = 0;
    let write = 0;
    let phase = 0;
    let phaseA = 0;
    let phaseB = DOUBLER_OFFSET;
    const tap = (delay: number): number => {
      const at = write - delay * rate;
      const whole = Math.floor(at);
      const frac = at - whole;
      const i0 = ((whole % size) + size) % size;
      const i1 = (i0 + 1) % size;
      return ring[i0] + (ring[i1] - ring[i0]) * frac;
    };
    for (let i = 0; i < input.length; i++) {
      const x = input[i];
      ring[write] = x;
      let y = x;
      if (kind === 'chorus') {
        const swing = CHORUS_SWING_LEAST + CHORUS_SWING_MOST * a;
        const delay = CHORUS_CENTER + swing * Math.sin(2 * Math.PI * (phase + ch / 4));
        const mix = CHORUS_MIX * a;
        y = x * (1 - mix) + tap(delay) * mix;
      } else if (kind === 'doubler') {
        const [d0, d1] = ch % 2 === 0 ? DOUBLER_DELAYS : [DOUBLER_DELAYS[1], DOUBLER_DELAYS[0]];
        const first = tap(d0 + DOUBLER_SWING * Math.sin(2 * Math.PI * phaseA));
        const second = tap(d1 + DOUBLER_SWING * Math.sin(2 * Math.PI * phaseB));
        y = (x + (a / 2) * (first + second)) / (1 + a / 2);
        phaseA = (phaseA + DOUBLER_RATES[0] / rate) % 1;
        phaseB = (phaseB + DOUBLER_RATES[1] / rate) % 1;
      } else if (kind === 'tremolo') {
        y = x * (1 - a * (0.5 - 0.5 * Math.cos(2 * Math.PI * phase)));
      } else {
        const position = 0.5 - 0.5 * Math.cos(2 * Math.PI * phase);
        const f = PHASER_LOW * Math.pow(PHASER_HIGH / PHASER_LOW, position);
        const t = Math.tan((Math.PI * f) / rate);
        const c = (t - 1) / (t + 1);
        let v = x + PHASER_FEEDBACK * a * fed;
        for (let s = 0; s < PHASER_STAGES; s++) {
          const stage = c * v + xs[s] - c * ys[s];
          xs[s] = v;
          ys[s] = stage;
          v = stage;
        }
        fed = v;
        y = x * (1 - a / 2) + v * (a / 2);
      }
      out[i] = y;
      write = (write + 1) % size;
      phase = (phase + hz / rate) % 1;
    }
    return out;
  });
}
