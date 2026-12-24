import { useCallback } from 'react';
import type { Song, Track } from '../../core/types';
import { trackColors, useColors, useIsDark } from '../theme';

/**
 * A track's color as it's drawn: `block` solid, with `onTrack` ink on it, and `line` for a thin mark on the page
 * (`trackColors`, src/ui/theme.ts). `accent` is that line on a light and a dark screen, for its settings (TrackAccent.tsx);
 * a group has none.
 */
export type TrackColor = { block: string; line: string; accent: { light: string; dark: string } | null };

/**
 * A track's color, from its place in the song. One function for every screen that shows a track, so its clip, its
 * mixer strip and its row in a list can't come out in different colors. A group is gray: it only holds other tracks.
 */
export function useTrackColor(): (song: Pick<Song, 'tracks'>, track: Pick<Track, 'id' | 'isGroup'> | null) => TrackColor {
  const { group, inkSoft } = useColors();
  const isDark = useIsDark();
  return useCallback(
    (song, track) => {
      if (track?.isGroup) return { block: group, line: inkSoft, accent: null };
      // One not in the song yet (the New track row) has the color the next one gets.
      const index = track ? song.tracks.findIndex((t) => t.id === track.id) : song.tracks.length;
      const i = Math.max(0, index) % trackColors.block.length;
      return { block: trackColors.block[i], line: trackColors.line[isDark ? 'dark' : 'light'][i], accent: { light: trackColors.line.light[i], dark: trackColors.line.dark[i] } };
    },
    [group, inkSoft, isDark],
  );
}
