import { gridRefusal, type RecordingsOnGrid } from './gridChange';
import { barOneOf } from './grid';
import { bringInMidi, meterLine, notesBeforeStart, notesFromMidi, quarterSeconds, type BringInHow, type MidiPart, type MidiRead } from './midiFile';
import { freeName } from './noteEntry';
import { KEYS_TRACK_NAME } from './noteSound';
import { newNoteTrack } from './noteTrack';
import { addTrack, editSong } from './song';
import { feltTempo, storedTempo, tempoLabel, tempoRangeOf, tempoRangeText } from './timeline';
import { beatUnitOf, feltBeats, MAX_BEATS, signatureLabel, UNITS } from './timeSignature';
import type { Song, Track } from './types';

/**
 * A MIDI file brought into the song (src/core/midiFile.ts reads it): each part on a Keys track of its own or all
 * of them on one, and the file's tempo and time signature taken by the song when the person says so. All of it is
 * one change (`bringInFile`), so one Undo takes it all back. What the sheet shows before (src/ui/song/MidiFileSheet.tsx)
 * is worked out by the same functions.
 *
 * With a track for each part, the Keys track the file was opened from is left alone when it has notes, and takes the
 * first part and its name when it has none, so no empty track is left behind (the owner's choice, 30 December 2026,
 * over always leaving it alone or always adding the first part to it).
 */

type Grid = Pick<Song, 'bpm' | 'beatsPerBar' | 'beatUnit' | 'barOne'>;

/** The file with only the parts at `picked`. */
export function onlyParts(read: MidiRead, picked: readonly number[]): MidiRead {
  const parts = read.parts.filter((_, i) => picked.includes(i));
  // The file's own list, not the parts' joined, so its order is kept.
  const wanted = new Set(parts.flatMap((p) => p.notes));
  return { ...read, parts, notes: read.notes.filter((n) => wanted.has(n)) };
}

/** The Keys track the file was opened from while it has no notes, which the first part goes on. */
export function emptyKeys(song: Pick<Song, 'tracks'>, trackId: string | null): Track | null {
  const track = song.tracks.find((t) => t.id === trackId);
  return track?.notes && track.notes.notes.length === 0 ? track : null;
}

/** The name each part's track gets: the file's name for it, or "Keys", numbered when the song or an earlier part has that name. */
export function partNames(song: Pick<Song, 'tracks'>, parts: readonly MidiPart[], trackId: string | null): string[] {
  const empty = emptyKeys(song, trackId);
  const taken = new Set(song.tracks.filter((t) => t !== empty).map((t) => t.name));
  return parts.map((p) => {
    const name = freeName(p.name ?? KEYS_TRACK_NAME, taken);
    taken.add(name);
    return name;
  });
}

// ==== The file's tempo ====

/** The file's tempo and time signature as a song has them, or why it can't have them. */
export interface FileGrid {
  /** What the song takes, or null when it can't. */
  changes: { bpm: number; beatsPerBar: number; beatUnit?: number } | null;
  /** Whether the song takes it unless the person says otherwise: only when it has no tempo of its own. */
  on: boolean;
  /** What it is, and how it differs from the song's or the file's own, a fact a line. */
  lines: string[];
}

/** The file's tempo offered to the song; null when the file has none, or the song is already at it. */
export function fileGrid(read: Pick<MidiRead, 'tempo' | 'meters'>, song: Grid & Pick<Song, 'tracks'>): FileGrid | null {
  if (!read.tempo) return null;
  const declared = read.meters[0];
  if (declared && (declared.beats > MAX_BEATS || !(UNITS as readonly number[]).includes(declared.unit))) {
    return { changes: null, on: false, lines: [`The file is in ${declared.beats}/${declared.unit}, which a song in Tinpan can't be in.`] };
  }
  const meter = declared ? { beatsPerBar: declared.beats, beatUnit: declared.unit } : { beatsPerBar: song.beatsPerBar, beatUnit: song.beatUnit };
  // The song's tempo counts the beat it's felt in: the dotted quarter in 6/8 (`feltTempo`).
  const felt = ((60 / read.tempo.quarterSeconds) * (beatUnitOf(meter) / 4)) / feltBeats(meter);
  const bpm = storedTempo(meter, felt);
  const said = `${tempoLabel({ ...meter, bpm })}${declared ? ` in ${signatureLabel(meter)}` : ''}`;
  const { low, high } = tempoRangeOf(meter);
  const shown = feltTempo({ ...meter, bpm })!;
  if (shown < low || shown > high) return { changes: null, on: false, lines: [`The file is at ${said}. ${tempoRangeText(meter)}`] };
  const changes = { bpm, ...meter };
  if (song.bpm === bpm && signatureLabel(song) === signatureLabel(meter)) return null;
  const refusal = song.bpm ? gridRefusal(song, changes) : null;
  const lines = [said];
  if (Math.abs(felt - shown) >= 0.05) lines.push(`Rounded from ${Math.round(felt * 10) / 10} BPM in the file.`);
  lines.push(song.bpm ? `The song is at ${tempoLabel(song)} in ${signatureLabel(song)}.` : 'The song has no tempo yet.');
  if (read.tempo.changes) lines.push('The file changes tempo partway. A song has one tempo, so this is the one it starts at.');
  if (refusal) lines.push(refusal);
  return { changes: refusal ? null : changes, on: !song.bpm && !refusal, lines };
}

/**
 * The song at the file's tempo and time signature. A song with no tempo and nowhere set for bar 1 has it after the
 * file's pickup, as long as the pickup is at that tempo, so none of the pickup's notes would start before the song does.
 */
export function withFileGrid(song: Song, read: Pick<MidiRead, 'barOne'>, changes: NonNullable<FileGrid['changes']>, recordings: RecordingsOnGrid, now: Date): Song {
  const pickup = !song.bpm && barOneOf(song) === 0 ? read.barOne : null;
  // Up to the next millisecond, the finest bar 1 is kept in, and never down past the pickup's first note.
  const barOne = pickup ? Math.ceil((pickup.seconds / pickup.quarterSeconds) * quarterSeconds(changes)! * 1000 - 1e-6) / 1000 : null;
  return editSong(song, barOne ? { ...changes, barOne } : changes, now, recordings);
}

// ==== Bringing it in ====

export interface MidiPlan {
  /** Which of the file's parts, by their place in `MidiRead.parts`. */
  picked: readonly number[];
  /** A track for each part, or all of them on the track the file was opened from. */
  to: 'tracks' | 'track';
  /** The Keys track the file was opened from; null from the Tracks tab, which always makes new ones. */
  trackId: string | null;
  /** On the one track: added to the notes it has, or in their place. */
  how: BringInHow;
  /** The tempo the song takes from the file; null to leave the song's. */
  grid: FileGrid['changes'];
}

/** What a plan comes to on the song as it is: the song at the tempo picked, the parts that go in, and the notes that don't. */
function worked(song: Song, read: MidiRead, plan: MidiPlan, recordings: RecordingsOnGrid, now: Date) {
  const at = plan.grid ? withFileGrid(song, read, plan.grid, recordings, now) : song;
  const file = onlyParts(read, plan.picked);
  const into = song.tracks.find((t) => t.id === plan.trackId && t.notes) ?? null;
  // A part with nothing but notes from before the song's start makes no track.
  const parts = plan.picked.filter((i) => notesBeforeStart(onlyParts(read, [i]), at) < read.parts[i].notes.length);
  return { at, file, into, parts, early: notesBeforeStart(file, at) };
}

/** The song with the file brought in as planned: one change, for one Undo. */
export function bringInFile(song: Song, read: MidiRead, plan: MidiPlan, recordings: RecordingsOnGrid, now: Date): Song {
  const { at, file, into, parts } = worked(song, read, plan, recordings, now);
  if (parts.length === 0) return song;
  if (plan.to === 'track' && into) return bringInMidi(at, into.id, file, plan.how, now);
  const names = partNames(song, read.parts, plan.trackId);
  const empty = emptyKeys(song, plan.trackId);
  return parts.reduce((out, i, k) => {
    const notes = notesFromMidi(onlyParts(read, [i]), at, now);
    if (k === 0 && empty) return { ...out, tracks: out.tracks.map((t) => (t.id === empty.id ? { ...t, name: read.parts[i].name ? names[i] : t.name, notes: { ...t.notes!, notes } } : t)), updatedAt: now.toISOString() };
    const track = newNoteTrack(names[i], now);
    return addTrack(out, { ...track, notes: { notes } }, now);
  }, at);
}

const noteCount = (n: number): string => (n === 1 ? '1 note' : `${n} notes`);

/** What isn't brought in, a line each, before (`done` false) or after: drum notes, and notes that would start before the song does, as with a pickup longer than the time the song has before its bar 1. */
function leftOutLines(drums: number, early: number, done: boolean): string[] {
  const not = (n: number) => (done ? (n === 1 ? "wasn't added" : "weren't added") : n === 1 ? 'is left out' : 'are left out');
  const lines: string[] = [];
  if (drums > 0) lines.push(`${drums === 1 ? '1 drum note' : `${drums} drum notes`} ${not(drums)} (MIDI channel 10).`);
  if (early > 0) lines.push(`${noteCount(early)} ${not(early)} because ${early === 1 ? 'it' : 'they'} would start before the song does. Move bar 1 later in Song details to make room.`);
  return lines;
}

/** Whether there's anything to ask or say before the file goes in, so the sheet opens. */
export function asksFirst(song: Song, read: MidiRead, trackId: string | null): boolean {
  if (read.notes.length === 0) return trackId === null;
  if (read.parts.length > 1 || fileGrid(read, song)) return true;
  // From the Tracks tab nothing is said after, so what's left out is said first.
  return trackId === null ? read.drums > 0 || notesBeforeStart(read, song) > 0 : !emptyKeys(song, trackId);
}

/** The sheet's button, and the lines over it that say what the plan does and leaves out. */
export function planText(song: Song, read: MidiRead, plan: MidiPlan, fileName: string, now: Date): { button: string; ready: boolean; lines: string[] } {
  const { at, file, into, parts, early } = worked(song, read, plan, 'stay', now);
  const bars = parts.length > 0 ? meterLine(read, at, fileName) : null;
  const lines = [...(read.notes.length === 0 ? [`${fileName} has no notes to add.`] : []), ...leftOutLines(read.drums, early, false), ...(bars ? [bars] : [])];
  if (parts.length === 0) return { button: 'Pick a part', ready: false, lines };
  if (plan.to === 'track' && into) {
    const count = noteCount(file.notes.length - early);
    return { button: plan.how === 'replace' && !emptyKeys(song, into.id) ? `Replace with ${count}` : `Add ${count}`, ready: true, lines };
  }
  const empty = emptyKeys(song, plan.trackId);
  if (empty) return { button: parts.length === 1 ? 'Bring in 1 part' : `Bring in ${parts.length} parts`, ready: true, lines: [`${partNames(song, read.parts, plan.trackId)[parts[0]]} goes on this track, since it has no notes.`, ...lines] };
  return { button: parts.length === 1 ? 'Add 1 track' : `Add ${parts.length} tracks`, ready: true, lines };
}

/** What bringing in the file did, a line each, for under the Notes card's buttons. `song` is as it was before. */
export function broughtInFileLines(song: Song, read: MidiRead, plan: MidiPlan, fileName: string, now: Date): string[] {
  const { at, file, into, parts, early } = worked(song, read, plan, 'stay', now);
  const count = noteCount(file.notes.length - early);
  const bars = parts.length > 0 ? meterLine(read, at, fileName) : null;
  const did =
    parts.length === 0
      ? `${fileName} has no notes to add.`
      : plan.to === 'track' && into
        ? plan.how === 'replace' && !emptyKeys(song, into.id)
          ? `Replaced the notes with ${count} from ${fileName}.`
          : `Added ${count} from ${fileName}.`
        : parts.length === 1
          ? `Added ${partNames(song, read.parts, plan.trackId)[parts[0]]} from ${fileName} on its own track.`
          : `Added ${parts.length} parts from ${fileName}, each on its own track.`;
  return [did, ...(plan.grid && parts.length > 0 ? [`The song is now at ${tempoLabel(at)} in ${signatureLabel(at)}.`] : []), ...leftOutLines(read.drums, early, true), ...(bars ? [bars] : [])];
}
