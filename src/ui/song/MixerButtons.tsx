import type { SFSymbol } from 'expo-symbols';
import React from 'react';
import { Pressable, Text, useWindowDimensions, View } from 'react-native';
import { mixerButtonsInPairs } from '../../core/mixerLayout';
import { useTextScale } from '../AppFont';
import { Button } from '../kit';
import { dim, radius, size, space, useColors, weight } from '../theme';

export interface MixerButton {
  kind: string;
  title: string;
  icon: SFSymbol;
  /** How it stands now ("None saved"). Cut short where there's no room; VoiceOver reads all of it. */
  detail: string;
  /** Its panel is open, or, for a switch, it's on. */
  on: boolean;
  isSwitch?: boolean;
  onPress: () => void;
}

/**
 * What acts on the whole mix (Mixer.tsx `useMixerButtons`): over a phone's strips, four in a row where they fit and two
 * by two where they don't (src/core/mixerLayout.ts), so every name is whole. In the drawer's top row (`layout="bar"`)
 * they're small buttons, and VoiceOver reads how each stands.
 */
export function MixerButtons({ buttons, layout }: { buttons: MixerButton[]; layout?: 'bar' }) {
  const c = useColors();
  const { width } = useWindowDimensions();
  const pairs = mixerButtonsInPairs(width, useTextScale());
  if (layout === 'bar') return <>{buttons.map((b) => <Button key={b.kind} title={b.title} icon={b.icon} small on={b.on} accessibilityLabel={`${b.title}, ${b.detail}`} onPress={b.onPress} />)}</>;
  const button = (b: MixerButton) => (
    <Pressable
      key={b.kind}
      accessibilityRole={b.isSwitch ? 'switch' : 'button'}
      accessibilityLabel={`${b.title}, ${b.detail}`}
      accessibilityState={b.isSwitch ? { checked: b.on } : { selected: b.on }}
      onPress={b.onPress}
      style={({ pressed }) => ({
        flex: 1,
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
      <View style={{ flexShrink: pairs ? 0 : 1, maxWidth: '100%' }}>
        <Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8} style={{ color: c.ink, fontSize: size.small, fontWeight: weight.semibold }}>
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
