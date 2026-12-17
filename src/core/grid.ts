import { beatUnitOf, groupsOf, isCompound } from './timeSignature';
import type { Song } from './types';

/**
 * The song's beat and bar grid: where each beat and bar falls in song time. Bar 1 starts at `Song.barOne`
 * seconds from the song's start (0 unless it was set), and the grid runs back from there before it, so a
 * pickup or a free-time intro has bars of its own (bar 0, bar -1...). Beat `n` (0 is the first beat of
 * bar 1, negative before it) is at `barOne + n * beat`.
 *
 * Every place that puts something on the beats or bars goes through here (the timeline's lines and snap,
 * the metronome and count-in, drums, tab, the Keys grid, tightening, arranging, the tempo file sent with
 * stems), so moving bar 1 moves all of them together and none can be out of phase with another.
 */

/** Where bar 1 starts, in seconds from the song's start: `Song.barOne`, or 0 when it's unset or not a usable time. */
export function barOneOf(song: Pick<Song, 'barOne'>): number {
  return parseBarOne(song.barOne) ?? 0;
}

/** A stored `barOne`: a time after the song's start, else null (0, which is the same as none, included). */
export function parseBarOne(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) && value > 0 ? Math.round(value * 1000) / 1000 : null;
}

/** Seconds in a beat at the song's tempo; 0 without one. */
export function beatSeconds(song: Pick<Song, 'bpm'>): number {
  return song.bpm && song.bpm > 0 ? 60 / song.bpm : 0;
}

/** Seconds in a bar: the tempo counts the beat note, so a bar is its beats of 60 / bpm. 0 without a tempo. */
export function barSeconds(song: Pick<Song, 'bpm' | 'beatsPerBar'>): number {
  return beatSeconds(song) * Math.max(1, song.beatsPerBar);
}

/** Where bar `index` starts (0 is bar 1, -1 the bar before it). Bar 1's start without a tempo. */
export function barStart(song: Pick<Song, 'bpm' | 'beatsPerBar' | 'barOne'>, index: number): number {
  return barOneOf(song) + index * barSeconds(song);
}

/** Which bar `t` is in, as `barStart` counts them (0 is bar 1, negative before it); 0 without a tempo. */
export function barIndexAt(song: Pick<Song, 'bpm' | 'beatsPerBar' | 'barOne'>, t: number): number {
  const bar = barSeconds(song);
  return bar > 0 ? Math.floor((t - barOneOf(song)) / bar + 1e-6) : 0;
}

/**
 * Seconds between two points of a note-value grid at `bpm` beats a minute, a beat being the `unit` note
 * (the bottom of the time signature): `grid` 1 is a beat, and any other `grid` is a note value that many
 * quarter notes long, a quarter note being a beat times `unit` / 4. So a 1/16 note is a sixteenth note
 * whatever the time signature.
 */
export function gridSeconds(bpm: number, unit: number, grid: number): number {
  const beat = 60 / bpm;
  return grid === 1 ? beat : beat * (unit / 4) * grid;
}

/** The point nearest `t` of a grid with a point every `step` seconds and one at `origin`. */
export function nearestPoint(t: number, step: number, origin: number): number {
  return step > 0 ? origin + Math.round((t - origin) / step) * step : t;
}

// ==== Snap ====

/** What Snap puts things on: a bar, a beat, or a note value. */
export type SnapValue = 'bar' | 'beat' | 'eighth' | 'triplet' | 'sixteenth';

/** The values offered, in order, with the names the picker shows. */
export const SNAP_VALUES: readonly { value: SnapValue; title: string; name: string }[] = [
  { value: 'bar', title: 'Bar', name: 'bar' },
  { value: 'beat', title: 'Beat', name: 'beat' },
  { value: 'eighth', title: '1/8', name: 'eighth note' },
  { value: 'triplet', title: '1/8 triplet', name: 'eighth-note triplet' },
  { value: 'sixteenth', title: '1/16', name: 'sixteenth note' },
];

export const DEFAULT_SNAP: SnapValue = 'beat';

export function isSnapValue(value: unknown): value is SnapValue {
  return SNAP_VALUES.some((s) => s.value === value);
}

/** The grid Snap puts things on: a point every `step` seconds, with one at `origin` (bar 1). */
export interface SnapGrid {
  step: number;
  origin: number;
}

/**
 * The grid of `value` on the song's tempo and time signature, its points lined up with bar 1. Note values are
 * real note lengths (`gridSeconds`), so 1/8 is an eighth note in 6/8 and in 4/4 alike. Null without a tempo,
 * where there is nothing to snap to.
 */
export function snapGridOf(song: Pick<Song, 'bpm' | 'beatsPerBar' | 'beatUnit' | 'barOne'>, value: SnapValue): SnapGrid | null {
  if (!song.bpm || song.bpm <= 0) return null;
  const unit = beatUnitOf(song);
  const step =
    value === 'bar' ? barSeconds(song) : value === 'beat' ? beatSeconds(song) : gridSeconds(song.bpm, unit, value === 'eighth' ? 0.5 : value === 'triplet' ? 1 / 3 : 0.25);
  return { step, origin: barOneOf(song) };
}

/** The grid Snap uses now: the song's grid of the picked value while Snap is on, else none. */
export function snapGridFor(song: Pick<Song, 'bpm' | 'beatsPerBar' | 'beatUnit' | 'barOne'>, settings: { snapToGrid: boolean; snapValue: SnapValue }): SnapGrid | null {
  return settings.snapToGrid ? snapGridOf(song, settings.snapValue) : null;
}

/** `t` on the nearest point of `grid`, never before the song's start; `t` itself without a grid. */
export function snapPoint(t: number, grid: SnapGrid | null): number {
  if (!grid) return t;
  return Math.max(0, nearestPoint(t, grid.step, grid.origin));
}

// ==== The metronome's grid ====

/** What the metronome clicks on: the song's beats, lined up with bar 1, every beat or (`every` 3) only the dotted quarter notes of 6/8, 9/8 and 12/8. */
export interface ClickGrid {
  /** Beats a minute, counting the beat note; null for no tempo, which clicks nothing. */
  bpm: number | null;
  beatsPerBar: number;
  /** How the beats of a bar group (`groupsOf`), for the medium clicks. */
  groups: readonly number[];
  /** Where bar 1 starts (`barOneOf`). */
  barOne: number;
  /** Beats from one click to the next: 1, or 3 when only the dotted quarters click (`Song.dottedClick`). */
  every: number;
}

/**
 * The song's click grid (`ClickGrid`), at `bpm` when given (Work out tempo's Play click plays a heard tempo
 * on the song's bars). Only the dotted quarters click when the song asks for it and its meter is compound
 * (`isCompound`); in any other meter that choice isn't offered and has no effect.
 */
export function clickGridOf(song: Pick<Song, 'bpm' | 'beatsPerBar' | 'beatUnit' | 'grouping' | 'barOne' | 'dottedClick'>, bpm: number | null = song.bpm): ClickGrid {
  return { bpm, beatsPerBar: Math.max(1, song.beatsPerBar), groups: groupsOf(song), barOne: barOneOf(song), every: song.dottedClick && isCompound(song) ? 3 : 1 };
}
