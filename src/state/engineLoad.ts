import type { NativeClip } from '../../modules/song-audio';
import type { Segment } from '../core/loop';
import type { Run } from '../core/run';
import type { Click, ScheduledClip } from '../core/timeline';

/**
 * What the engine (one for the whole app) has loaded, so a song screen's transport can skip loading
 * the same clips again. It lives here rather than in each transport because another screen can load
 * something else in between: a song opened over this one, the Scraps screen, measuring the delay.
 * Anything that calls the engine's `load` itself sets this to null afterward.
 */
let held: string | null = null;

export function engineHolds(key: string): boolean {
  return held === key;
}

export function engineLoaded(key: string | null): void {
  held = key;
  run = null;
}

/**
 * The run of a song the engine was last started on, with everything queued for it, so an edit made while it
 * plays can be told from what is playing already (src/state/runs.ts `changeRun`). Here too, since a song
 * goes on playing after its screen is closed and is edited again once it's reopened.
 */
export interface EngineRun {
  run: Run;
  schedule: readonly ScheduledClip[];
  /** The clips as the engine has them, in the order `segments` count them. */
  clips: readonly NativeClip[];
  segments: readonly Segment[];
  /** The run time each clip's player started at. */
  since: readonly number[];
  clicks: readonly Click[];
  /** The tracks the engine has chains for. */
  tracks: readonly string[];
}

let run: EngineRun | null = null;

export function engineRun(): EngineRun | null {
  return run;
}

/** Null when what's started isn't a song that can be edited while it plays (a take on its own, the click, a grain of scrubbing). */
export function engineRuns(next: EngineRun | null): void {
  run = next;
}
