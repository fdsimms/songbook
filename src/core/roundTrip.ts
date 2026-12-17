import { pickupOf, writeMidiFile } from './midiFile';
import { sectionLabels } from './sectionClip';
import { addTake, exportFileName, sideBySideTitle, takeToNewTrack } from './song';
import { feltName, signatureLabel } from './timeSignature';
import { tempoText } from './timeline';
import type { Song, Take } from './types';

/**
 * Sending a song to another app (Logic, say) and bringing back what was recorded there.
 *
 * Going out, Share's Each track sends the stems (src/core/mixdown.ts `stemsPlan`), all from the song's
 * start, and with them a MIDI file holding the tempo, the time signature and each section as a marker
 * (`tempoFile`), so the other app's bars and markers match the song's.
 *
 * Coming back, each file goes on a track of its own from the song's start (`onNewTracks`), the way Logic
 * exports a project's tracks. Logic exports every track, the stems it was sent included, so a file named
 * like one of this song's stems (`stemName`) is told apart (`sentStem`) and not added unless picked.
 */

/** The tempo as the description says it, counted the way the song is felt: "92", "46 dotted quarters a minute" in 6/8. */
function tempoWords(song: Pick<Song, 'bpm' | 'beatsPerBar' | 'beatUnit'>): string {
  const name = feltName(song);
  return name ? `${tempoText(song)} ${name}s a minute` : tempoText(song);
}

export interface TempoFile {
  /** The row's name in Share: what the file holds. */
  label: string;
  /** What it holds, and what to do with it in Logic. */
  note: string;
}

/**
 * What the MIDI file sent with the stems holds, for the row that offers it. Null when the song has neither
 * a tempo nor a section, which leaves nothing worth a file.
 */
export function tempoFile(song: Pick<Song, 'bpm' | 'beatsPerBar' | 'beatUnit' | 'barOne' | 'sections'>): TempoFile | null {
  const sections = song.sections.length > 0;
  if (!song.bpm && !sections) return null;
  if (!song.bpm) {
    return { label: 'Sections', note: "A MIDI file with each section as a marker. The song has no tempo yet, so another app's bars won't match the song's beats." };
  }
  const tempo = `the tempo (${tempoWords(song)})`;
  const signature = `time signature (${signatureLabel(song)})`;
  const holds = sections ? `${tempo}, ${signature}, and each section as a marker` : `${tempo} and ${signature}`;
  const pickup = pickupOf(song);
  // Logic lines the stems up at its own bar 1, so the time before the song's bar 1 is a bar of its own there.
  const bars = pickup ? ` It starts with a short bar for the time before bar 1, so the song's bar 1 is bar ${pickup.firstBar} in Logic.` : '';
  return { label: sections ? 'Tempo and sections' : 'Tempo', note: `A MIDI file with ${holds}. In Logic, import it first and choose to import its tempo.${bars}` };
}

/** The MIDI file's name, without its extension: beside the stems ("Porch Light - 01 Guitar"), before them. */
export function tempoFileName(title: string): string {
  return exportFileName(`${sideBySideTitle(title)} - Tempo and sections`);
}

/** The MIDI file: no notes, the song's tempo and time signature, and a marker where each section starts. */
export function tempoMidi(song: Pick<Song, 'title' | 'bpm' | 'beatsPerBar' | 'beatUnit' | 'barOne' | 'sections'>): Uint8Array {
  const labels = sectionLabels(song.sections);
  const markers = song.sections.map((s, i) => ({ name: labels[i], at: s.start }));
  return writeMidiFile([], song, song.title, markers);
}

/** A file's name without its extension. */
function bare(fileName: string): string {
  return fileName.replace(/\.[^.]+$/, '');
}

/**
 * "Porch Light - 01 " at the start of a stem of this song (src/core/mixdown.ts `stemName`), or null. A
 * long title is cut in a stem's name (`sideBySideTitle`); a stem sent before it was has the whole title.
 */
function stemPrefix(fileName: string, title: string): RegExpExecArray | null {
  const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const titles = [...new Set([exportFileName(title), sideBySideTitle(title)])].map(escape).join('|');
  return new RegExp(`^(?:${titles}) - \\d{2,} `, 'i').exec(bare(fileName));
}

/** Whether a file is one of this song's own stems, sent out and coming back with the new tracks. */
export function sentStem(fileName: string, title: string): boolean {
  return stemPrefix(fileName, title) !== null;
}

/** A track's name for a file: its name without the extension, and without the song's title and number when it's one of the song's stems. */
export function trackNameOfFile(fileName: string, title: string): string {
  const name = bare(fileName);
  const prefix = stemPrefix(fileName, title);
  return (prefix ? name.slice(prefix[0].length) : name).trim() || 'Imported audio';
}

/** The takes added to the song, each whole on a new track of its own from the song's start, in the order given. */
export function onNewTracks(song: Song, takes: readonly Take[], now: Date): Song {
  return takes.reduce((s, t) => takeToNewTrack(addTake(s, t, now), t.id, now), song);
}

/** How many files Share's Each track makes: each track once, or twice for both sounds, and the MIDI file. */
export function stemFileCount(tracks: number, bothSounds: boolean, withTempo: boolean): number {
  if (tracks === 0) return 0;
  return tracks * (bothSounds ? 2 : 1) + (withTempo ? 1 : 0);
}
