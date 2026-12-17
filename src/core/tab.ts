import { barOneOf, barSeconds, barStart } from './grid';
import { newId } from './id';
import { noteName, presetOf, tuningName, tuningOf as songTuning } from './tuning';
import type { Song, TabNote, TabTechnique, Track, TrackTab } from './types';

/**
 * A track's guitar tab, written by hand: six strings, a fret on each, on the song's grid. It's a way to
 * write down what the track plays, so it makes no sound in a mix and nothing reads it for effects. A note's
 * time is seconds from the song's start like a clip's, so the row under the track lines up with its
 * recordings; it's put on the grid of the bar and slot it was written at (`startAt`) and found again by
 * `cellOf`, which rounds to the nearest slot, so a tempo changed later leaves each note in the cell
 * nearest where it sits. Frets are written as played with the capo on, so a pitch adds the capo
 * (`pitchOf`). A note's id comes from `newId`, so two devices that each write notes keep all of them when
 * the song is merged (src/core/merge.ts, `mergeTab`).
 */

/** The strings a tab has. */
export const STRINGS = 6;
/** The highest fret that can be written. */
export const MOST_FRET = 24;

export interface Tuning {
  /** What the song calls it: "Standard", "Drop D", or the six strings. */
  name: string;
  /** MIDI numbers of the open strings, lowest first. */
  open: readonly number[];
  /** Whether its strings are spelled in flats, as the song's half step down tuning is. */
  flats: boolean;
}

/**
 * The open strings as MIDI numbers, from the song's tuning (pitch classes, src/core/tuning.ts): the lowest
 * is the one of that class between D2 and C#3, so Drop D's low string is D2 and standard's is E2, and each
 * next string is the first of its class above the one before.
 */
export function openStrings(classes: readonly number[]): number[] {
  const open: number[] = [];
  classes.forEach((pc, i) => {
    const floor = i === 0 ? 38 : open[i - 1] + 1;
    open.push(floor + ((((pc - floor) % 12) + 12) % 12));
  });
  return open;
}

/** The tuning a song's tab is written in: the song's own, the one its chord diagrams use. */
export function tuningOf(song: Pick<Song, 'tuning'>): Tuning {
  return { name: tuningName(song.tuning), open: openStrings(songTuning(song.tuning)), flats: presetOf(song.tuning)?.name === 'Half step down' };
}

/** The letter on each string, lowest first, the highest E written small (E A D G B e). */
export function stringLetters(tuning: Tuning): string[] {
  return tuning.open.map((pitch, i) => {
    const letter = noteName(pitch, tuning.flats);
    return i === STRINGS - 1 && letter === 'E' ? 'e' : letter;
  });
}

/** The string a row draws at `row` from the top: the highest string is on top, as tab is written. */
export const stringAtRow = (row: number): number => STRINGS - 1 - row;

/** Whether a track can have a tab: one of recordings or a Keys track's notes, not a Drums track (it has no strings) and not a reference. */
export function canTab(track: Pick<Track, 'drums' | 'reference'>): boolean {
  return !track.drums && !track.reference;
}

/** The pitch a note sounds at, a MIDI number, with the capo on `capo`; null for a deadened one. */
export function pitchOf(tuning: Tuning, note: Pick<TabNote, 'string' | 'fret' | 'muted'>, capo: number): number | null {
  return note.muted ? null : tuning.open[note.string] + capo + note.fret;
}

// ==== The grid ====

/** The slots in a bar: two to a beat, or one to a beat in a bar of more than 8 so the cells stay wide enough to tap. */
export function slotsPerBar(song: Pick<Song, 'beatsPerBar'>): number {
  const beats = Math.max(1, song.beatsPerBar);
  return beats > 8 ? beats : beats * 2;
}

/** Slots to a beat: 2, or 1 in a bar of more than 8 beats. */
export function slotsPerBeat(song: Pick<Song, 'beatsPerBar'>): number {
  return slotsPerBar(song) / Math.max(1, song.beatsPerBar);
}

/** Seconds in a slot; 0 without a tempo, which a tab can't be written without. */
export function slotSeconds(song: Pick<Song, 'bpm' | 'beatsPerBar'>): number {
  return barSeconds(song) / slotsPerBar(song);
}

/** Seconds from the song's start to a slot of a bar (both from 0, bar 0 being bar 1, src/core/grid.ts). */
export function startAt(song: Pick<Song, 'bpm' | 'beatsPerBar' | 'barOne'>, bar: number, slot: number): number {
  return barStart(song, bar) + slot * slotSeconds(song);
}

/**
 * The bar and slot nearest `t`, bars counted as src/core/grid.ts counts them: 0 is bar 1, and a pickup before it
 * is bar -1 (shown as bar 0), -2 and so on, each with its slots from 0.
 */
export function cellOf(song: Pick<Song, 'bpm' | 'beatsPerBar' | 'barOne'>, t: number): { bar: number; slot: number } {
  const slot = slotSeconds(song);
  if (slot === 0) return { bar: 0, slot: 0 };
  const total = Math.round((t - barOneOf(song)) / slot) || 0;
  const per = slotsPerBar(song);
  const bar = Math.floor(total / per);
  return { bar, slot: total - bar * per };
}

/** The first slot at or after the song's start, counted across bars from bar 1's first (negative in a pickup). */
export function firstSlot(song: Pick<Song, 'bpm' | 'beatsPerBar' | 'barOne'>): number {
  const slot = slotSeconds(song);
  return slot === 0 ? 0 : Math.ceil(-barOneOf(song) / slot - 1e-6) || 0;
}

/** The first bar a tab can be written in: bar 1 (0), or the earliest pickup bar (-1, -2...) with time after the song's start. */
export function firstTabBar(song: Pick<Song, 'bpm' | 'beatsPerBar' | 'barOne'>): number {
  return Math.min(0, Math.floor(firstSlot(song) / slotsPerBar(song))) || 0;
}

/** Whether a cell is at or after the song's start, so a note can be written in it: a pickup bar's first cells can come before it. */
export function cellInSong(song: Pick<Song, 'bpm' | 'beatsPerBar' | 'barOne'>, bar: number, slot: number): boolean {
  return bar * slotsPerBar(song) + slot >= firstSlot(song);
}

/** The notes written in `bar`, in time order. */
export function notesInBar(tab: TrackTab | undefined, song: Pick<Song, 'bpm' | 'beatsPerBar' | 'barOne'>, bar: number): TabNote[] {
  return (tab?.notes ?? []).filter((n) => cellOf(song, n.start).bar === bar);
}

/** The note on `string` in a cell, if one is written there. */
export function noteIn(tab: TrackTab | undefined, song: Pick<Song, 'bpm' | 'beatsPerBar' | 'barOne'>, bar: number, slot: number, string: number): TabNote | undefined {
  return (tab?.notes ?? []).find((n) => {
    const at = cellOf(song, n.start);
    return n.string === string && at.bar === bar && at.slot === slot;
  });
}

/** The bars a tab can be paged through: up to the last note and the end of what the song plays, and at least one. */
export function barCount(song: Pick<Song, 'bpm' | 'beatsPerBar' | 'barOne' | 'tracks'>, tab: TrackTab | undefined): number {
  const bar = barSeconds(song);
  if (bar === 0) return 1;
  const ends = song.tracks.flatMap((t) => t.clips.map((c) => c.start + c.length));
  const lastNote = Math.max(0, ...(tab?.notes ?? []).map((n) => cellOf(song, n.start).bar + 1));
  return Math.max(1, lastNote, Math.ceil((Math.max(0, ...ends) - barOneOf(song)) / bar - 1e-6));
}

// ==== Editing ====

/** Notes in the order every edit leaves them: by time, then string, then id so the order never depends on who merged. */
export function sortTab(notes: readonly TabNote[]): TabNote[] {
  return [...notes].sort((a, b) => a.start - b.start || a.string - b.string || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
}

/** A fret as a whole number in range. */
export function clampFret(fret: number): number {
  return Math.min(MOST_FRET, Math.max(0, Math.round(fret)));
}

/** What a tab with no notes is. */
export const emptyTab = (): TrackTab => ({ on: false, notes: [] });

/**
 * Writes `fret` on a string in a cell, in place of what was there (its technique stays). `deadened` writes an x.
 * A song with no tempo has no grid to write on, so the tab comes back as it was.
 */
export function writeFret(tab: TrackTab, song: Pick<Song, 'bpm' | 'beatsPerBar' | 'barOne'>, bar: number, slot: number, string: number, fret: number | 'x', now: Date): TrackTab {
  if (slotSeconds(song) === 0 || string < 0 || string >= STRINGS || !cellInSong(song, bar, slot)) return tab;
  const there = noteIn(tab, song, bar, slot, string);
  const muted = fret === 'x';
  const next: TabNote = { id: there?.id ?? newId(now), start: startAt(song, bar, slot), string, fret: muted ? 0 : clampFret(fret), ...(muted ? { muted: true as const } : {}), ...(there?.technique ? { technique: there.technique } : {}) };
  if (there && there.fret === next.fret && !!there.muted === muted && there.start === next.start) return tab;
  return { ...tab, notes: sortTab([...tab.notes.filter((n) => n.id !== there?.id), next]) };
}

/** Adds notes, each in place of what's in its cell on its string; the tab as it was when none are given. */
export function withNotes(tab: TrackTab, song: Pick<Song, 'bpm' | 'beatsPerBar' | 'barOne'>, notes: readonly TabNote[]): TrackTab {
  if (notes.length === 0) return tab;
  const key = (n: TabNote) => {
    const at = cellOf(song, n.start);
    return `${at.bar}:${at.slot}:${n.string}`;
  };
  const added = new Set(notes.map(key));
  return { ...tab, notes: sortTab([...tab.notes.filter((n) => !added.has(key(n))), ...notes]) };
}

/** Takes the note in a cell off; the tab as it was when there's none. */
export function eraseNote(tab: TrackTab, song: Pick<Song, 'bpm' | 'beatsPerBar' | 'barOne'>, bar: number, slot: number, string: number): TrackTab {
  const there = noteIn(tab, song, bar, slot, string);
  return there ? { ...tab, notes: tab.notes.filter((n) => n.id !== there.id) } : tab;
}

/** Marks the note in a cell with a technique, or takes it off when it already has it; the tab as it was with no note there. */
export function toggleTechnique(tab: TrackTab, song: Pick<Song, 'bpm' | 'beatsPerBar' | 'barOne'>, bar: number, slot: number, string: number, technique: TabTechnique): TrackTab {
  const there = noteIn(tab, song, bar, slot, string);
  if (!there) return tab;
  const { technique: _was, ...rest } = there;
  const next: TabNote = there.technique === technique ? rest : { ...rest, technique };
  return { ...tab, notes: tab.notes.map((n) => (n.id === there.id ? next : n)) };
}

/** The cell after (`by` 1) or before (`by` -1) a cell, carrying into the next or previous bar; it stays at the song's start (in a pickup bar, its first cell after it). */
export function stepCell(song: Pick<Song, 'bpm' | 'beatsPerBar' | 'barOne'>, at: { bar: number; slot: number }, by: 1 | -1): { bar: number; slot: number } {
  const per = slotsPerBar(song);
  const n = Math.max(firstSlot(song), at.bar * per + at.slot + by);
  const bar = Math.floor(n / per);
  return { bar, slot: n - bar * per };
}

// ==== Loading ====

/** The most notes a tab keeps when it's read back, so a damaged file can't grow without end. */
const MOST_TAB_NOTES = 4000;

/** A tab read from a song file: notes that can't be placed are dropped, the rest put in range, ids kept unique. Null when there's no tab. */
export function parseTab(v: unknown): TrackTab | null {
  if (!v || typeof v !== 'object') return null;
  const raw = v as { on?: unknown; notes?: unknown };
  const seen = new Set<string>();
  const notes: TabNote[] = [];
  for (const item of (Array.isArray(raw.notes) ? raw.notes : []).slice(0, MOST_TAB_NOTES)) {
    if (!item || typeof item !== 'object') continue;
    const n = item as Record<string, unknown>;
    const id = typeof n.id === 'string' ? n.id : '';
    if (!id || seen.has(id) || typeof n.start !== 'number' || !Number.isFinite(n.start) || typeof n.string !== 'number' || !Number.isInteger(n.string) || n.string < 0 || n.string >= STRINGS) continue;
    seen.add(id);
    const muted = n.muted === true;
    notes.push({
      id,
      start: Math.max(0, n.start),
      string: n.string,
      fret: muted || typeof n.fret !== 'number' || !Number.isFinite(n.fret) ? 0 : clampFret(n.fret),
      ...(muted ? { muted: true as const } : {}),
      ...(TECHNIQUES.includes(n.technique as TabTechnique) ? { technique: n.technique as TabTechnique } : {}),
    });
  }
  return { on: raw.on === true, notes: sortTab(notes) };
}

// ==== Reading ====

export const TECHNIQUE_LABEL: Record<TabTechnique, string> = { hammer: 'Hammer-on', pull: 'Pull-off', slide: 'Slide', bend: 'Bend' };
export const TECHNIQUES: readonly TabTechnique[] = ['hammer', 'pull', 'slide', 'bend'];

const TECHNIQUE_MARK: Record<TabTechnique, string> = { hammer: 'h', pull: 'p', slide: '/', bend: 'b' };

/** What a note says in its cell: the fret, an x for a deadened one, and a letter or slash after it for a technique. */
export function noteText(note: Pick<TabNote, 'fret' | 'muted' | 'technique'>): string {
  return `${note.muted ? 'x' : note.fret}${note.technique ? TECHNIQUE_MARK[note.technique] : ''}`;
}

/** What a note is, for a screen reader: "String 4, fret 2, hammer-on". */
export function noteLabel(tuning: Tuning, note: Pick<TabNote, 'string' | 'fret' | 'muted' | 'technique'>): string {
  const letter = stringLetters(tuning)[note.string];
  return `String ${STRINGS - note.string}, ${letter}, ${note.muted ? 'deadened' : note.fret === 0 ? 'open' : `fret ${note.fret}`}${note.technique ? `, ${TECHNIQUE_LABEL[note.technique].toLowerCase()}` : ''}`;
}

/** What a shut Tab section says in a track's panel. */
export function tabSummary(track: Pick<Track, 'tab'>): string {
  const count = track.tab?.notes.length ?? 0;
  if (count === 0) return track.tab?.on ? 'Shown, no notes yet' : 'None written';
  return `${count} ${count === 1 ? 'note' : 'notes'}${track.tab?.on ? ', shown on the Tracks tab' : ''}`;
}

/** Whether the row is on the Tracks tab. */
export function showsTab(track: Track): boolean {
  return canTab(track) && track.tab?.on === true;
}
