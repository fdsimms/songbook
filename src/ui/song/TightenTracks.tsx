import React from 'react';
import { Pressable, Text, View } from 'react-native';
import type { Song, Track } from '../../core/types';
import { Mark, tap } from '../kit';
import { dim, radius, size, space, useColors } from '../theme';
import { useTrackColor } from './trackColor';

/**
 * The tracks tightened together (src/core/tightenTogether.ts), under Several tracks: the clip's own, always
 * checked since its notes say where to cut, then the others with something under the clip.
 */
export function TightenTracks({ song, own, others, picked, onPick, disabled }: { song: Song; own: Track; others: readonly Track[]; picked: readonly string[]; onPick: (ids: string[]) => void; disabled: boolean }) {
  return (
    <View>
      <Row song={song} track={own} on note="Its notes say where to cut" />
      {others.map((t) => {
        const on = picked.includes(t.id);
        return <Row key={t.id} song={song} track={t} on={on} disabled={disabled} onPress={() => onPick(on ? picked.filter((id) => id !== t.id) : [...picked, t.id])} />;
      })}
    </View>
  );
}

function Row({ song, track, on, note, disabled, onPress }: { song: Song; track: Track; on: boolean; note?: string; disabled?: boolean; onPress?: () => void }) {
  const c = useColors();
  const trackColor = useTrackColor();
  return (
    <Pressable
      accessibilityRole="checkbox"
      accessibilityState={{ checked: on, disabled: !onPress || disabled }}
      accessibilityLabel={note ? `${track.name}. ${note}.` : track.name}
      disabled={!onPress || disabled}
      onPress={() => {
        tap();
        onPress?.();
      }}
      style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: space.md, minHeight: 44, opacity: pressed ? dim.pressed : 1 })}
    >
      <Mark kind="check" on={on} />
      <View style={{ width: 10, height: 10, borderRadius: radius.xxs, backgroundColor: trackColor(song, track).block }} />
      <View style={{ flex: 1 }}>
        <Text style={{ color: c.ink, fontSize: size.body }}>{track.name}</Text>
        {note ? <Text style={{ color: c.inkSoft, fontSize: size.tiny }}>{note}</Text> : null}
      </View>
    </Pressable>
  );
}
