import type { SFSymbol } from 'expo-symbols';
import React from 'react';
import { Pressable, Text } from 'react-native';
import { Icon, tap } from '../kit';
import { dim, radius, size, useColors, weight } from '../theme';

/**
 * A track header's switch: mute and solo as the letters M and S, the way other DAWs label them (a
 * headphone for solo reads as hearing the track in headphones, which Hear yourself does), and record
 * (arming a track) as R. A letter sits in a quiet gray box while off, so a column of them doesn't crowd the
 * track names but still reads as buttons, and a solid box in its color while on, so on and off can't be
 * mistaken for each other at a glance.
 * The colors are the kind's, never the caller's: mute gray, solo yellow, and only an armed R red, so a
 * muted track can't be mistaken for one that records.
 */
export function LaneToggle({
  label,
  on,
  kind,
  onPress,
  disabled,
  width = 34,
  height = 28,
  ...face
}: ({ letter: string } | { icon: SFSymbol; fallback: string }) & {
  label: string;
  on: boolean;
  kind: 'mute' | 'solo' | 'record';
  onPress: () => void;
  disabled?: boolean;
  width?: number;
  height?: number;
}) {
  const c = useColors();
  const onColor = kind === 'mute' ? c.muted : kind === 'solo' ? c.solo : c.record;
  const onInk = kind === 'mute' ? c.onMuted : kind === 'solo' ? c.onSolo : c.bg;
  const letter = 'letter' in face ? face.letter : null;
  return (
    <Pressable
      accessibilityRole="switch"
      accessibilityLabel={label}
      accessibilityState={{ checked: on, disabled }}
      disabled={disabled}
      // Past its edges, more below than above, where a track's name is: 40 points tall to a finger, or 32 for a drum row's, which are stacked close.
      hitSlop={height < 24 ? 4 : { top: 6, bottom: 10, left: 3, right: 3 }}
      onPress={() => {
        tap();
        onPress();
      }}
      style={({ pressed }) => ({
        width,
        height,
        borderRadius: radius.xs,
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: on ? onColor : letter ? c.fill : 'transparent',
        cursor: 'pointer',
        opacity: disabled ? dim.disabled : pressed ? dim.pressed : 1,
      })}
    >
      {'letter' in face ? (
        <Text style={{ color: on ? onInk : c.inkSoft, fontSize: size.small, fontWeight: on ? weight.bold : weight.semibold }}>{face.letter}</Text>
      ) : (
        <Icon name={face.icon} color={on ? onInk : c.inkSoft} size={15} fallback={face.fallback} />
      )}
    </Pressable>
  );
}
