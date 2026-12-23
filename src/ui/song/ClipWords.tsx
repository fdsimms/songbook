import React from 'react';
import { Text, View } from 'react-native';
import { wordsOnClip } from '../../core/transcript';
import type { Clip, Take } from '../../core/types';
import { useTextScale } from '../AppFont';
import { size, useColors } from '../theme';

/** About how wide a letter of the tiny size is drawn, as a share of the font size. */
const CHAR_WIDTH = 0.55;

/**
 * The words heard in a clip's take (Write down the words), along the bottom of the clip where they're
 * sung, following its trim. Only once the Tracks tab is zoomed in far enough to read them
 * (`wordsOnClip`), and never in the way of a touch.
 */
export function ClipWords({ take, clip, pps }: { take: Take | undefined; clip: Pick<Clip, 'offset' | 'length'>; pps: number }) {
  const c = useColors();
  const scale = useTextScale();
  const placed = wordsOnClip(take, clip, pps, size.tiny * scale * CHAR_WIDTH);
  if (placed.length === 0) return null;
  return (
    <View pointerEvents="none" style={{ position: 'absolute', left: 0, right: 0, bottom: 2, height: size.tiny * scale * 1.4 }}>
      {placed.map((w, i) => (
        <Text key={i} numberOfLines={1} style={{ position: 'absolute', left: w.x + 2, color: c.onTrack, fontSize: size.tiny }}>
          {w.text}
        </Text>
      ))}
    </View>
  );
}
