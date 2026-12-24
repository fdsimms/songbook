import { useCallback } from 'react';
import { trackColorIndexes } from '../../core/trackOrder';
import type { Song, Track } from '../../core/types';
import { trackColors, useColors, useIsDark } from '../theme';

/**
 * A track's color as it's drawn: `block` solid, with `onTrack` ink on it, and `line` for a thin mark on the page
 * (`trackColors`, src/ui/theme.ts). `accent` is that line on a light and a dark screen, for its settings (TrackAccent.tsx);
 * a group has none.
 */
export type TrackColor = { block: string; line: string; accent: { light: string; dark: string } | null };

/** Worked out once for a song's tracks, since every clip and row on screen asks. */
const known = new WeakMap<readonly Track[], ReturnType<typeof trackColorIndexes>>();
function colorsOf(tracks: readonly Track[]): ReturnType<typeof trackColorIndexes> {
  const had = known.get(tracks);
  if (had) return had;
  const made = trackColorIndexes(tracks);
  known.set(tracks, made);
  return made;
}

/**
 * A track's color (`trackColorIndexes`), which it keeps wherever it's moved. One function for every screen that shows a track, so its clip, its
 * mixer strip and its row in a list can't come out in different colors. A group is gray: it only holds other tracks.
 */
export function useTrackColor(): (song: Pick<Song, 'tracks'>, track: Pick<Track, 'id' | 'isGroup'> | null) => TrackColor {
  const { group, inkSoft } = useColors();
  const isDark = useIsDark();
  return useCallback(
    (song, track) => {
      if (track?.isGroup) return { block: group, line: inkSoft, accent: null };
      // One not in the song yet (the New track row) has the color the next one gets.
      const i = (colorsOf(song.tracks).get(track?.id ?? null) ?? 0) % trackColors.block.length;
      return { block: trackColors.block[i], line: trackColors.line[isDark ? 'dark' : 'light'][i], accent: { light: trackColors.line.light[i], dark: trackColors.line.dark[i] } };
    },
    [group, inkSoft, isDark],
  );
}
