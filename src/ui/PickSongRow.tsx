import React from 'react';
import { Pressable, Text, View } from 'react-native';
import type { SongColorKey } from '../core/songColor';
import { Icon, tap } from './kit';
import { initialOf, SongTile } from './SongTile';
import { size, space, useColors } from './theme';
import { useHover } from './useHover';

/**
 * A song in an "Add songs" list (an album's, a setlist's): the whole row adds it, not only the plus at its end.
 * `note` says where the song already is; `disabled` (a song that can only be added once) greys the plus and ignores taps.
 */
export function PickSongRow({ title, color, note, disabled, onAdd }: { title: string; color: SongColorKey; note?: string; disabled?: boolean; onAdd: () => void }) {
  const c = useColors();
  const hover = useHover();
  return (
    <Pressable
      {...hover.props}
      accessibilityRole="button"
      accessibilityLabel={`Add ${title}`}
      accessibilityState={{ disabled: !!disabled }}
      disabled={disabled}
      onPress={() => {
        tap();
        onAdd();
      }}
      style={({ pressed }) => ({
        flexDirection: 'row',
        alignItems: 'center',
        gap: space.md,
        minHeight: 44,
        backgroundColor: pressed ? c.border : hover.hovered && !disabled ? c.hover : 'transparent',
        cursor: 'pointer',
      })}
    >
      <SongTile color={color} text={initialOf(title)} side={32} />
      <View style={{ flex: 1 }}>
        <Text style={{ color: c.ink, fontSize: size.body }}>{title}</Text>
        {note ? <Text style={{ color: c.inkSoft, fontSize: size.small }}>{note}</Text> : null}
      </View>
      <View style={{ width: 44, alignItems: 'center', opacity: disabled ? 0.4 : 1 }}>
        <Icon name="plus.circle.fill" color={c.accent} size={26} fallback="+" />
      </View>
    </Pressable>
  );
}
