import React from 'react';
import { Text, View } from 'react-native';
import { SONG_COLORS, type SongColorKey } from '../core/songColor';
import { weight } from './theme';

/** The plain color for a song color key, for a tile or a band. */
export function songTileColor(key: SongColorKey): string {
  return (SONG_COLORS.find((c) => c.key === key) ?? SONG_COLORS[0]).light;
}

/**
 * A square in the song's color with a letter or number in it: the song's place in a list (the song list,
 * setlists). White on every song color, in light and dark alike.
 */
export function SongTile({ color, text, side = 48 }: { color: SongColorKey; text: string; side?: number }) {
  return (
    <View
      importantForAccessibility="no-hide-descendants"
      accessibilityElementsHidden
      style={{ width: side, height: side, borderRadius: Math.round(side * 0.29), backgroundColor: songTileColor(color), alignItems: 'center', justifyContent: 'center' }}
    >
      <Text style={{ color: '#FFFFFF', fontSize: Math.round(side * 0.45), fontWeight: weight.bold }}>{text}</Text>
    </View>
  );
}

/** The first letter of a title, for its tile. */
export function initialOf(title: string): string {
  return (title.trim()[0] ?? '♪').toUpperCase();
}
