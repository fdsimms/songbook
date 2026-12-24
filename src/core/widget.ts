import { tileBars } from './mixPeaks';
import { sortSongs } from './search';
import { songColorOf } from './songColor';
import type { SongStatus, SongSummary } from './types';

/**
 * What the Recent songs widget shows (targets/widget/RecentSongs.swift): the songs changed last, each a
 * block in its color, and the newest one's waveform. The app writes this to the App Group whenever the
 * song list is read (src/state/recentSongsWidget.ts); the widget only draws it, and opens
 * tinpan://song/<id> when one is tapped.
 */

export interface WidgetSong {
  id: string;
  title: string;
  /** What's under the title: a cover's artist, "Instrumental", or the first line of the lyrics. Empty with none of them. */
  line: string;
  status: SongStatus;
  /** Its block's color, the bright one its tile has in the app, on light and dark alike. */
  color: string;
}

/** The newest song's waveform as bars from 0 to 1, for each size of the widget. */
export type WidgetWave = Record<keyof typeof WIDGET_BARS, number[]>;

/** The most the largest widget shows. */
export const WIDGET_SONGS = 4;

/** How many bars fit across the newest song's block in each size, about 5 points apart. The widget spreads them over the width it has. */
export const WIDGET_BARS = { small: 14, medium: 26, large: 58 } as const;

function newestSongs(songs: readonly SongSummary[]): SongSummary[] {
  return sortSongs(songs, 'edited').slice(0, WIDGET_SONGS);
}

/** The song whose waveform the widget shows: the newest, when it has something recorded. */
export function widgetWaveSong(songs: readonly SongSummary[]): SongSummary | null {
  const newest = newestSongs(songs)[0];
  return newest && (newest.mix || newest.latestTake) ? newest : null;
}

export function widgetSongs(songs: readonly SongSummary[]): WidgetSong[] {
  return newestSongs(songs).map((s) => ({
    id: s.id,
    title: s.title,
    line: s.artist || (s.instrumental ? 'Instrumental' : s.firstLine),
    status: s.status,
    color: songColorOf(s).dark,
  }));
}

/** The bars for a waveform's peaks (`songPicture`), or null when there's nothing to draw: no peaks, or silence. */
export function widgetWave(peaks: readonly number[]): WidgetWave | null {
  const bars = (count: number) => tileBars(peaks, count).map((v) => Math.round(v * 100) / 100);
  const wave = { small: bars(WIDGET_BARS.small), medium: bars(WIDGET_BARS.medium), large: bars(WIDGET_BARS.large) };
  return wave.small.length > 0 ? wave : null;
}

/** The file's text: the same songs give the same text, so the app can skip writing (and the widget reloading) when nothing changed. `wave` is the newest song's. */
export function widgetJson(songs: readonly SongSummary[], wave: WidgetWave | null): string {
  return JSON.stringify({ version: 2, songs: widgetSongs(songs), ...(wave ? { wave } : {}) });
}

/** The most the share extension's "Add to a song" list shows. */
export const SHARE_SONGS = 8;

/**
 * The songs the share extension (targets/share) offers under "Add to a song": the ones changed last,
 * with their colors for the dot beside each. A separate file from the widget's, so a longer list
 * doesn't redraw the widget. The extension only reads it and writes the chosen id into the recording's
 * details (`InboxPlan`, src/core/inbox.ts).
 */
export function shareSongsJson(songs: readonly SongSummary[]): string {
  return JSON.stringify({
    version: 1,
    songs: sortSongs(songs, 'edited')
      .slice(0, SHARE_SONGS)
      .map((s) => {
        const color = songColorOf(s);
        return { id: s.id, title: s.title, light: color.light, dark: color.dark };
      }),
  });
}
