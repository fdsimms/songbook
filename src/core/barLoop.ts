import { barSeconds, barsOf, beatFor, drumBars } from './drums';
import { barStart } from './grid';
import type { Drums, Song } from './types';

/**
 * Which bars go round when the Loop button of the Drums card or the notes editor is on. The loop itself is
 * the Tracks tab's loop range (src/core/loopRange.ts): these only say where it goes, so the button, the
 * line under it and the playback all use the same bars.
 */

/** A stretch of whole bars: where it starts and ends in seconds, which bar it starts at (from 0) and how many it has. */
export interface BarLoop {
  start: number;
  end: number;
  first: number;
  count: number;
}

/** `count` bars from bar index `first` (bar 1 is index 0; a pickup before it is -1), never starting before the song does. */
export function barsLoop(song: Pick<Song, 'bpm' | 'beatsPerBar' | 'beatUnit' | 'barOne'>, first: number, count: number): BarLoop | null {
  const len = barSeconds(song);
  if (len <= 0 || count < 1) return null;
  const start = Math.max(0, barStart(song, first));
  return { start, end: barStart(song, first + count - 1) + len, first, count };
}

/**
 * The whole of the beat `key` (a section's id or `OTHER_BARS`): all of its bars, or the bars its first stretch
 * of the song has when that is fewer. With `fill`, the beat's last bars instead, which end on the bar that plays
 * the fill, so a fill can be heard going round. Null when no bar of the song plays this beat.
 */
export function beatLoop(song: Pick<Song, 'bpm' | 'beatsPerBar' | 'beatUnit' | 'barOne' | 'tracks' | 'sections'>, drums: Drums, key: string, fill: boolean): BarLoop | null {
  const bars = drumBars(song);
  const at = bars.findIndex((b) => b.beat === key);
  if (at < 0) return null;
  let last = at;
  while (last + 1 < bars.length && bars[last + 1].beat === key) last++;
  const beat = beatFor(drums, key);
  const count = Math.min(barsOf(beat).length, last - at + 1);
  return barsLoop(song, fill && beat.fill ? last - count + 1 : at, count);
}

/** "Bar 3", "Bars 3 and 4" or "Bars 3 to 5", numbered the way the screen counts them. */
export function barsLabel(loop: Pick<BarLoop, 'first' | 'count'>): string {
  const from = loop.first + 1;
  if (loop.count === 1) return `Bar ${from}`;
  const to = from + loop.count - 1;
  return loop.count === 2 ? `Bars ${from} and ${to}` : `Bars ${from} to ${to}`;
}
