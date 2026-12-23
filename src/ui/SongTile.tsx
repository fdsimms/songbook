import React from 'react';
import { Text, View } from 'react-native';
import { tileBars } from '../core/mixPeaks';
import { SONG_COLORS, type SongColorKey } from '../core/songColor';
import type { SongSummary } from '../core/types';
import { canReadPeaks, useSongPeaks } from '../state/peaks';
import type { Storage } from '../state/storage';
import { radius, useColors, useWideScale, weight } from './theme';

/**
 * A song's color as a bright block with dark ink (`onTrack`) on it, like a track's clips: its tile, its card at the top
 * of the list, its mark beside the title. The band at the top of its screen is the deeper `light`, with white on it.
 */
export function songTileColor(key: SongColorKey): string {
  return (SONG_COLORS.find((c) => c.key === key) ?? SONG_COLORS[0]).dark;
}

/** How many bars a song's tile draws of its waveform. */
const TILE_BARS = 7;

/**
 * A square in the song's color with a letter or number in it: the song's place in a list (the song list,
 * setlists). Dark ink on every song color, in light and dark alike. Given `wave`, it draws the song's
 * waveform as a few bars instead of the letter (the song list, `SongWaveTile`): null while it's read, which
 * is the plain color, so the tile never swaps a letter for a waveform.
 */
export function SongTile({ color, text, side: phoneSide = 48, wave }: { color: SongColorKey; text: string; side?: number; wave?: readonly number[] | null }) {
  const c = useColors();
  const side = Math.round(phoneSide * useWideScale());
  const bars = wave ? tileBars(wave, TILE_BARS) : [];
  const barW = Math.max(2, Math.round(side / 16));
  return (
    <View
      importantForAccessibility="no-hide-descendants"
      accessibilityElementsHidden
      style={{ width: side, height: side, borderRadius: Math.round(side * 0.29), backgroundColor: songTileColor(color), alignItems: 'center', justifyContent: 'center', flexDirection: 'row', gap: barW - 1 }}
    >
      {wave === undefined ? (
        <Text style={{ color: c.onTrack, fontSize: Math.round(phoneSide * 0.45), fontWeight: weight.bold }}>{text}</Text>
      ) : (
        bars.map((h, i) => <View key={i} style={{ width: barW, height: Math.max(barW, Math.round(h * side * 0.52)), borderRadius: radius.pill, backgroundColor: c.onTrack }} />)
      )}
    </View>
  );
}

/**
 * A song's tile in the song list: its waveform (`useSongPeaks`, its mix or else its latest take) when it
 * has something recorded and this device can read it, its initial otherwise.
 */
export function SongWaveTile({ song, storage, side }: { song: Pick<SongSummary, 'id' | 'updatedAt' | 'mix' | 'latestTake' | 'color' | 'title'>; storage: Storage | null; side: number }) {
  const peaks = useSongPeaks(song, storage);
  const recorded = canReadPeaks && !!storage && (!!song.mix || !!song.latestTake);
  return <SongTile color={song.color} text={initialOf(song.title)} side={side} wave={recorded ? peaks : undefined} />;
}

import { initialOf } from '../core/songColor';
export { initialOf };
