import type { ChorusSpeed } from './types';

/**
 * Chorus, Doubler, Tremolo and Phaser: the effects that move. Each copies or changes the sound by an
 * amount that rises and falls over time, and Chorus, Tremolo and Phaser rise and fall in time with the
 * song: their pace is in beats or bars, and where each is in its cycle is worked out from the song time,
 * so a bar always starts the same way wherever playback starts.
 *
 * - Chorus mixes in a copy delayed by 8 to 16 ms, the delay drifting with the cycle, so it is a little
 *   out of tune with the track and the two shimmer. The right side drifts a quarter of a cycle behind the
 *   left, which spreads it.
 * - Doubler mixes in two more copies, each 18 to 27 ms late and drifting slowly on its own (not in time,
 *   as a second singer wouldn't be), so it sounds like the part played twice. Spread puts one on each
 *   side; in the middle, both sides get the same one.
 * - Tremolo turns the track down and back up once a cycle, smoothly or in steps (Choppy).
 * - Phaser runs the track through four allpass stages whose turning point sweeps from 300 Hz to 3 kHz
 *   and back once a cycle, and mixes that with the track, which cuts a moving notch through the sound.
 *
 * modules/song-audio/ios/Modulation.swift (`ModulationKernel.process`) runs `modulate` on every sample.
 * Change one, change the other: nothing compiles or runs the Swift but a device build.
 */

export type ModulationKind = 'chorus' | 'doubler' | 'tremolo' | 'phaser';

export const MODULATION_KINDS: readonly ModulationKind[] = ['chorus', 'doubler', 'tremolo', 'phaser'];

/** Where Amount starts when each is turned on. */
export const MODULATION_START: Record<ModulationKind, number> = { chorus: 0.5, doubler: 0.5, tremolo: 0.5, phaser: 0.5 };

/** The chorus's paces, from a cycle a beat to one every two bars. */
export const CHORUS_SPEEDS: readonly ChorusSpeed[] = ['beat', 'twoBeats', 'bar', 'twoBars'];

/** The tremolo's paces, in beats: a sixteenth note, an eighth, a quarter, a half (in 4/4). */
export const TREMOLO_BEATS: readonly number[] = [0.25, 0.5, 1, 2];

/** The phaser's paces, in bars. */
export const PHASER_BARS: readonly number[] = [1, 2, 4, 8];

/** The tempo a pace is worked out at when the song has none. */
export const MODULATION_FALLBACK_BPM = 120;

function secondsPerBeat(bpm: number | null): number {
  return 60 / (bpm && bpm > 0 ? bpm : MODULATION_FALLBACK_BPM);
}

/** Beats in one chorus cycle at `beatsPerBar`. */
function chorusBeats(speed: ChorusSpeed, beatsPerBar: number): number {
  const bar = Math.max(1, beatsPerBar);
  return speed === 'beat' ? 1 : speed === 'twoBeats' ? 2 : speed === 'bar' ? bar : 2 * bar;
}

/** Seconds in one chorus cycle at the song's tempo (or 120 BPM without one). */
export function chorusPeriod(speed: ChorusSpeed, bpm: number | null, beatsPerBar: number): number {
  return chorusBeats(speed, beatsPerBar) * secondsPerBeat(bpm);
}

/** Seconds in one tremolo cycle. */
export function tremoloPeriod(beats: number, bpm: number | null): number {
  return beats * secondsPerBeat(bpm);
}

/** Seconds in one phaser cycle. */
export function phaserPeriod(bars: number, bpm: number | null, beatsPerBar: number): number {
  return bars * Math.max(1, beatsPerBar) * secondsPerBeat(bpm);
}

const seconds = (s: number) => `${Math.round(s * 100) / 100} s`;

/** "1 beat", "2 bars"; with no tempo, its seconds. */
export function chorusSpeedLabel(speed: ChorusSpeed, bpm: number | null, beatsPerBar: number): string {
  if (!(bpm && bpm > 0)) return seconds(chorusPeriod(speed, null, beatsPerBar));
  return { beat: '1 beat', twoBeats: '2 beats', bar: '1 bar', twoBars: '2 bars' }[speed];
}

/** "1/8 note" in 4/4 (a beat is the song's `unit` note); with no tempo, its seconds. */
export function tremoloSpeedLabel(beats: number, bpm: number | null, unit: number): string {
  if (!(bpm && bpm > 0)) return seconds(tremoloPeriod(beats, null));
  const note = unit / beats;
  return note > 1 ? `1/${note} note` : 'Whole note';
}

/** "4 bars"; with no tempo, its seconds. */
export function phaserSpeedLabel(bars: number, bpm: number | null, beatsPerBar: number): string {
  if (!(bpm && bpm > 0)) return seconds(phaserPeriod(bars, null, beatsPerBar));
  return bars === 1 ? '1 bar' : `${bars} bars`;
}

/** The doubler's two placings of the second take, by `spread`. */
export const DOUBLER_PLACE_LABEL = { middle: 'In the middle', spread: 'Spread left and right' } as const;

/** The tremolo's shapes, by `choppy`. */
export const TREMOLO_SHAPE_LABEL = { smooth: 'Smooth', choppy: 'Choppy' } as const;

/** The settings `modulate` and the engine's unit take for one effect (`nativeModulation` in src/core/effects.ts). */
export interface ModulationSettings {
  /** 0 to 1. */
  amount: number;
  /** Seconds in one cycle (Chorus, Tremolo, Phaser). */
  period: number;
  /** Doubler: one copy on each side rather than one in the middle. Tremolo: in steps rather than smooth. */
  option: boolean;
}

/** Where `t` seconds from bar 1 (`cycleTime`) is in a cycle of `period`, rising from 0 to 1 halfway and back to 0. */
export function cycleAt(t: number, period: number): number {
  return period > 0 ? 0.5 - 0.5 * Math.cos((2 * Math.PI * t) / period) : 0;
}

/** How loud a tremolo leaves the track at cycle position `c` (0 to 1): down by most 90% at full Amount. */
export function tremoloGain(c: number, amount: number, choppy: boolean): number {
  const shape = choppy ? Math.min(1, Math.max(0, (c - 0.5) * 6 + 0.5)) : c;
  return 1 - 0.9 * Math.min(1, Math.max(0, amount)) * shape;
}

/** The chorus's delay in seconds at its middle and how far it drifts each way. */
export const CHORUS_DELAY = 0.012;
export const CHORUS_DEPTH = 0.004;
/** The doubler's two copies: how late each is, how far it drifts, and how long each drift takes, in seconds. */
export const DOUBLER_DELAYS = [0.018, 0.027] as const;
export const DOUBLER_DEPTH = 0.0015;
export const DOUBLER_PERIODS = [2.3, 3.1] as const;
/** How loud the doubler's copies are against the track at full Amount. */
const DOUBLER_LEVEL = 0.8;
/** The phaser's sweep, in Hz, how much of its output goes back in, and its stages. */
export const PHASER_LOW = 300;
export const PHASER_HIGH = 3000;
const PHASER_FEEDBACK = 0.4;
const PHASER_STAGES = 4;

/** The longest any copy is late, in seconds: what the delay lines have to hold. */
export const MODULATION_LONGEST = 0.03;

/** The phaser's allpass coefficient at `frequency` Hz and `rate`. */
export function allpassCoefficient(frequency: number, rate: number): number {
  const t = Math.tan((Math.PI * frequency) / rate);
  return (t - 1) / (t + 1);
}

/** A delay line's sample `delay` samples back (fractional, read straight between the two neighbors) from the newest at `at`. */
function readBack(line: Float64Array, at: number, delay: number): number {
  const size = line.length;
  const whole = Math.floor(delay);
  const part = delay - whole;
  const a = line[(((at - whole) % size) + size) % size];
  const b = line[(((at - whole - 1) % size) + size) % size];
  return a + (b - a) * part;
}

/**
 * `channels` (each a channel's samples at `rate`, one or two) through `kind` at `settings`, starting
 * `start` seconds into its cycles (the song time from bar 1, src/core/effects.ts `cycleTime`), as new channels. Off (amount 0) passes the sound through as it is.
 * Mirrored, step for step, by `ModulationKernel.process` in modules/song-audio/ios/Modulation.swift.
 */
export function modulate(kind: ModulationKind, channels: readonly Float32Array[], rate: number, settings: ModulationSettings, start: number): Float32Array[] {
  const amount = Math.min(1, Math.max(0, settings.amount));
  if (amount <= 0 || channels.length === 0) return channels.map((c) => Float32Array.from(c));
  const frames = channels[0].length;
  const out = channels.map(() => new Float32Array(frames));
  const size = Math.ceil(MODULATION_LONGEST * rate) + 4;
  const lines = channels.map(() => new Float64Array(size));
  // The phaser's state, per channel: each stage's last input and output, and the last output fed back.
  const lastIn = channels.map(() => new Float64Array(PHASER_STAGES));
  const lastOut = channels.map(() => new Float64Array(PHASER_STAGES));
  const fed = new Float64Array(channels.length);
  const stereo = channels.length === 2;
  for (let n = 0; n < frames; n++) {
    const t = start + n / rate;
    const at = n % size;
    if (kind === 'tremolo') {
      const g = tremoloGain(cycleAt(t, settings.period), amount, settings.option);
      for (let ch = 0; ch < channels.length; ch++) out[ch][n] = channels[ch][n] * g;
      continue;
    }
    if (kind === 'chorus') {
      for (let ch = 0; ch < channels.length; ch++) {
        const x = channels[ch][n];
        lines[ch][at] = x;
        // The right side a quarter of a cycle behind.
        const c = cycleAt(t - (ch === 1 ? settings.period / 4 : 0), settings.period);
        const delay = (CHORUS_DELAY + CHORUS_DEPTH * (2 * c - 1)) * rate;
        out[ch][n] = x * (1 - 0.5 * amount) + readBack(lines[ch], at, delay) * 0.5 * amount;
      }
      continue;
    }
    if (kind === 'doubler') {
      // Both copies are of the middle (what the two sides share), so a mono part stays one part.
      const middle = stereo ? (channels[0][n] + channels[1][n]) * 0.5 : channels[0][n];
      lines[0][at] = middle;
      const copy = (i: 0 | 1) => readBack(lines[0], at, (DOUBLER_DELAYS[i] + DOUBLER_DEPTH * (2 * cycleAt(t, DOUBLER_PERIODS[i]) - 1)) * rate);
      const first = copy(0);
      const second = settings.option ? copy(1) : first;
      // Two parts together are louder than one: turned down a little to make up for it.
      const level = 1 / (1 + 0.3 * amount);
      for (let ch = 0; ch < channels.length; ch++) {
        const c = ch === 1 ? second : first;
        out[ch][n] = (channels[ch][n] + DOUBLER_LEVEL * amount * c) * level;
      }
      continue;
    }
    // Phaser.
    const frequency = PHASER_LOW * Math.pow(PHASER_HIGH / PHASER_LOW, cycleAt(t, settings.period));
    const k = allpassCoefficient(frequency, rate);
    for (let ch = 0; ch < channels.length; ch++) {
      const x = channels[ch][n];
      let y = x + PHASER_FEEDBACK * fed[ch];
      for (let s = 0; s < PHASER_STAGES; s++) {
        const v = k * y + lastIn[ch][s] - k * lastOut[ch][s];
        lastIn[ch][s] = y;
        lastOut[ch][s] = v;
        y = v;
      }
      fed[ch] = y;
      out[ch][n] = x * (1 - 0.5 * amount) + y * 0.5 * amount;
    }
  }
  return out;
}
