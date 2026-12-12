/**
 * The meters on the Layers tab while the song plays: one under each track's buttons and one for the
 * whole mix. The engine reports each one's loudest sample about 20 times a second
 * (modules/song-audio `onMeters`); this decides how that's drawn: the bar's length, the peak mark that
 * holds a moment, and when the mix went over full volume.
 */

import { tooLoud } from './levels';

/** How long the peak mark stays at a peak before following the level down, in seconds. */
export const PEAK_HOLD = 1.5;
/** How long a peak that hit the top keeps its mark red, in seconds. */
export const OVER_HOLD = 2;

export interface MeterState {
  /** The loudest sample in the latest report, 0 to 1 (1 is full volume). */
  level: number;
  /** The peak mark: the loudest lately, and when it was reached (seconds, any clock). */
  peak: number;
  peakAt: number;
  /** When it last hit the top, or null. */
  overAt: number | null;
}

export const SILENT_METER: MeterState = { level: 0, peak: 0, peakAt: 0, overAt: null };

/**
 * How far along a meter's bar is for a level: its square root, as the recording meter has it, so quiet
 * parts still show.
 */
export function meterFill(level: number): number {
  return Math.min(1, Math.sqrt(Math.max(0, level)));
}

/** The meter after a report of `level` at time `now`. */
export function nextMeter(prev: MeterState, level: number, now: number): MeterState {
  const v = Math.max(0, level);
  const newPeak = v >= prev.peak || now - prev.peakAt > PEAK_HOLD;
  return {
    level: v,
    peak: newPeak ? v : prev.peak,
    peakAt: newPeak ? now : prev.peakAt,
    overAt: tooLoud(v) ? now : prev.overAt,
  };
}

/** Whether the meter's peak mark shows red: it hit the top within `OVER_HOLD`. */
export function meterOver(m: MeterState, now: number): boolean {
  return m.overAt !== null && now - m.overAt <= OVER_HOLD;
}
