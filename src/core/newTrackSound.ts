import { effectsOf } from './effects';
import { withSavedSound, type FileCopy, type SavedSound } from './savedSounds';
import { newTrack } from './song';
import { STARTING_SOUNDS, withSound, type StartingSound } from './sounds';
import { isStoredId } from './storedNames';
import type { Track } from './types';

/**
 * The Sound button on the Tracks tab's New track row: the sound a recording onto a new track is heard
 * through in wired headphones, and that the track then starts with. The recording itself stays dry, like
 * any other. It stays picked for the next new track (`Settings.newTrackSound`), on this device.
 *
 * One of the sounds that come with Tinpan (src/core/sounds.ts) by its name there, or one of the owner's own
 * (src/core/savedSounds.ts) as `saved:` and its id. Null is as recorded.
 */
export type NewTrackSound = StartingSound | `saved:${string}`;

const SAVED = 'saved:';

export function savedPick(id: string): NewTrackSound {
  return `${SAVED}${id}`;
}

/** The id of the owner's own sound `pick` is, or null for one that comes with Tinpan, or none. */
export function savedIdOf(pick: NewTrackSound | null): string | null {
  return pick?.startsWith(SAVED) ? pick.slice(SAVED.length) : null;
}

export function parseNewTrackSound(raw: unknown): NewTrackSound | null {
  if (typeof raw !== 'string') return null;
  if (raw.startsWith(SAVED)) return isStoredId(raw.slice(SAVED.length)) ? (raw as NewTrackSound) : null;
  return STARTING_SOUNDS.find((s) => s === raw) ?? null;
}

/**
 * The track a recording starts, set to `pick`, made before the recording so the singer is heard through the
 * very effects it lands with (`recordingTracks`, src/core/volume.ts); its name is given as it lands. `saved` is the owner's own
 * sound `pick` names, or null when it's gone, which leaves the track as recorded. `copies` are the sound's
 * plugin settings to copy into the song first, as for `withSavedSound`.
 */
export function startedTrack(pick: NewTrackSound | null, saved: SavedSound | null, songKey: string, newId: () => string, now: Date): { track: Track; copies: FileCopy[] } {
  const track = newTrack('', now);
  if (savedIdOf(pick) !== null) {
    if (!saved) return { track, copies: [] };
    const { changes, copies } = withSavedSound(saved, track, songKey, newId, now);
    return { track: { ...track, ...changes }, copies };
  }
  if (pick === null) return { track, copies: [] };
  return { track: { ...track, effects: withSound(effectsOf(track), pick as StartingSound) }, copies: [] };
}
