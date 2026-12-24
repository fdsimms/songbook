import React from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { bandName } from '../../core/eq';
import type { EqBand } from '../../core/types';
import { pressDim, tap } from '../kit';
import { radius, size, space, stroke, tabular, weight } from '../theme';
import { useCardInk } from './EffectCardParts';

/**
 * The EQ's bands as chips on its open card (EqCard.tsx), numbered as their dots on the graph are. The number at the
 * front of each turns that band on or off without opening it, so the bands of a track can be A/B'd one after another
 * while a section loops; the name picks the band. An off band is dimmed with a struck name and a hollow number.
 */
export function EqBandChips({ bands, selected, onPick, onToggle }: { bands: readonly EqBand[]; selected: number; onPick: (index: number) => void; onToggle: (index: number, on: boolean) => void }) {
  const card = useCardInk();
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: space.xs }}>
      {bands.map((b, i) => {
        const picked = i === selected;
        const ink = picked ? card.segments.on : card.ink;
        const name = bandName(b);
        return (
          <View key={i} style={{ minHeight: 34, borderRadius: radius.pill, flexDirection: 'row', alignItems: 'center', backgroundColor: picked ? card.segments.piece : card.wash, opacity: b.on ? 1 : 0.55 }}>
            <Pressable
              accessibilityRole="switch"
              accessibilityLabel={`Band ${i + 1}, ${name}`}
              accessibilityState={{ checked: b.on }}
              hitSlop={{ top: 6, bottom: 6 }}
              onPress={() => {
                tap();
                onToggle(i, !b.on);
              }}
              style={pressDim({ minHeight: 34, paddingLeft: space.xsm, paddingRight: space.xsm, justifyContent: 'center' })}
            >
              <View style={{ minWidth: 22, height: 22, borderRadius: radius.pill, borderWidth: stroke.line, borderColor: ink, backgroundColor: b.on ? ink : 'transparent', alignItems: 'center', justifyContent: 'center' }}>
                <Text style={{ color: b.on ? (picked ? card.segments.piece : card.back) : ink, fontSize: size.micro, fontWeight: weight.bold, ...tabular }}>{i + 1}</Text>
              </View>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              accessibilityState={{ selected: picked }}
              accessibilityLabel={`Open band ${i + 1}, ${name}`}
              onPress={() => {
                tap();
                onPick(i);
              }}
              style={pressDim({ minHeight: 34, paddingRight: space.md, justifyContent: 'center' })}
            >
              <Text style={{ color: ink, fontSize: size.small, fontWeight: weight.semibold, textDecorationLine: b.on ? 'none' : 'line-through' }}>{name}</Text>
            </Pressable>
          </View>
        );
      })}
    </ScrollView>
  );
}
