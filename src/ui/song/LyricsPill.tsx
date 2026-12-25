import type { SFSymbol } from 'expo-symbols';
import React from 'react';
import { Pressable, Text, View } from 'react-native';
import { Icon } from '../kit';
import { useHover } from '../useHover';
import { dim, radius, size, space, useColors, useWideScale, weight } from '../theme';

const HEIGHT = 40;

/**
 * A button in the row at the top of the lyrics (LyricsPane.tsx), and Done wherever they're typed: Done in the accent (`main`), View quiet.
 * `open` is for View, washed while its panel is up; `count` is how many of its switches are on.
 */
export function LyricsPill({ title, hint, icon, fallback, main, open, count = 0, menu, onPress }: { title: string; hint?: string; icon?: SFSymbol; fallback?: string; main?: boolean; open?: boolean; count?: number; /** It opens more to pick from, so an arrow says so. */ menu?: boolean; onPress: () => void }) {
  const c = useColors();
  const hover = useHover();
  const wide = useWideScale();
  const ink = main ? c.onAccent : open ? c.accent : c.ink;
  return (
    <Pressable
      {...hover.props}
      accessibilityRole="button"
      accessibilityLabel={count > 0 ? `${title}, ${count} on` : title}
      accessibilityHint={hint}
      accessibilityState={open === undefined ? undefined : { expanded: open }}
      onPress={onPress}
      style={({ pressed }) => ({
        minHeight: Math.round(HEIGHT * wide),
        paddingHorizontal: space.md + space.xxs,
        borderRadius: radius.pill,
        flexDirection: 'row',
        alignItems: 'center',
        gap: space.xsm,
        backgroundColor: main ? c.accent : open ? c.accentSoft : hover.hovered ? c.hover : c.fill,
        cursor: 'pointer',
        opacity: pressed ? dim.pressed : 1,
      })}
    >
      {icon ? <Icon name={icon} color={ink} size={17} fallback={fallback} /> : null}
      <Text style={{ color: ink, fontSize: size.callout, fontWeight: weight.semibold }}>{title}</Text>
      {count > 0 ? (
        <View style={{ minWidth: 18, height: 18, borderRadius: radius.pill, paddingHorizontal: space.xs, backgroundColor: c.accent, alignItems: 'center', justifyContent: 'center' }}>
          <Text style={{ color: c.onAccent, fontSize: size.tiny, fontWeight: weight.bold }}>{count}</Text>
        </View>
      ) : menu ? (
        <Icon name="chevron.down" color={open ? c.accent : c.inkFaint} size={11} fallback="⌄" />
      ) : null}
    </Pressable>
  );
}
