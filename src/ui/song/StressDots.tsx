import React from 'react';
import { View } from 'react-native';
import type { Stress } from '../../core/words';
import { stroke, useColors } from '../theme';

/**
 * A line's stresses as dots of one size: filled for stressed, an outline for unstressed, a small
 * dot for a word the dictionary lacks. Drawn as views because the ● and ○ characters are different
 * sizes in most fonts, which made stressed and unstressed syllables look unequal.
 */
export function StressDots({ stresses, dot = 10 }: { stresses: readonly Stress[]; dot?: number }) {
  const c = useColors();
  const label = `Stresses: ${stresses.map((s) => (s === 'strong' ? 'strong' : s === 'weak' ? 'weak' : 'unknown')).join(' ')}`;
  return (
    <View accessible accessibilityLabel={label} style={{ flexDirection: 'row', flexWrap: 'wrap', gap: dot / 3 }}>
      {stresses.map((s, i) => (
        <View key={i} style={{ width: dot, height: dot, alignItems: 'center', justifyContent: 'center' }}>
          <View
            style={
              s === 'unknown'
                ? { width: dot / 3, height: dot / 3, borderRadius: dot, backgroundColor: c.inkFaint }
                : { width: dot, height: dot, borderRadius: dot, borderWidth: stroke.line, borderColor: c.inkSoft, backgroundColor: s === 'strong' ? c.inkSoft : 'transparent' }
            }
          />
        </View>
      ))}
    </View>
  );
}
