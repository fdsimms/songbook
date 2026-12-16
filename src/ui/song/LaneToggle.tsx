import type { SFSymbol } from 'expo-symbols';
import React from 'react';
import { Pressable, Text } from 'react-native';
import { Icon, tap } from '../kit';
import { radius, size, useColors, weight } from '../theme';

/**
 * A track header's switch: mute and solo as the letters M and S, the way other DAWs label them (a
 * headphone for solo reads as hearing the track in headphones, which Hear yourself does), and record
 * (arming a track) as R. A letter sits in a clearly outlined box while off, so it still reads as a button,
 * and a solid box in its color while on, so on and off can't be mistaken for each other at a glance.
 */
export function LaneToggle({
  label,
  on,
  onColor,
  onPress,
  disabled,
  width = 34,
  ...face
}: ({ letter: string } | { icon: SFSymbol; fallback: string }) & {
  label: string;
  on: boolean;
  onColor: string;
  onPress: () => void;
  disabled?: boolean;
  width?: number;
}) {
  const c = useColors();
  const letter = 'letter' in face ? face.letter : null;
  return (
    <Pressable
      accessibilityRole="switch"
      accessibilityLabel={label}
      accessibilityState={{ checked: on, disabled }}
      disabled={disabled}
      hitSlop={4}
      onPress={() => {
        tap();
        onPress();
      }}
      style={({ pressed }) => ({
        width,
        height: 28,
        borderRadius: radius.sm - 2,
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: on ? onColor : pressed ? c.fill : 'transparent',
        borderWidth: letter ? 1 : 0,
        borderColor: on ? onColor : c.inkFaint,
        opacity: disabled ? 0.35 : 1,
      })}
    >
      {'letter' in face ? (
        <Text style={{ color: on ? c.bg : c.ink, fontSize: size.small, fontWeight: weight.bold }}>{face.letter}</Text>
      ) : (
        <Icon name={face.icon} color={on ? c.bg : c.inkSoft} size={15} fallback={face.fallback} />
      )}
    </Pressable>
  );
}
