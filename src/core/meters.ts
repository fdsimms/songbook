/**
 * The meters on the Layers tab while the song plays: one under each track's buttons and one for the
 * whole mix. The engine reports each one's loudest sample about 20 times a second
 * (modules/song-audio `onMeters`); this decides how that's drawn: the bar's length, the peak mark that
 * holds a moment, and when the mix went over full volume.
 */

import { tooLoud } from './levels';
import { fromDb, toDb } from './loudness';
import { dbChangeLabel } from './volume';

/** How long the peak mark stays at a peak before it starts to fall, in seconds. */
export const PEAK_HOLD = 1.5;
/** How fast the peak mark falls after that, in bar lengths (0 to 1) per second: from the top in 2.5 s. */
export const PEAK_FALL = 0.4;
/** How long a peak that hit the top keeps its mark red, in seconds. */
export const OVER_HOLD = 2;

export interface MeterState {
  /** The loudest sample in the latest report, 0 to 1 (1 is full volume). */
  level: number;
  /** The peak mark: the loudest lately, and when it was reached (seconds, any clock). */
  peak: number;
  peakAt: number;
  /** When the latest report came in, for how far the peak mark has fallen since the last one. */
  at: number;
  /** When it last hit the top, or null. */
  overAt: number | null;
}

export const SILENT_METER: MeterState = { level: 0, peak: 0, peakAt: 0, at: 0, overAt: null };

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
  // Held at its peak for PEAK_HOLD, then falling at a steady speed along the bar (not in raw level,
  // which would crawl at the top and race at the bottom), until the level catches it or it reaches 0.
  const fill = Math.sqrt(prev.peak);
  const fallen = now - prev.peakAt <= PEAK_HOLD ? prev.peak : (Math.max(0, fill - PEAK_FALL * Math.max(0, now - prev.at))) ** 2;
  const newPeak = v >= fallen;
  return {
    level: v,
    peak: newPeak ? v : fallen,
    peakAt: newPeak ? now : prev.peakAt,
    at: now,
    overAt: tooLoud(v) ? now : prev.overAt,
  };
}

/** Whether the meter's peak mark shows red: it hit the top within `OVER_HOLD`. */
export function meterOver(m: MeterState, now: number): boolean {
  return m.overAt !== null && now - m.overAt <= OVER_HOLD;
}

/**
 * The compression meter: how many dB a track's compressor is turning down, as the engine reads it from
 * Apple's compressor (`squeeze` in `onMeters`), whichever sign it comes with. Shown as a bar that's full
 * at `SQUEEZE_FULL` dB, past which a compressor is doing a great deal.
 */
export const SQUEEZE_FULL = 12;

/** dB turned down, from the engine's reading: never negative, never more than the compressor could. */
export function squeezeOf(reading: number): number {
  return Number.isFinite(reading) ? Math.min(60, Math.abs(reading)) : 0;
}

/** How much of the compression meter's bar is filled, 0 to 1. */
export function squeezeFill(db: number): number {
  return Math.min(1, Math.max(0, db / SQUEEZE_FULL));
}

/** "4.2 dB". */
export function squeezeLabel(db: number): string {
  return `${(Math.round(db * 10) / 10).toFixed(1)} dB`;
}

/** The marks on the whole mix's meter, in dB under full volume. */
export const METER_MARKS = [0, -6, -12, -24];

/** How far along a meter's bar a mark sits: where `meterFill` puts a level of `db`. */
export function markFill(db: number): number {
  return meterFill(fromDb(db));
}

/** The loudest sample since the peak number was last cleared, with a report of `level` taken in. */
export function nextHeldPeak(held: number | null, level: number): number {
  return Math.max(held ?? 0, level);
}

/**
 * The number under the whole mix's meter: the held peak, or "Mix" when nothing has played since it was
 * cleared. At full volume it's "Over": the engine's readings stop there, so there's no amount to give.
 */
export function peakLabel(held: number | null): string {
  if (held === null) return 'Mix';
  if (tooLoud(held)) return 'Over';
  return held > 0 ? dbChangeLabel(toDb(held)) : 'Silent';
}
