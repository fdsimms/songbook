import { capoOf } from './chords';
import { hasDiagram, songChordDiagrams, type ChordDiagram } from './chordShapes';
import { editSong } from './song';
import type { Scrap } from './scraps';
import { typedTempo } from './timeline';
import { STRING_COUNT, noteName, storedTuning, tuningLabel, tuningOf, type Tuning } from './tuning';
import { MOST_FRET } from './tab';
import type { Song } from './types';

/**
 * What a scrap needs to be played again later (`Scrap`'s optional fields): the guitar's tuning and capo, the
 * key and tempo, a note on how it goes, and chords written as the fret held on each string. All of it is
 * optional and an absent field is the plain default (standard tuning, no capo), so a scrap that never set any
 * reads back as it always did. Starting a song from the scrap carries the tuning, capo, key, tempo and note
 * over (`withScrapPlay`); the chords stay on the scrap, which is noted as used in the song.
 */

/** The fret held on each string, lowest string first: 0 is open, null is not played. */
export type Frets = (number | null)[];

export interface ScrapChord {
  name: string;
  frets: Frets;
}

/** The most frets apart a diagram can show: the first held fret to the last, counting both. */
export const MOST_SPAN = 5;
const NAME_MAX = 24;

/** The fields of a scrap this file owns. */
export type ScrapPlay = Pick<Scrap, 'tuning' | 'capo' | 'key' | 'bpm' | 'howTo' | 'chords'>;

// ==== Frets as text ====

/**
 * Six frets typed the way a guitarist writes them: "x00230", or with dashes or spaces when a fret has two
 * digits ("x-9-11-11-9-x"). An x is a string not played. Blank is no problem to show yet; anything else
 * that isn't six strings, or a fret past `MOST_FRET`, is refused with the reason.
 */
export function parseFrets(text: string): { frets: Frets } | { problem: string | null } {
  const typed = text.trim().toLowerCase().replace(/×/g, 'x');
  if (!typed) return { problem: null };
  const tokens = /[\s,-]/.test(typed) ? typed.split(/[\s,-]+/).filter(Boolean) : typed.split('');
  if (tokens.length !== STRING_COUNT) return { problem: `Type six strings, one for each. Use x for a string you don't play.` };
  const frets: Frets = [];
  for (const t of tokens) {
    if (t === 'x') frets.push(null);
    else if (/^\d+$/.test(t) && Number(t) <= MOST_FRET) frets.push(Number(t));
    else return { problem: `"${t}" isn't a fret. Use 0 to ${MOST_FRET}, or x for a string you don't play.` };
  }
  return { frets };
}

/** Frets as they're typed: "x00230", with dashes when any fret has two digits. */
export function fretsText(frets: Frets): string {
  const parts = frets.map((f) => (f === null ? 'x' : String(f)));
  return parts.some((p) => p.length > 1) ? parts.join('-') : parts.join('');
}

/** Why these frets can't be a chord, or null when they can: at least one string played, and all held frets within `MOST_SPAN`. */
export function fretsProblem(frets: Frets): string | null {
  if (frets.length !== STRING_COUNT) return 'A chord has six strings.';
  if (frets.every((f) => f === null)) return 'Play at least one string. Use a number, not x, for a string you play.';
  const held = frets.filter((f): f is number => f !== null && f > 0);
  if (held.length > 0 && Math.max(...held) - Math.min(...held) + 1 > MOST_SPAN) return `A diagram shows ${MOST_SPAN} frets at most, and these are ${Math.max(...held) - Math.min(...held) + 1} apart.`;
  return null;
}

/** The diagram of valid frets (`fretsProblem` null): near the nut when every held fret is within four, else starting at the lowest held fret. */
export function diagramOf(frets: Frets): ChordDiagram {
  const held = frets.filter((f): f is number => f !== null && f > 0);
  const baseFret = held.length > 0 && Math.max(...held) > 4 ? Math.min(...held) : 1;
  return { frets, baseFret, barre: null };
}

/** The notes the frets sound ("D A D A D E"), lowest string first, in a tuning with the capo on. */
export function soundedText(frets: Frets, tuning: Tuning, capo: number): string {
  return frets.flatMap((f, i) => (f === null ? [] : [noteName(tuningOf(tuning)[i] + capo + f)])).join(' ');
}

/**
 * The app's own fingering for a chord in this tuning and capo, as frets counted from the capo (the shape the
 * fingers make, as the chord sheet draws it), or why there is none.
 */
export function standardShape(name: string, capo: number, tuning: Tuning): { frets: Frets } | { problem: string } {
  const typed = name.trim();
  if (!typed) return { problem: 'Name the chord first.' };
  const shown = songChordDiagrams(typed, capo, tuning);
  const result = shown.capo ? shown.capo.diagram : shown.diagram;
  if (hasDiagram(result)) return { frets: result.frets };
  return { problem: `No standard shape for ${typed}: ${result.reason}.` };
}

/** A chord's name as saved: spaces trimmed and kept short. */
export function chordNameOf(name: string): string {
  return name.trim().slice(0, NAME_MAX);
}

// ==== In the file ====

function chordsOf(raw: unknown): ScrapChord[] {
  if (!Array.isArray(raw)) return [];
  return raw.flatMap((c: unknown) => {
    const chord = c as Partial<ScrapChord> | null;
    const name = typeof chord?.name === 'string' ? chordNameOf(chord.name) : '';
    const frets = chord?.frets;
    const ok = Array.isArray(frets) && frets.length === STRING_COUNT && frets.every((f) => f === null || (typeof f === 'number' && Number.isInteger(f) && f >= 0 && f <= MOST_FRET));
    return name && ok && !fretsProblem(frets as Frets) ? [{ name, frets: [...(frets as Frets)] }] : [];
  });
}

/** Reads a scrap file's play fields, dropping anything that isn't one, so a hand-edited or newer file still opens. */
export function scrapPlayOf(raw: Record<string, unknown>): ScrapPlay {
  const out: ScrapPlay = {};
  const tuning = Array.isArray(raw.tuning) ? storedTuning(raw.tuning) : undefined;
  if (tuning) out.tuning = tuning;
  const capo = typeof raw.capo === 'number' ? capoOf(raw.capo) : 0;
  if (capo) out.capo = capo;
  if (typeof raw.key === 'string' && raw.key.trim()) out.key = raw.key.trim();
  const bpm = typeof raw.bpm === 'number' ? typedTempo(String(raw.bpm), { beatsPerBar: 4 }) : null;
  if (bpm) out.bpm = bpm;
  if (typeof raw.howTo === 'string' && raw.howTo.trim()) out.howTo = raw.howTo.trim();
  const chords = chordsOf(raw.chords);
  if (chords.length > 0) out.chords = chords;
  return out;
}

export type ScrapPlayChanges = { [K in keyof ScrapPlay]?: ScrapPlay[K] | null };

/** The scrap with these fields changed. Null, blank, standard tuning, no capo or an empty list is the field absent. */
export function editScrapPlay(scrap: Scrap, changes: ScrapPlayChanges, now: Date): Scrap {
  const next: Scrap = { ...scrap };
  if ('tuning' in changes) {
    const tuning = storedTuning(changes.tuning);
    if (tuning) next.tuning = tuning;
    else delete next.tuning;
  }
  if ('capo' in changes) {
    const capo = capoOf(changes.capo ?? 0);
    if (capo) next.capo = capo;
    else delete next.capo;
  }
  if ('key' in changes) {
    const key = changes.key?.trim();
    if (key) next.key = key;
    else delete next.key;
  }
  if ('bpm' in changes) {
    if (changes.bpm) next.bpm = changes.bpm;
    else delete next.bpm;
  }
  if ('howTo' in changes) {
    const howTo = changes.howTo?.trim();
    if (howTo) next.howTo = howTo;
    else delete next.howTo;
  }
  if ('chords' in changes) {
    const chords = chordsOf(changes.chords);
    if (chords.length > 0) next.chords = chords;
    else delete next.chords;
  }
  return { ...next, updatedAt: now.toISOString() };
}

/** The chords with the one at `index` replaced, or added at the end when `index` is past the last. */
export function withChord(chords: readonly ScrapChord[], index: number, chord: ScrapChord): ScrapChord[] {
  const next = [...chords];
  next[Math.min(index, next.length)] = { name: chordNameOf(chord.name), frets: [...chord.frets] };
  return next;
}

// ==== Showing and using it ====

/** What's set besides the chords, a fact each: the tuning, the capo, the key, the tempo. */
export function playFacts(scrap: ScrapPlay): string[] {
  return [
    ...(scrap.tuning ? [tuningLabel(scrap.tuning)] : []),
    ...(scrap.capo ? [`Capo ${scrap.capo}`] : []),
    ...(scrap.key ? [`Key of ${scrap.key}`] : []),
    ...(scrap.bpm ? [`${scrap.bpm} bpm`] : []),
  ];
}

/** Everything that's set, one fact a line, for a scrap in Recently Deleted: `playFacts`, then the chords' names. */
export function playLines(scrap: ScrapPlay): string[] {
  return [...playFacts(scrap), ...(scrap.chords ? [scrap.chords.map((c) => c.name).join(', ')] : [])];
}

/** Whether the scrap carries anything to put in a song (the chords stay on the scrap). */
export function hasSongDetails(scrap: ScrapPlay): boolean {
  return !!(scrap.tuning || scrap.capo || scrap.key || scrap.bpm || scrap.howTo);
}

/** The song with the scrap's tuning, capo, key and tempo, and its note as the song's notes. */
export function withScrapPlay(song: Song, scrap: ScrapPlay, now: Date): Song {
  if (!hasSongDetails(scrap)) return song;
  return editSong(
    song,
    {
      ...(scrap.tuning ? { tuning: scrap.tuning } : {}),
      ...(scrap.capo ? { capo: scrap.capo } : {}),
      ...(scrap.key ? { key: scrap.key } : {}),
      ...(scrap.bpm ? { bpm: scrap.bpm } : {}),
      ...(scrap.howTo ? { notes: song.notes.trim() ? `${song.notes}\n\n${scrap.howTo}` : scrap.howTo } : {}),
    },
    now,
  );
}

// ==== Tapping a fretboard ====

/** A finger put on `fret` of a string, or lifted (back to open) when it is already there. */
export function tapFret(frets: Frets, string: number, fret: number): Frets {
  return frets.map((f, i) => (i !== string ? f : f === fret ? 0 : fret));
}

/** A tap above a string: open when it wasn't played or had a finger on it taken off, not played when open. */
export function tapString(frets: Frets, string: number): Frets {
  return frets.map((f, i) => (i !== string ? f : f === null ? 0 : f === 0 ? null : null));
}
