import React from 'react';
import { Text, View } from 'react-native';
import type { SongStatus } from '../core/types';
import { radius, size, space, useColors, weight } from './theme';

/** A song's status as a word. `writing` is shown as Sketch; the files keep the word they always had. */
export const STATUS_LABEL: Record<SongStatus, string> = {
  idea: 'Idea',
  writing: 'Sketch',
  demo: 'Demo',
  done: 'Done',
};

/** The statuses as the song list's filters name them. */
export const STATUS_PLURAL: Record<SongStatus, string> = {
  idea: 'Ideas',
  writing: 'Sketches',
  demo: 'Demos',
  done: 'Done',
};

/** Where a song is, as a small gray label: every status looks alike, so the song's color stays the only color on its row. */
export function StatusBadge({ status }: { status: SongStatus }) {
  const c = useColors();
  return (
    <View style={{ backgroundColor: c.fill, borderRadius: radius.pill, paddingHorizontal: space.sm + 1, paddingVertical: 3 }}>
      <Text style={{ color: c.inkSoft, fontSize: size.tiny + 1, fontWeight: weight.bold }}>{STATUS_LABEL[status]}</Text>
    </View>
  );
}
