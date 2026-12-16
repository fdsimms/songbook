/**
 * Auto-wah: a resonant band of sound that moves with how hard the part is played, the quack of a wah
 * pedal without the pedal. On a track, an effect in its chain (src/core/effects.ts).
 *
 * How: a follower tracks the loudness of the sound (rising in `ATTACK_MS`, falling in `RELEASE_MS`),
 * turned up by Sensitivity (`wahDrive`, up to `MOST_DRIVE_DB`) and capped at 1. That position sets the
 * centre of a band-pass between `LOWEST` and `HIGHEST` Hz on a log scale (`wahFrequency`): Up opens it
 * as the part gets louder, Down closes it. Resonance narrows the band (`wahQ`). The band-pass is a
 * state-variable filter in the trapezoidal form, which stays stable while its frequency moves every
 * sample, and its band output is scaled to pass the centre at the level it came in. Amount blends it with
 * the untouched sound. The two channels are listened to together (the louder of the pair), so both move
 * as one; each keeps its own filter. It adds no delay.
 *
 * modules/song-audio/ios/AutoWah.swift (`AutoWahKernel.process`) runs `autoWah` on every sample.
 * Change one, change the other: nothing compiles or runs the Swift but a device build.
 */

/** How fast the follower rises and falls, in milliseconds. */
export const ATTACK_MS = 5;
export const RELEASE_MS = 80;

/** The lowest and highest centre of the band, in Hz. */
export const LOWEST = 300;
export const HIGHEST = 3000;

/** How far Sensitivity at its most turns the follower up, in dB. */
export const MOST_DRIVE_DB = 30;

/** The band's Q with Resonance at 0 and at 1. */
export const LEAST_Q = 1;
export const MOST_Q = 8;

export type WahDirection = 'up' | 'down';
export const WAH_DIRECTIONS: readonly WahDirection[] = ['up', 'down'];
export const WAH_DIRECTION_LABEL: Record<WahDirection, string> = { up: 'Opens up', down: 'Closes down' };

/** Where the settings start when the effect is turned on: a clear quack that opens on the louder notes. */
export const AUTO_WAH_START = { sensitivity: 0.5, resonance: 0.5, direction: 'up' as WahDirection, amount: 0.8 };

export interface AutoWah {
  on: boolean;
  /** 0 to 1: how much the playing moves the band. */
  sensitivity: number;
  /** 0 to 1: how narrow and ringing the band is. */
  resonance: number;
  direction: WahDirection;
  /** 0 to 1: how much of the wah is heard against the original. */
  amount: number;
}

const unit = (v: unknown, fallback: number) => (typeof v === 'number' && Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : fallback);

/** An auto-wah as read from a song file: on only when it says so, each setting within its range. */
export function parseAutoWah(raw: unknown, fallback: AutoWah): AutoWah {
  const r = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  return {
    on: r.on === true,
    sensitivity: unit(r.sensitivity, fallback.sensitivity),
    resonance: unit(r.resonance, fallback.resonance),
    direction: WAH_DIRECTIONS.includes(r.direction as WahDirection) ? (r.direction as WahDirection) : fallback.direction,
    amount: unit(r.amount, fallback.amount),
  };
}

/** How far the follower is turned up for a Sensitivity, in dB. */
export function wahDrive(sensitivity: number): number {
  return Math.round(Math.min(1, Math.max(0, sensitivity)) * MOST_DRIVE_DB * 10) / 10;
}

/** The band's Q for a Resonance. */
export function wahQ(resonance: number): number {
  return Math.round((LEAST_Q + (MOST_Q - LEAST_Q) * Math.min(1, Math.max(0, resonance))) * 100) / 100;
}

/** The centre of the band, in Hz, for the follower's level `env`, turned up by `driveDb` and moving `up` or not. */
export function wahFrequency(env: number, driveDb: number, up: boolean): number {
  const p = Math.min(1, Math.max(0, env) * Math.pow(10, driveDb / 20));
  return LOWEST * Math.pow(HIGHEST / LOWEST, up ? p : 1 - p);
}

/** The numbers the engine's auto-wah unit takes (`AutoWahUnit.set`). */
export interface NativeAutoWah {
  autoWahOn: boolean;
  autoWahDrive: number;
  autoWahQ: number;
  autoWahUp: boolean;
  autoWahMix: number;
}

export function nativeAutoWah(w: AutoWah): NativeAutoWah {
  return { autoWahOn: w.on, autoWahDrive: wahDrive(w.sensitivity), autoWahQ: wahQ(w.resonance), autoWahUp: w.direction === 'up', autoWahMix: Math.round(w.amount * 1000) / 1000 };
}

/**
 * Runs `channels` (each a channel's samples at `rate`) through the wah and returns new ones, the same
 * length and not late. Each sample the louder of the channels feeds the follower, which sets the band's
 * centre (`wahFrequency`); each channel's state-variable filter takes it, its band output times 1/Q is
 * the wah, and `mix` blends that with the input. Mirrored, step for step, by `AutoWahKernel.process` in
 * modules/song-audio/ios/AutoWah.swift.
 */
export function autoWah(channels: readonly Float32Array[], rate: number, driveDb: number, q: number, up: boolean, mix: number): Float32Array[] {
  const rise = Math.exp(-1 / (ATTACK_MS * 0.001 * rate));
  const fall = Math.exp(-1 / (RELEASE_MS * 0.001 * rate));
  const k = 1 / q;
  const length = channels.reduce((m, c) => Math.max(m, c.length), 0);
  const outs = channels.map((c) => new Float32Array(c.length));
  const ic1 = channels.map(() => 0);
  const ic2 = channels.map(() => 0);
  let env = 0;
  for (let i = 0; i < length; i++) {
    let level = 0;
    for (const c of channels) if (i < c.length) level = Math.max(level, Math.abs(c[i]));
    const coef = level > env ? rise : fall;
    env = coef * env + (1 - coef) * level;
    const g = Math.tan((Math.PI * wahFrequency(env, driveDb, up)) / rate);
    const a1 = 1 / (1 + g * (g + k));
    const a2 = g * a1;
    const a3 = g * a2;
    channels.forEach((c, ch) => {
      if (i >= c.length) return;
      const x = c[i];
      const v3 = x - ic2[ch];
      const v1 = a1 * ic1[ch] + a2 * v3;
      const v2 = ic2[ch] + a2 * ic1[ch] + a3 * v3;
      ic1[ch] = 2 * v1 - ic1[ch];
      ic2[ch] = 2 * v2 - ic2[ch];
      outs[ch][i] = x * (1 - mix) + k * v1 * mix;
    });
  }
  return outs;
}
