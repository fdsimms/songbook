import { AUDIO_FILE } from './library';

/**
 * Audio files chosen in the Files picker (src/state/pickAudio.ts): which Tinpan can use, and what to
 * say about the rest. The picker offers any audio type, so a file with an extension the engine can't
 * read (a .band project, a .mid) is told apart here, by the same pattern the song folders use.
 */

export interface PickedFile {
  /** Where the picker copied it, a plain path rather than a file:// URL. */
  path: string;
  /** Its name in Files, with the extension. */
  name: string;
}

export function splitPicked(files: PickedFile[]): { usable: PickedFile[]; skipped: PickedFile[] } {
  return { usable: files.filter((f) => AUDIO_FILE.test(f.name)), skipped: files.filter((f) => !AUDIO_FILE.test(f.name)) };
}

/** What to tell the person about files that weren't added, or null when every one was. */
export function skippedMessage(skipped: PickedFile[]): string | null {
  if (skipped.length === 0) return null;
  const names = skipped.map((f) => f.name).join(', ');
  const which = skipped.length === 1 ? `${names} isn't` : `${names} aren't`;
  return `${which} an audio file Tinpan can use. It reads m4a, caf, wav, aif, aiff, mp3, aac and flac. In GarageBand, use Share, then Song to Files, to make one.`;
}

/** A file:// URL from the picker as a path: the engine and the files module take paths. */
export function pathOfUri(uri: string): string {
  return decodeURI(uri.replace(/^file:\/\//, ''));
}
