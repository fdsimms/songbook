import React from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { bandName } from '../../core/eq';
import type { EqBand } from '../../core/types';
import { pressDim, tap } from '../kit';
import { radius, size, space, stroke, useColors, weight } from '../theme';

/**
 * The EQ's bands as chips (EqPanel.tsx). The dot at the front of each turns that band on or off without
 * opening it, so the bands of a track can be A/B'd one after another while a section loops; the name
 * picks the band. An off band is dimmed with a struck name and a hollow dot.
 */
export function EqBandChips({ bands, selected, onPick, onToggle }: { bands: readonly EqBand[]; selected: number; onPick: (index: number) => void; onToggle: (index: number, on: boolean) => void }) {
  const c = useColors();
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: space.xs }}>
      {bands.map((b, i) => {
        const picked = i === selected;
        const ink = picked ? c.onAccent : c.ink;
        const name = bandName(b);
        return (
          <View key={i} style={{ minHeight: 34, borderRadius: radius.pill, flexDirection: 'row', alignItems: 'center', backgroundColor: picked ? c.accent : c.fill, opacity: b.on ? 1 : 0.45 }}>
            <Pressable
              accessibilityRole="switch"
              accessibilityLabel={`Band ${name}`}
              accessibilityState={{ checked: b.on }}
              hitSlop={{ top: 6, bottom: 6 }}
              onPress={() => {
                tap();
                onToggle(i, !b.on);
              }}
              style={pressDim({ minHeight: 34, paddingLeft: space.md, paddingRight: space.sm, justifyContent: 'center' })}
            >
              <View style={{ width: 10, height: 10, borderRadius: radius.pill, borderWidth: stroke.line, borderColor: ink, backgroundColor: b.on ? ink : 'transparent' }} />
            </Pressable>
            <Pressable
              accessibilityRole="button"
              accessibilityState={{ selected: picked }}
              accessibilityLabel={`Open band ${name}`}
              onPress={() => {
                tap();
                onPick(i);
              }}
              style={pressDim({ minHeight: 34, paddingRight: space.md, justifyContent: 'center' })}
            >
              <Text style={{ color: ink, fontSize: size.small, fontWeight: weight.medium, textDecorationLine: b.on ? 'none' : 'line-through' }}>{name}</Text>
            </Pressable>
          </View>
        );
      })}
    </ScrollView>
  );
}
