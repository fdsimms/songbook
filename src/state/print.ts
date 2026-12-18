import * as Print from 'expo-print';
import { showChord } from '../core/chords';
import { chordSheetHtml } from '../core/printSheet';
import type { Settings, Song } from '../core/types';

/** Opens the system's print dialog with the song's chord sheet, chords shown as the chord sheet shows them. Saving a PDF is in there too. */
export async function printSong(song: Song, settings: Pick<Settings, 'chordView'>): Promise<void> {
  await Print.printAsync({ html: chordSheetHtml(song, (chord, key) => showChord(chord, settings.chordView, { ...song, key })) });
}
