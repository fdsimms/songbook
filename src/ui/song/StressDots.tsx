import React from 'react';
import { View } from 'react-native';
import type { Stress } from '../../core/words';
import { stroke, useColors } from '../theme';

/**
 * A line's stresses as dots of one size: filled for stressed, an outline for unstressed, a small
 * dot for a word the dictionary lacks. Drawn as views because the ● and ○ characters are different
 * sizes in most fonts, which made stressed and unstressed syllables look unequal.
 */
export function StressDots({ stresses, dot = 10, color }: { stresses: readonly Stress[]; dot?: number; /** On a block where the page's gray wouldn't show. */ color?: string }) {
  const c = useColors();
  const ink = color ?? c.inkSoft;
  const label = `Stresses: ${stresses.map((s) => (s === 'strong' ? 'strong' : s === 'weak' ? 'weak' : 'unknown')).join(' ')}`;
  return (
    <View accessible accessibilityLabel={label} style={{ flexDirection: 'row', flexWrap: 'wrap', gap: dot / 3 }}>
      {stresses.map((s, i) => (
        <View key={i} style={{ width: dot, height: dot, alignItems: 'center', justifyContent: 'center' }}>
          <View
            style={
              s === 'unknown'
                ? { width: dot / 3, height: dot / 3, borderRadius: dot, backgroundColor: color ?? c.inkFaint }
                : { width: dot, height: dot, borderRadius: dot, borderWidth: stroke.line, borderColor: ink, backgroundColor: s === 'strong' ? ink : 'transparent' }
            }
          />
        </View>
      ))}
    </View>
  );
}
