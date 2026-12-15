import * as DocumentPicker from 'expo-document-picker';
import { File, Paths } from 'expo-file-system';
import { Share } from 'react-native';
import { pathOfUri } from '../core/pickedAudio';
import { exportFileName } from '../core/song';

/**
 * A MIDI file picked from Files, read as bytes, and a Keys track's notes written to one and shared
 * (src/core/midiFile.ts makes and reads the bytes). The picker copies the file into the app's cache, so
 * nothing reads the original; the shared file is written to the cache too. src/state/midiFiles.web.ts is
 * the web preview's.
 */

export interface PickedMidi {
  name: string;
  bytes: Uint8Array;
}

/** Shows the Files picker for one MIDI file; null when it's closed without a choice. */
export async function pickMidiFile(): Promise<PickedMidi | null> {
  const result = await DocumentPicker.getDocumentAsync({ type: ['audio/midi', 'audio/x-midi'], copyToCacheDirectory: true });
  if (result.canceled || result.assets.length === 0) return null;
  const asset = result.assets[0];
  const file = new File(asset.uri);
  try {
    return { name: asset.name, bytes: await file.bytes() };
  } finally {
    try {
      file.delete();
    } catch {
      // The picker's copy in the cache goes with the cache anyway.
    }
  }
}

async function writtenMidi(bytes: Uint8Array, name: string): Promise<File> {
  const file = new File(Paths.cache, `${exportFileName(name)}.mid`);
  if (file.exists) file.delete();
  file.create();
  await file.write(bytes);
  return file;
}

/** Writes `bytes` as "<name>.mid" and opens the share sheet with it. */
export async function shareMidiFile(bytes: Uint8Array, name: string): Promise<void> {
  const file = await writtenMidi(bytes, name);
  await Share.share({ url: file.uri, title: name });
}

/** Writes `bytes` as "<name>.mid" in the cache, for sharing with other files, and returns its path. */
export async function saveMidiFile(bytes: Uint8Array, name: string): Promise<string> {
  return pathOfUri((await writtenMidi(bytes, name)).uri);
}
