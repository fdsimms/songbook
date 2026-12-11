import { sortSongs } from './search';
import type { SongStatus, SongSummary } from './types';

/**
 * What the Recent songs widget shows (targets/widget/RecentSongs.swift): the songs changed last, each
 * with its first line. The app writes this to the App Group whenever the song list is read; the widget
 * only draws it, and opens tinpan://song/<id> when one is tapped.
 */

export interface WidgetSong {
  id: string;
  title: string;
  /** The first line of the lyrics, or empty. */
  line: string;
  status: SongStatus;
}

/** The most the largest widget shows. */
export const WIDGET_SONGS = 4;

export function widgetSongs(songs: readonly SongSummary[]): WidgetSong[] {
  return sortSongs(songs, 'edited')
    .slice(0, WIDGET_SONGS)
    .map((s) => ({ id: s.id, title: s.title, line: s.firstLine, status: s.status }));
}

/** The file's text: the same songs give the same text, so the app can skip writing (and the widget reloading) when nothing changed. */
export function widgetJson(songs: readonly SongSummary[]): string {
  return JSON.stringify({ version: 1, songs: widgetSongs(songs) });
}
