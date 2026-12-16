// The bars of click before Play-and-record starts: a song's own (`Song.countInBars`) or, when it has
// none, the one in Settings (`Settings.countInBars`).

import type { Settings, Song } from './types';

/** What a song can pick, besides following Settings. */
export const SONG_COUNT_INS = [0, 1, 2, 4] as const;

/** A count-in a song stores: one of `SONG_COUNT_INS`, or null for none picked (follow Settings). */
export function songCountIn(value: unknown): number | null {
  return typeof value === 'number' && (SONG_COUNT_INS as readonly number[]).includes(value) ? value : null;
}

/** The bars to count in for this song. */
export function countInBarsOf(song: Pick<Song, 'countInBars'>, settings: Pick<Settings, 'countInBars'>): number {
  return songCountIn(song.countInBars) ?? settings.countInBars;
}

/** "None", "1 bar" or "4 bars". */
export function countInLabel(bars: number): string {
  return bars === 0 ? 'None' : bars === 1 ? '1 bar' : `${bars} bars`;
}

/** The badge on the Lyrics tab: shown only for a count-in this song picked, so one that follows Settings adds nothing. */
export function countInBadge(song: Pick<Song, 'countInBars'>): string | null {
  const bars = songCountIn(song.countInBars);
  if (bars === null) return null;
  return bars === 0 ? 'No count-in' : `${bars}-bar count-in`;
}
