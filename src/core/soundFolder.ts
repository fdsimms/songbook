/**
 * A folder of sounds picked in Files, as the list to hear and add from shows it (src/ui/song/SoundFolderSheet.tsx):
 * its folders, then the audio files in it. A file iCloud hasn't downloaded shows up as a hidden stand-in
 * (`.name.wav.icloud`), which is counted so the list can say what it's missing.
 */

import { AUDIO_FILE } from './library';

export interface FolderEntry {
  uri: string;
  name: string;
  isFolder: boolean;
}

export interface FolderContents {
  folders: FolderEntry[];
  sounds: FolderEntry[];
  /** Audio files that aren't on this device yet. */
  notDownloaded: number;
}

export function folderContents(entries: readonly FolderEntry[]): FolderContents {
  const byName = (a: FolderEntry, b: FolderEntry) => a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' });
  const shown = entries.filter((e) => !e.name.startsWith('.'));
  return {
    folders: shown.filter((e) => e.isFolder).sort(byName),
    sounds: shown.filter((e) => !e.isFolder && AUDIO_FILE.test(e.name)).sort(byName),
    notDownloaded: entries.filter((e) => e.name.startsWith('.') && e.name.endsWith('.icloud') && AUDIO_FILE.test(e.name.slice(0, -'.icloud'.length))).length,
  };
}

/** The line under the list when some sounds aren't on this device, or null. */
export function notDownloadedLine(count: number): string | null {
  if (count === 0) return null;
  return `${count} ${count === 1 ? "sound in this folder isn't" : "sounds in this folder aren't"} downloaded. Download ${count === 1 ? 'it' : 'them'} in Files, then open the folder again.`;
}

export function addSoundsTitle(count: number): string {
  return count === 0 ? 'Add sounds' : `Add ${count} ${count === 1 ? 'sound' : 'sounds'}`;
}
