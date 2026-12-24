import React from 'react';
import { Image, View } from 'react-native';
import { artworkAt } from '../core/original';
import { useApp } from '../state/AppState';
import { Icon } from './kit';
import { radius, useColors, useWideScale } from './theme';

/** Apple's address for the art is asked for at this many pixels a point, the sharpest screen's. */
const PIXELS = 3;

/**
 * The album art of a cover's original (src/core/original.ts), or a plain tile with a note on it while there's
 * none, it hasn't loaded, or Apple Music is off in Settings (`artworkAt`). Every screen shows it through here.
 */
export function OriginalArt({ artwork, side: phoneSide }: { artwork?: string; side: number }) {
  const c = useColors();
  const { settings } = useApp();
  const side = Math.round(phoneSide * useWideScale());
  const uri = artworkAt(artwork, side * PIXELS, settings.appleMusic);
  return (
    <View
      importantForAccessibility="no-hide-descendants"
      accessibilityElementsHidden
      style={{ width: side, height: side, borderRadius: Math.min(radius.md, Math.round(side * 0.18)), backgroundColor: c.fill, overflow: 'hidden', alignItems: 'center', justifyContent: 'center' }}
    >
      {uri ? <Image source={{ uri }} style={{ width: side, height: side }} /> : <Icon name="music.note" color={c.inkFaint} size={Math.round(side * 0.4)} fallback="♪" />}
    </View>
  );
}
