import * as DocumentPicker from 'expo-document-picker';
import { exportFileName } from '../core/song';

/** The web preview's MIDI files (src/state/midiFiles.ts is the app's): the browser's file picker and a download. */

export interface PickedMidi {
  name: string;
  bytes: Uint8Array;
}

export async function pickMidiFile(): Promise<PickedMidi | null> {
  const result = await DocumentPicker.getDocumentAsync({ type: ['audio/midi', 'audio/x-midi', '.mid', '.midi'] });
  if (result.canceled || result.assets.length === 0) return null;
  const asset = result.assets[0];
  const buffer = asset.file ? await asset.file.arrayBuffer() : await (await fetch(asset.uri)).arrayBuffer();
  return { name: asset.name, bytes: new Uint8Array(buffer) };
}

export async function shareMidiFile(bytes: Uint8Array, name: string): Promise<void> {
  const url = URL.createObjectURL(new Blob([new Uint8Array(bytes)], { type: 'audio/midi' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = `${exportFileName(name)}.mid`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** The web preview shares no stems, so it never writes one beside them (src/state/share.ts). */
export async function saveMidiFile(): Promise<string> {
  throw new Error('Sharing tracks works in the iPhone and Mac app.');
}
