import React from 'react';
import { Pressable, View } from 'react-native';
import { Icon } from '../kit';
import { space, useColors } from '../theme';
import { SONG_REVERB_H } from './SongReverbPanel';

/**
 * A lane of one of the rows under the tracks (Song reverb, Song echo, Whole mix, Compare, Mix versions,
 * Check the mix): the value and a chevron after it, so it reads as a row that opens a
 * panel. The lane is as wide as the visible timeline and doesn't scroll with it, so the value and chevron
 * stay beside the row's name. The chevron sits right after the value. The open row fills and its chevron points down
 * in the accent. Every one of the six is built on this, so the cue can't differ between them.
 */
export function MixLaneCell({
  label,
  width,
  selected,
  onPress,
  children,
}: {
  label: string;
  width: number;
  selected: boolean;
  onPress: () => void;
  children: React.ReactNode;
}) {
  const c = useColors();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${label} timeline`}
      accessibilityState={{ selected }}
      onPress={onPress}
      style={{
        width,
        height: SONG_REVERB_H,
        borderBottomWidth: 1,
        borderBottomColor: c.border,
        flexDirection: 'row',
        alignItems: 'center',
        gap: space.sm,
        paddingHorizontal: space.sm,
        backgroundColor: selected ? c.fill : undefined,
      }}
    >
      <View style={{ flexShrink: 1, justifyContent: 'center' }}>{children}</View>
      <View style={{ transform: [{ rotate: selected ? '90deg' : '0deg' }] }}>
        <Icon name="chevron.right" size={13} color={selected ? c.accent : c.inkFaint} fallback="›" />
      </View>
    </Pressable>
  );
}
