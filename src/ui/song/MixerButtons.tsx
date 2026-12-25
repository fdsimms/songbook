import type { SFSymbol } from 'expo-symbols';
import React from 'react';
import { Pressable, Text, useWindowDimensions, View } from 'react-native';
import { mixerButtonsInPairs } from '../../core/mixerLayout';
import { useTextScale } from '../AppFont';
import { Button } from '../kit';
import { NotYet } from '../Skeleton';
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

/** The buttons while the song is read: their names, with how each stands still to come. */
export function MixerButtonsToCome() {
  const c = useColors();
  const { width } = useWindowDimensions();
  const pairs = mixerButtonsInPairs(width, useTextScale());
  const rows = pairs ? [TITLES.slice(0, 2), TITLES.slice(2)] : [TITLES];
  return (
    <NotYet style={{ gap: space.xsm, paddingHorizontal: space.lg }}>
      {rows.map((row) => (
        <View key={row[0]} style={{ flexDirection: 'row', gap: space.xsm }}>
          {row.map((title) => (
            <View key={title} style={{ ...cell(pairs), backgroundColor: c.fill, borderColor: 'transparent' }}>
              <Text numberOfLines={1} style={{ flexShrink: pairs ? 0 : 1, color: c.ink, fontSize: size.small, fontWeight: weight.semibold }}>
                {title}
              </Text>
              {pairs ? null : <Text style={{ fontSize: size.tiny }}> </Text>}
            </View>
          ))}
        </View>
      ))}
    </NotYet>
  );
}
/** In the order they're in. */
export const MIXER_TITLES = { compare: 'Compare', raw: 'Hear raw', mixVersions: 'Mix versions', mixCheck: 'Check the mix' } as const;
const TITLES = Object.values(MIXER_TITLES);

const cell = (pairs: boolean) => ({
  flex: 1,
  paddingVertical: pairs ? space.sm : space.xsm,
  paddingHorizontal: pairs ? space.smd : space.sm,
  borderRadius: radius.sm,
  borderWidth: 1,
  gap: pairs ? space.xsm : space.xxs,
  ...(pairs ? { flexDirection: 'row' as const, alignItems: 'baseline' as const } : null),
});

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
        ...cell(pairs),
        backgroundColor: b.on ? c.accentSoft : c.fill,
        borderColor: b.on ? c.accent : 'transparent',
        opacity: pressed ? dim.pressed : 1,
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
