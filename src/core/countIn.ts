// The bars of click before Play-and-record starts: a song's own (`Song.countInBars`) or, when it has
// none, the one in Settings (`Settings.countInBars`).

import { clicksFor, type Click } from './timeline';
import { groupsOf } from './timeSignature';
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

/** The shortest take left once its count-in is cut off; stopped sooner, the whole recording is kept as it is. */
const SHORTEST_CUT_TAKE = 0.05;

/**
 * How many seconds at the start of a take recorded on its own (Record a take) are its count-in, cut off
 * so the take starts on the first beat the metronome clicked: then "Add to a track", which puts it at the
 * song's start, lines it up with the song's bars. `startAt` is where the engine started (before 0 by the
 * count-in), `firstSampleAt` when it says the first recorded sample arrived and `delay` the recording delay
 * (src/core/timeline.ts `recordingDelay`). 0 when nothing was counted in, or when stopped during the count-in.
 */
export function takeCountInCut(args: { startAt: number; firstSampleAt: number; delay: number; duration: number }): number {
  if (!(args.startAt < 0)) return 0;
  const cut = Math.max(0, args.delay - args.firstSampleAt);
  return args.duration - cut >= SHORTEST_CUT_TAKE ? cut : 0;
}

/** How long the metronome clicks along with a take recorded on its own; a longer one goes on without it. */
export const TAKE_CLICK_SECONDS = 600;

/**
 * The count-in and clicks for a take recorded on its own (Record a take), the same as a layer from the
 * song's start gets: the song's count-in, and the metronome while it's on. None for a song with no tempo.
 */
export function takeClicks(song: Pick<Song, 'bpm' | 'beatsPerBar' | 'countInBars'> & Parameters<typeof groupsOf>[0], settings: Pick<Settings, 'countInBars' | 'metronome'>): { startAt: number; clicks: Click[] } {
  return clicksFor({ bpm: song.bpm, beatsPerBar: song.beatsPerBar, groups: groupsOf(song), from: 0, until: TAKE_CLICK_SECONDS, countInBars: countInBarsOf(song, settings), metronome: settings.metronome });
}
