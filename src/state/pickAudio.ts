import * as DocumentPicker from 'expo-document-picker';
import { SongAudio } from '../../modules/song-audio';
import { inboxDetails, takeName } from '../core/inbox';
import { newId } from '../core/id';
import { join } from '../core/library';
import { pathOfUri, splitPicked, type PickedFile } from '../core/pickedAudio';
import { newScrap, type Scrap } from '../core/scraps';
import type { Take } from '../core/types';
import type { Storage } from './storage';

/** Whether this build can import audio from Files (not the web preview, which has no engine to read it). */
export const canPickAudioFiles = !!SongAudio;

/**
 * Shows the Files picker for one or more audio files. The picker copies each into the app's cache,
 * and what's returned is that copy, so moving it into place never touches the original. Empty when
 * the picker is closed without a choice.
 */
export async function pickAudioFiles(): Promise<PickedFile[]> {
  const result = await DocumentPicker.getDocumentAsync({ type: 'audio/*', multiple: true, copyToCacheDirectory: true });
  if (result.canceled) return [];
  return result.assets.map((a) => ({ path: pathOfUri(a.uri), name: a.name }));
}

/**
 * Puts each file in the share inbox, where the song list offers to start a song with it or add it to
 * one (`useInbox`). Returns how many were put there; the rest weren't audio Tinpan can use.
 */
export async function importToInbox(storage: Storage, picked: PickedFile[], now: Date): Promise<number> {
  const root = storage.inboxRoot;
  if (!root) throw new Error('Importing works in the iPhone and Mac app.');
  const { usable } = splitPicked(picked);
  await storage.files.makeDir(root);
  for (const file of usable) {
    const id = newId(now);
    const ext = /\.(\w+)$/.exec(file.name)?.[1]?.toLowerCase() ?? 'm4a';
    await storage.files.move(file.path, join(root, `${id}.${ext}`));
    await storage.files.writeText(join(root, `${id}.json`), inboxDetails(takeName(file.name) || file.name, now));
  }
  return usable.length;
}

/**
 * Moves each file into the song's folder and returns a take for it, named after the file (or by
 * `nameOf`), in the order they were picked. The caller adds the takes to the song as it is then (`addTake`).
 */
export async function importAsTakes(storage: Storage, songId: string, picked: PickedFile[], now: Date, nameOf: (file: PickedFile) => string = (file) => takeName(file.name) || 'Imported audio'): Promise<Take[]> {
  if (!SongAudio) throw new Error('Importing works in the iPhone and Mac app.');
  const takes: Take[] = [];
  for (const file of splitPicked(picked).usable) {
    const duration = await SongAudio.duration(file.path);
    takes.push(await storage.library.importRecording(songId, file.path, duration, nameOf(file), now));
  }
  return takes;
}

/**
 * Moves each file into the rummage bin as a scrap with the recording and the file's name as its
 * words, in the order they were picked. The recording is kept as it is (never made louder), and each
 * scrap is saved as soon as its file is in place, so a failure part way loses nothing already added.
 */
export async function importAsScraps(storage: Storage, picked: PickedFile[], now: Date): Promise<Scrap[]> {
  if (!SongAudio) throw new Error('Importing works in the iPhone and Mac app.');
  const scraps: Scrap[] = [];
  for (const file of splitPicked(picked).usable) {
    const duration = await SongAudio.duration(file.path);
    const scrap = newScrap(takeName(file.name), [], now);
    const audio = await storage.library.importScrapRecording(scrap.id, file.path);
    const saved = { ...scrap, audio, duration };
    await storage.library.saveScrap(saved, null);
    scraps.push(saved);
  }
  return scraps;
}
