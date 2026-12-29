import { errorDetail } from '../core/failure';
import { newId } from '../core/id';
import { savedIdOf, startedTrack, type NewTrackSound } from '../core/newTrackSound';
import type { Song, Track } from '../core/types';
import { newTrack } from '../core/song';
import { asGuitarTrack, guitarIsOn } from './guitar';
import type { Storage } from './storage';
import { savedSound } from './useSavedSounds';

/**
 * The new track a recording is about to make, with the sound picked for it (src/core/newTrackSound.ts) and that
 * sound's plugin settings already copied into the song. A sound that can't be used never stops a recording: the
 * track starts as recorded, and `problem` says why. While the guitar is on, that's what's recorded, so it starts with the
 * guitar's own sound whatever is picked.
 */
export async function newTrackStart(pick: NewTrackSound | null, song: Song, storage: Storage | null): Promise<{ track: Track; problem: string | null }> {
  const now = new Date();
  if (guitarIsOn()) return asGuitarTrack(newTrack('', now), song);
  const id = savedIdOf(pick);
  const plain = () => startedTrack(null, null, song.key, () => newId(now), now).track;
  if (id === null) return { track: startedTrack(pick, null, song.key, () => newId(now), now).track, problem: null };
  if (!storage) return { track: plain(), problem: null };
  const saved = await savedSound(storage, id);
  const { track, copies } = startedTrack(pick, saved, song.key, () => newId(now), now);
  try {
    if (saved) await storage.library.copySoundFiles(saved.id, song.id, copies);
    return { track, problem: null };
  } catch (e) {
    return { track: plain(), problem: `Couldn't use ${saved!.name}, so the new track is as recorded. ${errorDetail(e)}` };
  }
}
