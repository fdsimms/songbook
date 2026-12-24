import { Directory, File, Paths } from 'expo-file-system';
import { errorDetail } from '../core/failure';
import { newId } from '../core/id';
import { pathOfUri, type PickedFile } from '../core/pickedAudio';
import { folderContents, type FolderContents, type FolderEntry } from '../core/soundFolder';

/**
 * A folder picked in Files, read where it is. iOS lets the app into it until another folder is picked or
 * the app closes. Nothing in it is changed: a sound is copied into the app's cache before it's played or
 * added, since adding moves the file it's given.
 */

export interface SoundFolder {
  uri: string;
  name: string;
}

const readable = (name: string) => {
  try {
    return decodeURIComponent(name);
  } catch {
    return name;
  }
};

/** Shows the Files folder picker; null when it's closed without a choice. */
export async function pickSoundFolder(): Promise<SoundFolder | null> {
  try {
    const picked = await Directory.pickDirectoryAsync();
    return { uri: picked.uri, name: readable(picked.name) };
  } catch (e) {
    if (/cancel/i.test(errorDetail(e))) return null;
    throw e;
  }
}

export function readSoundFolder(uri: string): FolderContents {
  const entries = new Directory(uri).list().map((item): FolderEntry => ({ uri: item.uri, name: readable(item.name), isFolder: item instanceof Directory }));
  return folderContents(entries);
}

/** A copy of `sound` in the cache, under its own name, to play or to hand to `importDrumSounds`. */
export async function copyToCache(sound: FolderEntry): Promise<PickedFile> {
  const folder = new Directory(Paths.cache, 'sound-folder', newId(new Date()));
  folder.create({ intermediates: true });
  const to = new File(folder, sound.name);
  await new File(sound.uri).copy(to);
  return { path: pathOfUri(to.uri), name: sound.name };
}
