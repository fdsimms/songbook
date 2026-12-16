import React from 'react';
import { Pressable, Text } from 'react-native';
import type { SFSymbol } from 'expo-symbols';
import { Icon, tap } from './kit';
import { MoreMenu } from './MoreMenu';
import { radius, size, space, useColors, useWideScale, weight } from './theme';

/**
 * A pill that reads what's picked and opens a menu of the other choices: the song list's stage, kind and
 * sort on a phone, where a row of pills for each took three lines. The choice picked is listed but can't
 * be tapped, as the Sort menu always did. `on` fills it in ink, for a filter that hides songs.
 */
export function FilterMenu<T extends string>({ options, value, onChange, label, menuLabel, icon, fallback, on }: { options: { value: T; label: string; menu?: string }[]; value: T; onChange: (v: T) => void; /** What VoiceOver says before the choice ("Stage"). */ label: string; /** The menu's action sheet title. */ menuLabel?: string; icon?: SFSymbol; fallback?: string; on?: boolean }) {
  const c = useColors();
  const wide = useWideScale();
  const picked = options.find((o) => o.value === value) ?? options[0];
  const ink = on ? c.bg : c.ink;
  return (
    <MoreMenu
      label={`${label}: ${picked.label}`}
      title={menuLabel}
      items={options.map((o) => ({ title: o.menu ?? o.label, disabled: o.value === value, onPress: () => onChange(o.value) }))}
      trigger={(open) => (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`${label}: ${picked.label}`}
          onPress={() => {
            tap();
            open();
          }}
          style={({ pressed }) => ({
            minHeight: Math.round(34 * wide),
            paddingHorizontal: space.md,
            borderRadius: radius.pill,
            flexDirection: 'row',
            alignItems: 'center',
            gap: space.xs + 1,
            backgroundColor: on ? c.ink : c.fill,
            opacity: pressed ? 0.75 : 1,
          })}
        >
          {icon ? <Icon name={icon} color={ink} size={Math.round(13 * wide)} fallback={fallback} /> : null}
          <Text numberOfLines={1} style={{ color: ink, fontSize: size.small, fontWeight: weight.semibold }}>
            {picked.label}
          </Text>
          <Icon name="chevron.down" color={on ? c.bg : c.inkSoft} size={Math.round(11 * wide)} fallback="▾" />
        </Pressable>
      )}
    />
  );
}
