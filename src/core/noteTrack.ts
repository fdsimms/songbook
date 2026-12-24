import { newId } from './id';
import { parsePlugins } from './plugins';
import { SYNTH_VOICES, type SynthVoice } from './synth';
import { gridSeconds, nearestOnGrid, swingApplies } from './tighten';
import type { Note, NoteTrack, Song, Track } from './types';

/**
 * Note tracks. A note track is an ordinary `Track` with `notes` set, as a Drums track is one with `drums`
 * set: its volume, pan, effects, sends, group, mute and solo, volume lines and mix versions are the track's
 * own, so none of them is written twice. A later change makes the notes into a take with an instrument
 * (as src/core/drums.ts does for beats), and the engine plays that file.
 *
 * Every time is seconds from the song's start, like a clip's. A note's id comes from `newId`, so two
 * devices that each add notes keep all of them when the song is merged (src/core/merge.ts, `mergeNotes`).
 * Every operation here returns the list in order (by start, then pitch), and a note that wouldn't change
 * is returned as it was, so an edit that changes nothing leaves no step in the undo history.
 */

export const LOWEST_PITCH = 0;
export const HIGHEST_PITCH = 127;
export const MIDDLE_C = 60;
export const DEFAULT_VELOCITY = 90;
/** The shortest a note can be, in seconds: shorter would be a click. */
export const MIN_NOTE_LENGTH = 0.02;

const clamp = (n: number, low: number, high: number): number => Math.min(high, Math.max(low, n));

/** A pitch as a whole MIDI number in range. */
export function clampPitch(pitch: number): number {
  return clamp(Math.round(pitch), LOWEST_PITCH, HIGHEST_PITCH);
}

/** A velocity as a whole number, 1 to 127. */
export function clampVelocity(velocity: number): number {
  return clamp(Math.round(velocity), 1, 127);
}

/** Notes in the order every edit leaves them: by start, then pitch, then id so the order never depends on who merged. */
export function sortNotes(notes: readonly Note[]): Note[] {
  return [...notes].sort((a, b) => a.start - b.start || a.pitch - b.pitch || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
}

/** A note with every field in range: a start before 0 is 0, a length under `MIN_NOTE_LENGTH` is that. */
export function tidyNote(n: Note): Note {
  return { id: n.id, pitch: clampPitch(n.pitch), start: Math.max(0, n.start), length: Math.max(MIN_NOTE_LENGTH, n.length), velocity: clampVelocity(n.velocity) };
}

// ==== The track ====

/** The sound a note track plays on until one is chosen: rounded and gentle, so the first thing heard is not a buzz. */
export const DEFAULT_NOTE_VOICE: SynthVoice = 'soft';

/** The synth sound a note track plays on. */
export function voiceOf(track: Pick<Track, 'notes'> | undefined): SynthVoice {
  return track?.notes?.voice ?? DEFAULT_NOTE_VOICE;
}

/** A new note track with no notes. */
export function newNoteTrack(name: string, now: Date): Track {
  return { id: newId(now), name, volume: 0.8, pan: 0, muted: false, solo: false, clips: [], notes: { notes: [] } };
}

/** The notes of a track, empty for one that isn't a note track. */
export function notesOf(track: Track | undefined): readonly Note[] {
  return track?.notes?.notes ?? [];
}

/** Changes one note track's notes, returning the song unchanged when the track isn't one or `fn` changes nothing. */
export function editNotes(song: Song, trackId: string, fn: (notes: Note[]) => Note[], now: Date): Song {
  const track = song.tracks.find((t) => t.id === trackId);
  if (!track?.notes) return song;
  const next = fn([...track.notes.notes]);
  if (JSON.stringify(next) === JSON.stringify(track.notes.notes)) return song;
  const tracks = song.tracks.map((t) => (t.id === trackId ? { ...t, notes: { ...t.notes, notes: next } } : t));
  return { ...song, tracks, updatedAt: now.toISOString() };
}

/**
 * Gives a note track one of Tinpan's sounds. The default is kept as no key at all, so a file that never chose one
 * reads back the same. An instrument it was on is switched off, not dropped, so picking it again finds its settings.
 */
export function setNoteVoice(song: Song, trackId: string, voice: SynthVoice, now: Date): Song {
  const track = song.tracks.find((t) => t.id === trackId);
  if (!track?.notes || (voiceOf(track) === voice && !track.notes.instrument?.on)) return song;
  const { voice: _was, ...kept } = track.notes;
  const rest: NoteTrack = kept.instrument?.on ? { ...kept, instrument: { ...kept.instrument, on: false } } : kept;
  const notes: NoteTrack = voice === DEFAULT_NOTE_VOICE ? rest : { ...rest, voice };
  return { ...song, tracks: song.tracks.map((t) => (t.id === trackId ? { ...t, notes } : t)), updatedAt: now.toISOString() };
}

// ==== Operations on a list of notes ====

/** Adds a note, and says which one so a screen can select it. `id` is for a caller adding several in one go. */
export function addNote(notes: readonly Note[], note: Omit<Note, 'id' | 'velocity'> & { velocity?: number }, now: Date, id: string = newId(now)): { notes: Note[]; note: Note } {
  const added = tidyNote({ velocity: DEFAULT_VELOCITY, ...note, id });
  return { notes: sortNotes([...notes, added]), note: added };
}

/** Moves notes in time (`by` seconds, never before the song's start, the whole group stopping together) and in pitch (`semitones`, kept in range the same way). */
export function moveNotes(notes: readonly Note[], ids: readonly string[], by: { seconds?: number; semitones?: number }): Note[] {
  const wanted = new Set(ids);
  const chosen = notes.filter((n) => wanted.has(n.id));
  if (chosen.length === 0) return [...notes];
  const seconds = Math.max(by.seconds ?? 0, -Math.min(...chosen.map((n) => n.start)));
  const semitones = clamp(by.semitones ?? 0, LOWEST_PITCH - Math.min(...chosen.map((n) => n.pitch)), HIGHEST_PITCH - Math.max(...chosen.map((n) => n.pitch)));
  return sortNotes(notes.map((n) => (wanted.has(n.id) ? { ...n, start: n.start + seconds, pitch: n.pitch + Math.round(semitones) } : n)));
}

/** Gives a note a new length, at least `MIN_NOTE_LENGTH`. */
export function resizeNote(notes: readonly Note[], id: string, length: number): Note[] {
  return notes.map((n) => (n.id === id ? { ...n, length: Math.max(MIN_NOTE_LENGTH, length) } : n));
}

/** Moves a note's start without moving where it ends, so dragging its left edge shortens or lengthens it. The start stays in the song and short of the end by `MIN_NOTE_LENGTH`. */
export function trimNoteStart(notes: readonly Note[], id: string, start: number): Note[] {
  return sortNotes(
    notes.map((n) => {
      if (n.id !== id) return n;
      const end = n.start + n.length;
      const to = clamp(start, 0, end - MIN_NOTE_LENGTH);
      return { ...n, start: to, length: end - to };
    }),
  );
}

/**
 * Turns notes up or down together by `by`, each stopping at the loudest and softest, so an accent among them stays one.
 * With one note it sets that note's loudness.
 */
export function shiftVelocity(notes: readonly Note[], ids: readonly string[], by: number): Note[] {
  const wanted = new Set(ids);
  return notes.map((n) => (wanted.has(n.id) ? { ...n, velocity: clampVelocity(n.velocity + by) } : n));
}

/** Takes notes out. */
export function deleteNotes(notes: readonly Note[], ids: readonly string[]): Note[] {
  const gone = new Set(ids);
  return notes.filter((n) => !gone.has(n.id));
}

/** Transposes notes by `semitones`, the group stopping together at the top or bottom of the range. Without `ids`, every note. */
export function transposeNotes(notes: readonly Note[], semitones: number, ids?: readonly string[]): Note[] {
  return moveNotes(notes, ids ?? notes.map((n) => n.id), { semitones });
}

/** Copies notes `by` seconds later, each with a new id, and says which ones are new. */
export function duplicateNotes(notes: readonly Note[], ids: readonly string[], by: number, now: Date): { notes: Note[]; added: Note[] } {
  const wanted = new Set(ids);
  const added = notes.filter((n) => wanted.has(n.id)).map((n, i) => tidyNote({ ...n, start: n.start + by, id: newId(new Date(now.getTime() + i)) }));
  return { notes: sortNotes([...notes, ...added]), added };
}

// ==== The grid ====

/**
 * Pulls note starts toward the grid Tighten and the drum beats use (src/core/tighten.ts `TIGHTEN_GRIDS`):
 * the grid `grid` at `bpm`, a beat being the `unit` note (`gridSeconds`), every second point `swing` of a step late when the grid can swing
 * (`swingApplies`), lined up with bar 1 at `origin` (src/core/grid.ts). `strength` is how far of the way each start moves, 1 for exactly on it. A note keeps its
 * length, so it ends where its start moved to plus that. Without `ids`, every note. Returns the notes
 * unchanged for a song with no tempo, since there is no grid to land on.
 */
export function quantizeNotes(notes: readonly Note[], args: { bpm: number; unit: number; grid: number; swing: number; strength: number; origin: number; ids?: readonly string[] }): Note[] {
  if (!(args.bpm > 0) || !(args.grid > 0)) return [...notes];
  const wanted = args.ids && new Set(args.ids);
  const step = gridSeconds(args.bpm, args.unit, args.grid);
  const swing = swingApplies(args.grid) ? args.swing : 0;
  const strength = clamp(args.strength, 0, 1);
  return sortNotes(
    notes.map((n) => {
      if (wanted && !wanted.has(n.id)) return n;
      const start = Math.max(0, n.start + (nearestOnGrid(n.start, step, swing, args.origin) - n.start) * strength);
      return start === n.start ? n : { ...n, start };
    }),
  );
}

// ==== Reading ====

/** The notes that sound at some point between `from` and `to` seconds (a note ending exactly at `from`, or starting exactly at `to`, doesn't). */
export function notesBetween(notes: readonly Note[], from: number, to: number): Note[] {
  return notes.filter((n) => n.start < to && n.start + n.length > from);
}

/** The notes that start between `from` (included) and `to` (not), for picking by dragging a box over a time range. */
export function notesStartingBetween(notes: readonly Note[], from: number, to: number): Note[] {
  return notes.filter((n) => n.start >= from && n.start < to);
}

/** Where the last note ends, in seconds, or 0 with none. */
export function notesEnd(notes: readonly Note[]): number {
  return notes.reduce((end, n) => Math.max(end, n.start + n.length), 0);
}

// ==== Reading a song file ====

/** The most notes a track keeps: more are dropped when the file is read (`parseNoteTrack`). */
export const MOST_NOTES = 20000;

/** A note track as the song file holds it, or null when there isn't one. Notes with no id or a time that isn't a number are dropped, the rest brought into range. */
export function parseNoteTrack(v: unknown): NoteTrack | null {
  if (!v || typeof v !== 'object') return null;
  const raw = (v as { notes?: unknown }).notes;
  const list = Array.isArray(raw) ? raw : [];
  const seen = new Set<string>();
  const notes: Note[] = [];
  for (const item of list.slice(0, MOST_NOTES)) {
    if (!item || typeof item !== 'object') continue;
    const n = item as Record<string, unknown>;
    const num = (x: unknown): number | null => (typeof x === 'number' && Number.isFinite(x) ? x : null);
    const id = typeof n.id === 'string' ? n.id : '';
    const [pitch, start, length] = [num(n.pitch), num(n.start), num(n.length)];
    if (!id || seen.has(id) || pitch === null || start === null || length === null) continue;
    seen.add(id);
    notes.push(tidyNote({ id, pitch, start, length, velocity: num(n.velocity) ?? DEFAULT_VELOCITY }));
  }
  const voice = (v as { voice?: unknown }).voice;
  const instrument = parsePlugins([(v as { instrument?: unknown }).instrument])?.[0];
  return { notes: sortNotes(notes), ...(SYNTH_VOICES.includes(voice as SynthVoice) && voice !== DEFAULT_NOTE_VOICE ? { voice: voice as SynthVoice } : {}), ...(instrument ? { instrument } : {}) };
}
