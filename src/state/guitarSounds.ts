import { GUITAR_SONG, needsMaking, pickedSound, savedSoundPicked, savedTrackId, soundSaved, withNames, withSoundPutBack, withoutDeleted, type GuitarChoice } from '../core/guitar';
import { newId } from '../core/id';
import { soundFromTrack, type SavedSound } from '../core/savedSounds';
import { changeGuitar, currentGuitar, guitarLibraries } from './guitar';

/**
 * Picking the Guitar tab's sounds and keeping them (src/core/guitar.ts). A saved sound is a file in the songs folder, like a track's,
 * and its plugins' settings are copied into the guitar's own folder before its song names them, and back out when one is saved.
 */

/** Picks a sound. One saved with a name is made into the guitar's own track the first time, or again when it was saved again since. */
export async function pickGuitarSound(choice: Pick<GuitarChoice, 'id' | 'saved'>): Promise<void> {
  const guitar = currentGuitar();
  if (!guitar) return;
  if (choice.saved && needsMaking(guitar, choice.saved)) return remake(choice.saved);
  changeGuitar((g) => ({ ...g, sound: choice.id }));
}

async function remake(sound: SavedSound): Promise<void> {
  const libraries = guitarLibraries();
  const guitar = currentGuitar();
  if (!libraries || !guitar) return;
  const made = savedSoundPicked(guitar, sound, newId, new Date());
  await libraries.songs.copySoundFiles(sound.id, GUITAR_SONG, made.copies, libraries.guitar);
  const track = made.guitar.song.tracks.find((t) => t.id === savedTrackId(sound.id))!;
  // Onto the guitar as it is now: a knob turned while the files were copied keeps its place.
  changeGuitar((g) => ({
    ...g,
    sound: track.id,
    song: { ...g.song, tracks: [...g.song.tracks.filter((t) => t.id !== track.id), track] },
    from: { ...g.from, [track.id]: made.guitar.from[track.id] },
  }));
}

/** Puts the picked sound back to how it comes, or to how it was saved. */
export async function putBackGuitarSound(trackId: string, saved: SavedSound | null): Promise<void> {
  if (saved) return remake(saved);
  changeGuitar((g) => withSoundPutBack(g, trackId));
}

/** Saves the picked sound as it is now, as a new one called `name` or over `was`. Resolves with it, for the list. */
export async function saveGuitarSound(name: string, was: SavedSound | null): Promise<SavedSound | null> {
  const libraries = guitarLibraries();
  const guitar = currentGuitar();
  if (!libraries || !guitar) return null;
  const track = pickedSound(guitar);
  const { sound, copies } = soundFromTrack(track, was?.id ?? newId(), name, new Date());
  const kept: SavedSound = { ...sound, guitar: true };
  await libraries.songs.saveSound(kept, GUITAR_SONG, copies, libraries.guitar);
  changeGuitar((g) => soundSaved(g, track, kept));
  return kept;
}

/** Follows the saved sounds as they're read: new names, and tracks of ones deleted here or on another device taken away. `all` is false while some couldn't be read: one still downloading isn't gone. */
export function followSavedSounds(sounds: readonly SavedSound[], all: boolean): void {
  changeGuitar((g) => withNames(all ? withoutDeleted(g, sounds) : g, sounds));
}
