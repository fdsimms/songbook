/**
 * Transient shaper: turns the start of each note up or down, and what rings after it, without a
 * threshold, so it works the same on a quiet part and a loud one. On a track, an effect in its chain
 * (src/core/effects.ts), after compression.
 *
 * How: two followers track the loudness of the sound, one that reacts in about a millisecond and one
 * that takes about 25 ms to rise. While a note is starting the fast one is ahead of the slow one; while
 * it dies away the slow one is ahead. The gap between them, in dB, says which part of the note this
 * moment is and how far into it (`DIFF_RANGE` dB is the most that counts). Attack turns the start up or
 * down by up to `MAX_GAIN_DB` in proportion to how far ahead the fast follower is, and Sustain does the
 * same for the tail, in proportion to how far behind. At 0 for both, the gain is exactly 1. The two
 * channels are listened to together (the louder of the pair), so a stereo part keeps its picture. It
 * looks at nothing ahead of the sound, so it adds no delay.
 *
 * modules/song-audio/ios/TransientShaper.swift (`TransientShaperKernel.process`) runs `shapeTransients`
 * on every sample. Change one, change the other: nothing compiles or runs the Swift but a device build.
 */

/** How far each follower reacts, in milliseconds: the fast one rises and falls quickly, the slow one rises over a note's start. */
export const FAST_ATTACK_MS = 1;
export const FAST_RELEASE_MS = 20;
export const SLOW_ATTACK_MS = 25;
export const SLOW_RELEASE_MS = 100;

/** The gap between the followers, in dB, at which a setting has its full effect. */
export const DIFF_RANGE = 12;

/** The most a setting at its limit turns a part up or down, in dB. */
export const MAX_GAIN_DB = 12;

/** The quietest level the followers are read at, so silence reads as no gap rather than a huge one. */
export const FLOOR = 1e-5;

/** Where the two settings start when the effect is turned on: a sharper start, the tail as it was. */
export const TRANSIENT_START = { attack: 0.5, sustain: 0 };

export interface TransientShaper {
  on: boolean;
  /** -1 (start turned down) to 1 (start turned up). */
  attack: number;
  /** -1 (tail turned down) to 1 (tail turned up). */
  sustain: number;
}

const signed = (v: unknown, fallback: number) => (typeof v === 'number' && Number.isFinite(v) ? Math.min(1, Math.max(-1, v)) : fallback);

/** A transient shaper as read from a song file: on only when it says so, each setting within -1 to 1. */
export function parseTransientShaper(raw: unknown, fallback: TransientShaper): TransientShaper {
  const r = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  return { on: r.on === true, attack: signed(r.attack, fallback.attack), sustain: signed(r.sustain, fallback.sustain) };
}

/** What a setting reads as on its slider: "Unchanged", "Up 40%" or "Down 40%". */
export function shapeLabel(v: number): string {
  const pct = Math.round(Math.abs(v) * 100);
  if (pct === 0) return 'Unchanged';
  return `${v > 0 ? 'Up' : 'Down'} ${pct}%`;
}

/** The numbers the engine's transient shaper unit takes (`TransientShaperUnit.set`). */
export interface NativeTransientShaper {
  transientShaperOn: boolean;
  transientShaperAttack: number;
  transientShaperSustain: number;
}

export function nativeTransientShaper(s: TransientShaper): NativeTransientShaper {
  return { transientShaperOn: s.on, transientShaperAttack: Math.round(s.attack * 1000) / 1000, transientShaperSustain: Math.round(s.sustain * 1000) / 1000 };
}

/** One follower's step coefficient for a time in milliseconds at `rate`: the share of its old value kept each sample. */
export function followerCoefficient(ms: number, rate: number): number {
  return Math.exp(-1 / (ms * 0.001 * rate));
}

/** The gain, in dB, for a gap `diffDb` between the fast and slow followers. */
export function shapeGainDb(diffDb: number, attack: number, sustain: number): number {
  const up = Math.min(Math.max(diffDb, 0), DIFF_RANGE) / DIFF_RANGE;
  const down = Math.min(Math.max(-diffDb, 0), DIFF_RANGE) / DIFF_RANGE;
  return (attack * up + sustain * down) * MAX_GAIN_DB;
}

/**
 * Shapes `channels` (each a channel's samples at `rate`) and returns new ones, the same length and not
 * late. Each sample the louder of the channels' levels feeds both followers (rising at the attack
 * coefficient, falling at the release one), their gap in dB goes through `shapeGainDb`, and every
 * channel is multiplied by the same gain. Mirrored, step for step, by `TransientShaperKernel.process` in
 * modules/song-audio/ios/TransientShaper.swift.
 */
export function shapeTransients(channels: readonly Float32Array[], rate: number, attack: number, sustain: number): Float32Array[] {
  const fastUp = followerCoefficient(FAST_ATTACK_MS, rate);
  const fastDown = followerCoefficient(FAST_RELEASE_MS, rate);
  const slowUp = followerCoefficient(SLOW_ATTACK_MS, rate);
  const slowDown = followerCoefficient(SLOW_RELEASE_MS, rate);
  const length = channels.reduce((m, c) => Math.max(m, c.length), 0);
  const outs = channels.map((c) => new Float32Array(c.length));
  let fast = 0;
  let slow = 0;
  for (let i = 0; i < length; i++) {
    let level = 0;
    for (const c of channels) if (i < c.length) level = Math.max(level, Math.abs(c[i]));
    const fk = level > fast ? fastUp : fastDown;
    fast = fk * fast + (1 - fk) * level;
    const sk = level > slow ? slowUp : slowDown;
    slow = sk * slow + (1 - sk) * level;
    const diff = 20 * Math.log10(Math.max(fast, FLOOR)) - 20 * Math.log10(Math.max(slow, FLOOR));
    const gain = Math.pow(10, shapeGainDb(diff, attack, sustain) / 20);
    channels.forEach((c, k) => {
      if (i < c.length) outs[k][i] = c[i] * gain;
    });
  }
  return outs;
}
