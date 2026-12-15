import React from 'react';
import { Text, View } from 'react-native';
import { reductionFill, reductionLabel } from '../../core/meters';
import { useTrackReduction } from '../../state/meters';
import { radius, size, space, tabular, useColors } from '../theme';
import { SubLabel } from './EffectParts';

/**
 * How many dB a track's compression is turning it down while the song plays (src/core/meters.ts
 * `turnedDown`, read from the engine through src/state/meters.ts). The bar fills from the left as the
 * turn-down grows, and says nothing but a hint while nothing plays.
 */
export function CompressionMeter({ trackId }: { trackId: string }) {
  const c = useColors();
  const db = useTrackReduction(trackId);
  const text = db === null ? 'Play the song to see it' : reductionLabel(db);
  return (
    <View style={{ gap: space.xs }} accessible accessibilityRole="progressbar" accessibilityLabel="Compression meter" accessibilityValue={{ text }}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
        <SubLabel>Turning down</SubLabel>
        <Text style={{ color: c.ink, fontSize: size.small, ...tabular }}>{text}</Text>
      </View>
      <View style={{ height: 8, borderRadius: radius.sm, backgroundColor: c.fill, overflow: 'hidden' }}>
        <View style={{ width: `${(db === null ? 0 : reductionFill(db)) * 100}%`, height: 8, backgroundColor: c.accent }} />
      </View>
    </View>
  );
}
