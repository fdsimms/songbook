import { barSeconds } from './grid';
import { rollPps } from './noteEntry';
import { gridLines } from './timeline';
import type { Song } from './types';

/**
 * How far the piano roll is zoomed (src/ui/song/useRollZoom.ts): sideways for more or fewer bars, and up and down for
 * taller or shorter rows. Each is a share of the size the roll starts at (`rollPps`, and the row its layout has), so 1 is as
 * it opens and a zoom is the same zoom in a wide window as on a phone. A pinch, the buttons and the keys all
 * change it here, and none past what can be read or touched.
 */

type Meter = Pick<Song, 'bpm' | 'beatsPerBar' | 'barOne'>;

export interface RollZoom {
  across: number;
  tall: number;
}

export const NO_ZOOM: RollZoom = { across: 1, tall: 1 };

/** The shortest and tallest a row gets, in points. */
export const LEAST_ROW = 8;
export const MOST_ROW = 40;
/** The narrowest a bar gets where the song is too long to fit, and the widest a beat gets. */
const LEAST_BAR = 24;
const MOST_BEAT = 190;

/** What the zoom buttons and keys change it by, sideways (as the timeline's do) and up and down. */
export const ZOOM_STEP = { across: 1.5, tall: 1.25 } as const;

const clamp = (n: number, low: number, high: number): number => Math.min(high, Math.max(low, n));

/** The least and most points a second in a roll `width` wide over `bars` bars: all of them in view, or as narrow as a bar can be, up to a beat wide enough to place a note by eye. */
function ppsRange(song: Meter, width: number, bars: number): { least: number; most: number } {
  const bar = barSeconds(song);
  const opens = rollPps(song, width);
  if (!(bar > 0)) return { least: opens, most: opens };
  const all = width / (Math.max(1, bars) * bar);
  return { least: Math.min(opens, Math.max(LEAST_BAR / bar, all)), most: Math.max(opens, (MOST_BEAT * Math.max(1, song.beatsPerBar)) / bar) };
}

/** Points a second with the roll zoomed `across`. */
export function zoomedPps(song: Meter, width: number, bars: number, across: number): number {
  const { least, most } = ppsRange(song, width, bars);
  return clamp(rollPps(song, width) * across, least, most);
}

/** How tall a row is, one that opens at `rowH` points zoomed `tall`: to the half point, so its edges stay sharp. */
export function zoomedRow(rowH: number, tall: number): number {
  return clamp(Math.round(rowH * tall * 2) / 2, LEAST_ROW, MOST_ROW);
}

/** `across` zoomed `by` times more, stopping where the roll does, so a pinch past the end turns back at once. */
export function zoomAcross(song: Meter, width: number, bars: number, across: number, by: number): number {
  const { least, most } = ppsRange(song, width, bars);
  const opens = rollPps(song, width);
  return by > 0 ? clamp(zoomedPps(song, width, bars, across) * by, least, most) / opens : across;
}

/** `tall` zoomed `by` times more, stopping at the shortest and tallest row. */
export function zoomTall(rowH: number, tall: number, by: number): number {
  return by > 0 ? clamp(clamp(rowH * tall, LEAST_ROW, MOST_ROW) * by, LEAST_ROW, MOST_ROW) / rowH : tall;
}

/** How many times larger a pinch has made things: how far apart the fingers are now, over how far they were. */
export function pinchBy(startGap: number, gap: number): number {
  return Math.max(LEAST_GAP, gap) / Math.max(LEAST_GAP, startGap);
}

/** Fingers closer than this, in points, count as this far apart, so a pinch that starts nearly closed doesn't leap. */
const LEAST_GAP = 24;

/** The bars across a roll `width` wide at `pps` points a second, which its loop goes round: at least one. */
export function barsShown(song: Meter, width: number, pps: number): number {
  const bar = barSeconds(song) * pps;
  return bar > 0 ? Math.max(1, Math.round(width / bar)) : 1;
}

/** Where to scroll so that what was under `at` (points into the view) stays there: `from` was the scroll, and everything is now `by` times as large. */
export function scrollKeeping(from: number, at: number, by: number, most: number): number {
  return clamp((from + at) * by - at, 0, Math.max(0, most));
}

// ==== The lines ====

/** Beats this many points wide or more have a line halfway through, and at every quarter. */
const HALVES_FROM = 60;
const QUARTERS_FROM = 90;

export interface RollLine {
  at: number;
  kind: 'bar' | 'beat' | 'part';
}

/** The lines from `from` to `to` seconds: every beat where there's room, or bars (`gridLines`), and parts of a beat once those are wide enough. */
export function rollLines(song: Meter, pps: number, from: number, to: number): RollLine[] {
  const beat = song.bpm ? 60 / song.bpm : 0;
  const parts = beat * pps >= QUARTERS_FROM ? 4 : beat * pps >= HALVES_FROM ? 2 : 1;
  const lines: RollLine[] = gridLines(pps, song, to * pps).flatMap((l) => [
    { at: l.at, kind: l.bar ? ('bar' as const) : ('beat' as const) },
    ...Array.from({ length: parts - 1 }, (_, i) => ({ at: l.at + ((i + 1) * beat) / parts, kind: 'part' as const })),
  ]);
  return lines.filter((l) => l.at >= from - 1e-6 && l.at <= to + 1e-6);
}
