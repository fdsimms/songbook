/**
 * Turning a take up. A finished recording from the phone's own microphone plays turned up (`Take.db`,
 * worked out by `recordingBoostDb`) with its file left exactly as recorded: iOS offers no level control
 * for the iPhone's microphone, and a recording would otherwise play far quieter than anything else.
 * Louder, under Make a new version, is the other way: every sample scaled by one gain into a new take, so the
 * loudest one lands at `BOOST_PEAK_DB`. One gain for every channel keeps a stereo take's balance, and a
 * gain that puts the peak under full scale can't clip. The engine only reads the samples and writes the
 * file (src/state/boost.ts).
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

/** Seconds of audio per loudness window, for telling a lone spike from the level a take is played at. */
export const WINDOW_SECONDS = 0.05;

/** The share of the loudest windows left out when judging how loud a take is: a spike is a window or two. */
const SPIKE_SHARE = 0.005;

/** A loudest sample this many dB above the level the rest of the take is played at is a spike, not the take. */
export const SPIKE_DB = 6;

/** The most a take is turned up when a spike is limited, so a recording of mostly silence isn't turned into hiss. */
export const MAX_SPIKE_BOOST_DB = 50;

/** The loudest sample of each `WINDOW_SECONDS` of the take, across channels. */
export function windowPeaks(channels: readonly Float32Array[], rate: number): number[] {
  const size = Math.max(1, Math.round(rate * WINDOW_SECONDS));
  const length = channels.reduce((n, ch) => Math.max(n, ch.length), 0);
  const out: number[] = [];
  for (let from = 0; from < length; from += size) {
    let peak = 0;
    for (const ch of channels) {
      for (let i = from; i < Math.min(ch.length, from + size); i++) peak = Math.max(peak, Math.abs(ch[i]));
    }
    out.push(peak);
  }
  return out;
}

/**
 * How loud the take is played, ignoring its loudest few windows (a thump from tapping Record or
 * bumping the phone): the loudest of the windows that remain, 0 to 1.
 */
export function playedPeak(windows: readonly number[]): number {
  if (windows.length === 0) return 0;
  const sorted = [...windows].sort((a, b) => a - b);
  const left = Math.max(1, Math.ceil(windows.length * SPIKE_SHARE));
  return sorted[Math.max(0, sorted.length - 1 - left)];
}

/**
 * Turns the channels up by `gain` and keeps every sample at or under `ceiling` (0 to 1) by turning the
 * sound down around the few loud moments, starting a little before them and easing back after, instead
 * of clipping them. One gain across every channel, so a stereo take keeps its balance.
 */
export function limitSamples(channels: readonly Float32Array[], rate: number, gain: number, ceiling: number): Float32Array[] {
  const block = Math.max(1, Math.round(rate * 0.005));
  const length = channels.reduce((n, ch) => Math.max(n, ch.length), 0);
  const blocks = Math.ceil(length / block);
  // What each block needs, before any smoothing.
  const need: number[] = [];
  for (let b = 0; b < blocks; b++) {
    let peak = 0;
    for (const ch of channels) {
      for (let i = b * block; i < Math.min(ch.length, (b + 1) * block); i++) peak = Math.max(peak, Math.abs(ch[i]) * gain);
    }
    need.push(peak > ceiling ? ceiling / peak : 1);
  }
  // The lowest need within 2R blocks, then averaged over R: every block within R of a loud one ends up
  // at or under what that one needs, and the curve between them has no steps.
  const R = 10;
  const lowest = need.map((_, b) => {
    let v = 1;
    for (let k = Math.max(0, b - 2 * R); k <= Math.min(blocks - 1, b + 2 * R); k++) v = Math.min(v, need[k]);
    return v;
  });
  const curve = lowest.map((_, b) => {
    let sum = 0;
    let n = 0;
    for (let k = Math.max(0, b - R); k <= Math.min(blocks - 1, b + R); k++) {
      sum += lowest[k];
      n++;
    }
    return sum / n;
  });
  return channels.map((ch) => {
    const out = new Float32Array(ch.length);
    for (let i = 0; i < ch.length; i++) {
      // Linear between the centers of the two blocks the sample sits between.
      const at = (i + 0.5) / block - 0.5;
      const b = Math.min(blocks - 1, Math.max(0, Math.floor(at)));
      const next = Math.min(blocks - 1, b + 1);
      const t = Math.min(1, Math.max(0, at - b));
      out[i] = ch[i] * gain * (curve[b] * (1 - t) + curve[next] * t);
    }
    return out;
  });
}

/** A take turned up (`boostPlan`, or `limitSamples` when a spike would have held it back), or why it can't be. */
export type BoostResult = { ok: true; channels: Float32Array[]; gainDb: number } | { ok: false; reason: string };

/**
 * The channels as a louder version of the take: the loudest sample at `BOOST_PEAK_DB`. A take whose
 * loudest sample is a lone spike (a thump from tapping Record) is turned up by how loud it is played
 * instead, with the spike turned down so it doesn't clip, because the spike alone would leave it as
 * quiet as it was.
 */
export function boostTake(channels: readonly Float32Array[], rate: number, takeName: string): BoostResult {
  const peak = peakOf(channels);
  const played = playedPeak(windowPeaks(channels, rate));
  if (peakDb(peak) - peakDb(played) > SPIKE_DB) {
    const plan = boostPlan(played, takeName);
    if (plan.ok) {
      const gainDb = Math.min(plan.gainDb, MAX_SPIKE_BOOST_DB);
      return { ok: true, channels: limitSamples(channels, rate, Math.pow(10, gainDb / 20), Math.pow(10, BOOST_PEAK_DB / 20)), gainDb };
    }
    // What is played is silent: nothing to turn up, whatever the spike was.
    if (peakDb(played) < SILENCE_DB) return plan;
  }
  const plan = boostPlan(peak, takeName);
  return plan.ok ? { ok: true, channels: boostSamples(channels, plan.gain), gainDb: plan.gainDb } : plan;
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

// ==== A recording's own level ====

/**
 * The most a recording plays turned up (`Take.db`), in dB. A clip plays through one gain stage set to its
 * own volume and its take's together, which goes no higher than `MOST_CLIP_STAGE_DB` (src/core/timeline.ts).
 */
export const MAX_TAKE_DB = 24;

/** A take's own level (`Take.db`) as it plays: a number in 0 to `MAX_TAKE_DB`, 0 for none or anything unreadable. */
export function takeDbOf(take: { db?: number } | null | undefined): number {
  const db = take?.db;
  return typeof db === 'number' && Number.isFinite(db) ? Math.max(0, Math.min(MAX_TAKE_DB, db)) : 0;
}

/** The `db` a take stores for `db`, to a tenth: absent (undefined) for 0, so a take that isn't turned up reads back as it was. */
export function storedTakeDb(db: number): number | undefined {
  const value = Math.round(takeDbOf({ db }) * 10) / 10;
  return value > 0 ? value : undefined;
}

/**
 * `take` set to play as loud as `from` does: a version made from a recording turned up as it plays
 * (`Take.db`) keeps that level, since its samples are the recording's own. Null for a sound made new
 * (a synth version, a pad, a louder version) whose samples already have their level.
 */
export function withLevelOf<T extends { db?: number }>(take: T, from: { db?: number } | null): T {
  const db = from ? storedTakeDb(takeDbOf(from)) : undefined;
  return db !== undefined ? { ...take, db } : take;
}

/**
 * How far a finished recording plays turned up, in dB, so its loudest sample lands at `BOOST_PEAK_DB`, from
 * the loudest sample of each `WINDOW_SECONDS` of it (the engine's `peaks`, at the file's own rate). A lone
 * spike (a thump from tapping Record) doesn't hold it back: the level the rest is played at decides, and the
 * spike plays over full scale, where the meters show it as clipping. Nothing is limited or written: the
 * file stays as recorded. 0 for a silent recording or one already that loud; at most `MAX_TAKE_DB`.
 */
export function recordingBoostDb(windows: readonly number[]): number {
  const peak = windows.reduce((m, v) => Math.max(m, Number.isFinite(v) ? Math.abs(v) : 0), 0);
  const played = playedPeak(windows);
  const spike = peakDb(peak) - peakDb(played) > SPIKE_DB;
  // What is played is silent: nothing to turn up, whatever the spike was.
  if (spike && peakDb(played) < SILENCE_DB) return 0;
  const plan = boostPlan(spike ? played : peak, 'Recording');
  return plan.ok ? Math.round(Math.min(MAX_TAKE_DB, plan.gainDb) * 10) / 10 : 0;
}
