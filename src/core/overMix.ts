import { fromDb, toDb } from './loudness';
import { editTrack, replaceClip } from './song';
import { setClipDb } from './timeline';
import { LEAST_VOLUME_DB } from './volume';
import type { Song } from './types';

/**
 * What to do when the mix goes over full volume. The engine reports each track's loudest sample along
 * with the mix's (`onMeters`), so while the mix is at the top the app adds up how loud each track was
 * (`tallyOver`), and the loudest is the one to look at (`loudestOver`). What to offer for it is
 * `overAdvice`: take off a boost the track already has, or else turn it down `OVER_CUT_DB`.
 *
 * The meter can't say how far over the mix went (its samples stop at full volume), so the cut is a
 * fixed step and the person plays the song again to hear whether it was enough.
 */

/** How far the offered cut turns the loudest track down, in dB. */
export const OVER_CUT_DB = 3;
/** A boost smaller than this, in dB, is rounding, not something the person set. */
const NO_BOOST_DB = 0.05;

/** Each track's levels added up over the reports where the mix was at the top, by track id. */
export type OverTally = Readonly<Record<string, number>>;

/** `tally` after one report in which the mix was at the top: each track's level is added to its sum. */
export function tallyOver(tally: OverTally, levels: Readonly<Record<string, number>>): OverTally {
  const next: Record<string, number> = { ...tally };
  for (const [id, level] of Object.entries(levels)) {
    if (level > 0) next[id] = (next[id] ?? 0) + level;
  }
  return next;
}

/** The track that was loudest across the tally, or null when none was heard. The earlier id wins a tie. */
export function loudestOver(tally: OverTally): string | null {
  let best: string | null = null;
  let most = 0;
  for (const [id, sum] of Object.entries(tally)) {
    if (sum > most) {
      best = id;
      most = sum;
    }
  }
  return best;
}

export interface OverAdvice {
  trackId: string;
  /** What was found about the track, as one line. */
  text: string;
  /** The button that fixes it. */
  label: string;
  /** What the screen says once the fix is made. */
  done: string;
  /** What the fix does. */
  fix: 'cut' | 'trackBoost' | 'clipBoost';
}

const CHECK = 'Play the song again to check.';
const tenth = (n: number) => String(Math.round(n * 10) / 10);

/**
 * What to offer for the track the mix went over on, or null when the song no longer has it (it was
 * deleted since) or it is silent. A boost the track already has comes first, since taking it off is
 * the cleaner fix; with both a track boost and clip boosts, the bigger one is named.
 */
export function overAdvice(song: Song, trackId: string): OverAdvice | null {
  const track = song.tracks.find((t) => t.id === trackId);
  if (!track || !(track.volume > 0)) return null;
  const trackDb = toDb(track.volume);
  const boosted = track.clips.filter((c) => (c.db ?? 0) > NO_BOOST_DB);
  const clipDb = Math.max(0, ...boosted.map((c) => c.db ?? 0));
  if (trackDb > NO_BOOST_DB && trackDb >= clipDb) {
    return { trackId, fix: 'trackBoost', text: `${track.name} is turned up ${tenth(trackDb)} dB.`, label: `Set ${track.name} back to 0 dB`, done: `${track.name} is back at 0 dB. ${CHECK}` };
  }
  if (boosted.length === 1) {
    return { trackId, fix: 'clipBoost', text: `A clip on ${track.name} is turned up ${tenth(clipDb)} dB.`, label: 'Set the clip back to 0 dB', done: `The clip is back at 0 dB. ${CHECK}` };
  }
  if (boosted.length > 1) {
    return { trackId, fix: 'clipBoost', text: `${boosted.length} clips on ${track.name} are turned up.`, label: 'Set them back to 0 dB', done: `The clips are back at 0 dB. ${CHECK}` };
  }
  return { trackId, fix: 'cut', text: `${track.name} is the loudest when it goes over.`, label: `Turn ${track.name} down ${OVER_CUT_DB} dB`, done: `${track.name} is ${OVER_CUT_DB} dB quieter. ${CHECK}` };
}

/** The song with `advice` carried out: one change, so one undo. */
export function applyOverAdvice(song: Song, advice: OverAdvice, now: Date): Song {
  const track = song.tracks.find((t) => t.id === advice.trackId);
  if (!track) return song;
  if (advice.fix === 'trackBoost') return editTrack(song, track.id, { volume: 1 }, now);
  if (advice.fix === 'clipBoost') {
    return track.clips.reduce((s, c) => ((c.db ?? 0) > NO_BOOST_DB ? replaceClip(s, setClipDb(c, 0), now) : s), song);
  }
  const db = Math.max(LEAST_VOLUME_DB, Math.round((toDb(track.volume) - OVER_CUT_DB) * 10) / 10);
  return editTrack(song, track.id, { volume: fromDb(db) }, now);
}
