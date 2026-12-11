import { transposeKey } from './chords';

/**
 * Slowing a song down, or moving it to another key, to practice along with it. Playback only: the
 * recordings don't change, and recording, the click on its own and Share mix always go at the song's
 * real speed and key (`playbackSpeed`). The engine's time-pitch effect (Apple's, as for reverb) does
 * the sound; what it's given is decided here.
 */

export interface Practice {
  /** 1 is as recorded; 0.75 is three quarters of the speed, at the same pitch. */
  speed: number;
  /** Half steps up (or down, negative), at the same speed. */
  shift: number;
}

export const AS_RECORDED: Practice = { speed: 1, shift: 0 };

export const SPEED_MIN = 0.5;
export const SPEED_MAX = 1.25;
export const SPEED_STEP = 0.05;
/** As far as the key moves either way: past this a voice sounds like someone else's. */
export const SHIFT_MAX = 6;

export function isAsRecorded(p: Practice): boolean {
  return p.speed === 1 && p.shift === 0;
}

/** The speed moved by `by` steps, kept to whole steps between the least and the most. */
export function nudgeSpeed(speed: number, by: number): number {
  const steps = Math.round(speed / SPEED_STEP) + by;
  return Math.min(SPEED_MAX, Math.max(SPEED_MIN, Math.round(steps * SPEED_STEP * 100) / 100));
}

export function nudgeShift(shift: number, by: number): number {
  return Math.min(SHIFT_MAX, Math.max(-SHIFT_MAX, Math.round(shift + by)));
}

/** What the engine plays at: a rate (1 is real time) and a pitch change in cents. */
export interface NativeSpeed {
  rate: number;
  cents: number;
}

/**
 * The speed for what is about to play. Only playing the song (or a loop of it) and playing a take are
 * changed. A recording isn't: a layer sung over slowed playback would land in the wrong place and the
 * wrong key. Nor is the click played on its own, which has its own tempo.
 */
export function playbackSpeed(p: Practice, what: 'song' | 'take' | 'click' | 'record'): NativeSpeed {
  if (what === 'click' || what === 'record') return { rate: 1, cents: 0 };
  return { rate: p.speed, cents: p.shift * 100 };
}

/** "75%". */
export function speedLabel(speed: number): string {
  return `${Math.round(speed * 100)}%`;
}

/** "Up 2 half steps", "Down 1 half step", "Original key". */
export function shiftLabel(shift: number): string {
  if (shift === 0) return 'Original key';
  const n = Math.abs(shift);
  return `${shift > 0 ? 'Up' : 'Down'} ${n} half ${n === 1 ? 'step' : 'steps'}`;
}

/** The key the song sounds in once shifted ("A" for "G" up 2), or empty when the song has no key. */
export function shiftedKey(key: string, shift: number): string {
  return key.trim() ? transposeKey(key, shift) : '';
}
