import type { NativeMix } from '../../modules/song-audio';
import { soundMix, trackOfSound } from '../core/guitar';
import { newId } from '../core/id';
import { withPluginPaths } from '../core/plugins';
import { withSavedSound } from '../core/savedSounds';
import type { Scrap } from '../core/scraps';
import { editTrack, newTrack, takeToNewTrack } from '../core/song';
import type { Song } from '../core/types';
import { ONE_TRACK } from './playback';
import type { Storage } from './storage';

/** What's done with the sound a scrap was recorded with on the Guitar tab (`Scrap.sound`): hearing the scrap through it, and taking it into a song. */

/** The effects a scrap plays through on its own: the sound the guitar had when it was recorded. Undefined for one with none. */
export function scrapMix(storage: Storage, scrap: Scrap): NativeMix | undefined {
  const { sound } = scrap;
  if (!sound) return undefined;
  const mix = soundMix(trackOfSound(sound), ONE_TRACK, { bpm: scrap.bpm ?? null, beatsPerBar: 4 });
  return withPluginPaths([{ ...mix, plugins: mix.plugins ?? [] }], (file) => storage.library.soundFile(sound.id, file))[0];
}

/**
 * How a take made from `scrap` goes into `song`: on a track of its own with the scrap's sound, whose plugins' settings are copied into
 * the song's folder here, before the song names them. Null for a scrap with none, whose take is left for the person to put where they want it.
 */
export async function scrapTrack(storage: Storage, song: Pick<Song, 'id' | 'key'>, scrap: Scrap, now: Date): Promise<((song: Song, takeId: string) => Song) | null> {
  const { sound } = scrap;
  if (!sound) return null;
  const { changes, copies } = withSavedSound(sound, newTrack('', now), song.key, () => newId(now), now);
  await storage.library.copySoundFiles(sound.id, song.id, copies);
  return (s, takeId) => {
    const placed = takeToNewTrack(s, takeId, now);
    return placed === s ? s : editTrack(placed, placed.tracks[placed.tracks.length - 1].id, changes, now);
  };
}
