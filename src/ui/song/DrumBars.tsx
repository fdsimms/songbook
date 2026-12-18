import React from 'react';
import { Pressable, Text, View } from 'react-native';
import { DRUM_SOUNDS, MAX_BEAT_BARS } from '../../core/drums';
import type { DrumSteps } from '../../core/types';
import { Icon, pressDim, tap } from '../kit';
import { dim, radius, size, space, useColors, weight } from '../theme';

/**
 * A beat's bars (src/core/drums.ts `barsOf`), one button each with a dot for every step that has a
 * hit, so the bars not shown can be told apart at a glance, and Add a bar after them. Above the
 * Drums panel's grid, which shows the bar picked here.
 */
export function DrumBars({
  bars,
  shown,
  starts,
  color,
  disabled,
  onShow,
  onAdd,
}: {
  bars: readonly DrumSteps[];
  shown: number;
  /** Where each group of steps starts, then the bar's length (`stepGroups`). */
  starts: number[];
  color: string;
  disabled: boolean;
  onShow: (bar: number) => void;
  onAdd: () => void;
}) {
  const c = useColors();
  const n = starts[starts.length - 1];
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.xs }}>
      {bars.map((steps, b) => {
        const on = b === shown;
        return (
          <Pressable
            key={b}
            accessibilityRole="tab"
            accessibilityState={{ selected: on }}
            accessibilityLabel={`Bar ${b + 1}`}
            onPress={() => {
              if (!on) tap();
              onShow(b);
            }}
            style={pressDim({
              flexGrow: 1,
              flexBasis: 72,
              minHeight: 48,
              borderRadius: radius.sm,
              alignItems: 'center',
              justifyContent: 'center',
              gap: space.xs,
              backgroundColor: on ? c.raised : c.fill,
              borderWidth: 1,
              borderColor: on ? color : 'transparent',
            })}
          >
            <Text style={{ color: on ? c.ink : c.inkSoft, fontSize: size.small, fontWeight: weight.semibold }}>Bar {b + 1}</Text>
            <View style={{ flexDirection: 'row', gap: 1 }}>
              {Array.from({ length: n }, (_, s) => {
                const hit = DRUM_SOUNDS.some((sound) => (steps[sound]?.[s] ?? 0) > 0);
                return <View key={s} style={{ width: 4, height: 4, borderRadius: radius.xxs, marginLeft: s > 0 && starts.includes(s) ? 2 : 0, backgroundColor: hit ? color : c.border }} />;
              })}
            </View>
          </Pressable>
        );
      })}
      {bars.length < MAX_BEAT_BARS ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`Add a bar, a copy of bar ${shown + 1}`}
          disabled={disabled}
          onPress={() => {
            tap();
            onAdd();
          }}
          style={pressDim({
            flexGrow: 1,
            flexBasis: 72,
            minHeight: 48,
            borderRadius: radius.sm,
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'center',
            gap: space.xs,
            backgroundColor: c.fill,
            opacity: disabled ? dim.disabled : 1,
          })}
        >
          <Icon name="plus" color={c.ink} size={14} fallback="+" />
          <Text style={{ color: c.ink, fontSize: size.small, fontWeight: weight.semibold }}>Add a bar</Text>
        </Pressable>
      ) : null}
    </View>
  );
}
