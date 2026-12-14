/**
 * A louder version of a take: every sample scaled by one gain so the loudest one lands at `BOOST_PEAK_DB`.
 * One gain for every channel keeps a stereo take's balance, and a gain that puts the peak under full
 * scale can't clip. The engine only reads the samples and writes the file (src/state/boost.ts).
 */

import type { Take } from './types';

/** Where the loudest sample ends up, in dB below full scale. */
export const BOOST_PEAK_DB = -1;

/** A take whose loudest sample is quieter than this (dB below full scale) is silence, not a quiet voice. */
export const SILENCE_DB = -70;

/** Within this many dB of the target, a take is already as loud as a louder version would make it. */
const ALREADY_LOUD_DB = 0.5;

/** The longest take a louder version is made from. */
export const MAX_BOOST_SECONDS = 600;

/** Why a louder version can't be made of this take, or null when it can. */
export function boostRefusal(take: Pick<Take, 'name' | 'duration'>): string | null {
  return take.duration > MAX_BOOST_SECONDS ? `${take.name} is longer than ${MAX_BOOST_SECONDS / 60} minutes, the longest take a louder version can be made from.` : null;
}

/** The loudest sample of any channel, 0 to 1 (0 for no samples). */
export function peakOf(channels: readonly Float32Array[]): number {
  let peak = 0;
  for (const ch of channels) {
    for (let i = 0; i < ch.length; i++) {
      const v = Math.abs(ch[i]);
      if (v > peak) peak = v;
    }
  }
  return peak;
}

/** How far a peak (0 to 1) is below full scale, in dB; -Infinity for none. */
export function peakDb(peak: number): number {
  return peak > 0 ? 20 * Math.log10(peak) : -Infinity;
}

/** What a louder version of a take would be, before any sample is changed. */
export type BoostPlan = { ok: true; gain: number; gainDb: number } | { ok: false; reason: string };

/** The gain that brings a take whose loudest sample is `peak` to `BOOST_PEAK_DB`, or why there isn't one. */
export function boostPlan(peak: number, takeName: string): BoostPlan {
  const db = peakDb(peak);
  if (db < SILENCE_DB) return { ok: false, reason: `${takeName} is silent, so there is nothing to make louder.` };
  const gainDb = BOOST_PEAK_DB - db;
  if (gainDb < ALREADY_LOUD_DB) return { ok: false, reason: `${takeName} is already as loud as a louder version would make it.` };
  return { ok: true, gain: Math.pow(10, gainDb / 20), gainDb };
}

/** The channels with every sample scaled by `gain`; the take's own arrays are left as they were. */
export function boostSamples(channels: readonly Float32Array[], gain: number): Float32Array[] {
  return channels.map((ch) => {
    const out = new Float32Array(ch.length);
    for (let i = 0; i < ch.length; i++) out[i] = ch[i] * gain;
    return out;
  });
}

export function boostedTakeName(source: Pick<Take, 'name'>): string {
  return `${source.name} (louder)`;
}

export function boostedTakeNote(source: Pick<Take, 'name'>, gainDb: number): string {
  return `Made from ${source.name}, turned up ${Math.round(gainDb)} dB.`;
}
