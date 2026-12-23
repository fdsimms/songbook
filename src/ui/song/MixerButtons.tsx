import type { SFSymbol } from 'expo-symbols';
import React from 'react';
import { Pressable, Text, View } from 'react-native';
import { Icon } from '../kit';
import { dim, radius, size, space, useColors, useRoomy, weight } from '../theme';

interface MixerButton {
  kind: string;
  title: string;
  icon: SFSymbol;
  fallback: string;
  /** How it stands now ("None saved"). Cut short where there's no room; VoiceOver reads all of it. */
  detail: string;
  /** Its panel is open, or, for a switch, it's on. */
  on: boolean;
  isSwitch?: boolean;
  onPress: () => void;
}

/**
 * What acts on the whole mix, above the mixer's strips (Mixer.tsx): four in a row where they fit, and on a
 * phone or between a roomy window's panels two by two (`pairs`, src/core/mixerLayout.ts), one line each, so every name is whole.
 */
export function MixerButtons({ buttons, pairs }: { buttons: MixerButton[]; pairs: boolean }) {
  const c = useColors();
  const roomy = useRoomy();
  const button = (b: MixerButton) => (
    <Pressable
      key={b.kind}
      accessibilityRole={b.isSwitch ? 'switch' : 'button'}
      accessibilityLabel={`${b.title}, ${b.detail}`}
      accessibilityState={b.isSwitch ? { checked: b.on } : { selected: b.on }}
      onPress={b.onPress}
      style={({ pressed }) => ({
        flex: 1,
        maxWidth: roomy && !pairs ? 240 : undefined,
        paddingVertical: pairs ? space.sm : space.xsm,
        paddingHorizontal: pairs ? space.smd : space.sm,
        borderRadius: radius.sm,
        backgroundColor: b.on ? c.accentSoft : c.fill,
        borderWidth: 1,
        borderColor: b.on ? c.accent : 'transparent',
        opacity: pressed ? dim.pressed : 1,
        gap: pairs ? space.xsm : space.xxs,
        ...(pairs ? { flexDirection: 'row', alignItems: 'baseline' } : null),
      })}
    >
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.xs, flexShrink: pairs ? 0 : 1, maxWidth: '100%' }}>
        {/* A phone has room for the words only. */}
        {roomy ? <Icon name={b.icon} size={12} color={c.accent} fallback={b.fallback} /> : null}
        <Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8} style={{ flexShrink: 1, color: c.ink, fontSize: size.small, fontWeight: weight.semibold }}>
          {b.title}
        </Text>
      </View>
      <Text numberOfLines={1} style={{ flexShrink: 1, color: c.inkSoft, fontSize: size.tiny }}>
        {b.detail}
      </Text>
    </Pressable>
  );
  const rows = pairs ? [buttons.slice(0, 2), buttons.slice(2)] : [buttons];
  return (
    <View style={{ gap: space.xsm, paddingHorizontal: space.lg }}>
      {rows.map((row) => (
        <View key={row[0].kind} style={{ flexDirection: 'row', gap: space.xsm }}>
          {row.map(button)}
        </View>
      ))}
    </View>
  );
}
