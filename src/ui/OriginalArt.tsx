import React from 'react';
import { Image, View } from 'react-native';
import { Icon } from './kit';
import { radius, useColors, useWideScale } from './theme';

/** The album art of a cover's original (src/core/original.ts), or a plain tile with a note on it while there's none or it hasn't loaded. */
export function OriginalArt({ uri, side: phoneSide }: { uri?: string; side: number }) {
  const c = useColors();
  const side = Math.round(phoneSide * useWideScale());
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
