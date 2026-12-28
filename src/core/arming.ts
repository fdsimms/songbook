import type { Track } from './types';

/**
 * Which track a track's red dot arms, and what Record does with it. A Keys track records what's played on its
 * keyboard as notes, and a Drums track what's tapped on its pads, never the microphone; any other armed track (or
 * none) is where the microphone's recording goes.
 */

/** Whether a recording of sound can go onto the track. */
export function canRecordOnto(track: Track): boolean {
  return !track.reference && !track.drums && !track.notes && !track.isGroup;
}

/** Whether the track has a record button. */
export function canArm(track: Track): boolean {
  return canRecordOnto(track) || (!!(track.notes || track.drums) && !track.reference && !track.isGroup);
}

/** The armed track, split by what recording onto it takes: at most one of `audio`, `keys` and `drums`. */
export function armedOn(tracks: readonly Track[], armed: string): { track: Track | null; audio: Track | null; keys: Track | null; drums: Track | null } {
  const track = tracks.find((t) => t.id === armed) ?? null;
  return { track, audio: track && canRecordOnto(track) ? track : null, keys: track?.notes ? track : null, drums: track?.drums ? track : null };
}

/**
 * What Record does. `open` is the track whose keyboard is open, or null; `roomy` is a window whose drawer
 * keyboard has a Record of its own, so there the main Record only records keys for an armed Keys track.
 */
export function recordWith(keys: Track | null, open: string | null, roomy: boolean): 'keyboard' | 'open keyboard' | 'microphone' {
  if (keys) return open === keys.id ? 'keyboard' : 'open keyboard';
  return open !== null && !roomy ? 'keyboard' : 'microphone';
}
