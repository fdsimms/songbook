import { PLAYS_ON_WINDOW_MS, playsOn, type OutputChange } from '../core/output';
import type { StopReason } from '../../modules/song-audio';

/** When playback went on by itself after the output changed lately (`Date.now()`), across every screen. */
let playedOn: number[] = [];

/**
 * Whether what was playing when the engine stopped itself starts again from where it was: only for a
 * change of output that `playsOn` (src/core/output.ts) allows. Call it once per stop, from whichever
 * screen owns what was playing (never for a recording); a true answer is counted as playing going on.
 */
export function playsOnAfter(e: { reason: StopReason } & OutputChange): boolean {
  if (e.reason !== 'route') return false;
  const now = Date.now();
  if (!playsOn(e, playedOn, now)) return false;
  playedOn = [...playedOn.filter((t) => now - t < PLAYS_ON_WINDOW_MS), now];
  return true;
}
