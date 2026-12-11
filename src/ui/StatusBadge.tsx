import React from 'react';
import { Text, View } from 'react-native';
import type { SongStatus } from '../core/types';
import { radius, size, space, useColors, weight } from './theme';

export const STATUS_LABEL: Record<SongStatus, string> = {
  idea: 'Idea',
  writing: 'Writing',
  demo: 'Demo',
  done: 'Done',
};

/** Where a song is, as a small label. Done is the only one in color. */
export function StatusBadge({ status }: { status: SongStatus }) {
  const c = useColors();
  const done = status === 'done';
  return (
    <View style={{ backgroundColor: done ? c.accent : c.fill, borderRadius: radius.pill, paddingHorizontal: space.sm, paddingVertical: 2 }}>
      <Text style={{ color: done ? c.onAccent : c.inkSoft, fontSize: size.tiny, fontWeight: weight.semibold }}>{STATUS_LABEL[status]}</Text>
    </View>
  );
}
