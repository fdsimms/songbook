import * as Clipboard from 'expo-clipboard';
import * as DocumentPicker from 'expo-document-picker';
import { exportFileName } from '../core/song';
import { decodeText } from '../core/textFile';

/** The web preview's text files (src/state/textFiles.ts is the app's): the browser's file picker, a download and the clipboard. */

export interface PickedText {
  name: string;
  text: string;
}

export async function pickTextFile(): Promise<PickedText | null> {
  const result = await DocumentPicker.getDocumentAsync({ type: '*/*' });
  if (result.canceled || result.assets.length === 0) return null;
  const asset = result.assets[0];
  const buffer = asset.file ? await asset.file.arrayBuffer() : await (await fetch(asset.uri)).arrayBuffer();
  return { name: asset.name, text: decodeText(new Uint8Array(buffer)) };
}

export async function shareTextFile(text: string, name: string, ext: string): Promise<void> {
  const url = URL.createObjectURL(new Blob([text], { type: 'text/plain' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = `${exportFileName(name)}.${ext}`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export async function shareText(text: string): Promise<void> {
  await Clipboard.setStringAsync(text);
}
