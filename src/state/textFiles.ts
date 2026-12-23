import * as DocumentPicker from 'expo-document-picker';
import { File, Paths } from 'expo-file-system';
import { Share } from 'react-native';
import { exportFileName } from '../core/song';
import { decodeText } from '../core/textFile';

/** A song written as text: one picked from Files, and one written to a file and shared. src/state/textFiles.web.ts is the web preview's. */

export interface PickedText {
  name: string;
  text: string;
}

/**
 * Shows the Files picker for one file and reads it as text; null when it's closed without a choice. Every
 * file can be picked, since iOS has no type for ".cho" and would gray it out; one that isn't text is refused.
 */
export async function pickTextFile(): Promise<PickedText | null> {
  const result = await DocumentPicker.getDocumentAsync({ type: '*/*', copyToCacheDirectory: true });
  if (result.canceled || result.assets.length === 0) return null;
  const asset = result.assets[0];
  const file = new File(asset.uri);
  try {
    return { name: asset.name, text: decodeText(await file.bytes()) };
  } finally {
    try {
      file.delete();
    } catch {
      // The picker's copy in the cache goes with the cache anyway.
    }
  }
}

/** Writes `text` as "<name>.<ext>" and opens the share sheet with it. */
export async function shareTextFile(text: string, name: string, ext: string): Promise<void> {
  const file = new File(Paths.cache, `${exportFileName(name)}.${ext}`);
  if (file.exists) file.delete();
  file.create();
  await file.write(text);
  await Share.share({ url: file.uri, title: name });
}

/** Opens the share sheet with `text` itself, to paste into a message. */
export async function shareText(text: string, title: string): Promise<void> {
  await Share.share({ message: text, title });
}
