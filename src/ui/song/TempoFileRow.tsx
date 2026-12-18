import React from 'react';
import { Pressable, Text, View } from 'react-native';
import { tempoFile } from '../../core/roundTrip';
import type { Song } from '../../core/types';
import { Icon } from '../kit';
import { dim, size, space, useColors } from '../theme';

/**
 * Share's Each track: whether the MIDI file of the song's tempo, time signature and sections goes with the
 * stems (src/core/roundTrip.ts `tempoFile`), so another app's bars and markers match the song's. Nothing
 * when the song has neither a tempo nor a section.
 */
export function TempoFileRow({ song, on, onChange }: { song: Song; on: boolean; onChange: (on: boolean) => void }) {
  const c = useColors();
  const file = tempoFile(song);
  if (!file) return null;
  return (
    <Pressable
      accessibilityRole="checkbox"
      accessibilityState={{ checked: on }}
      accessibilityLabel={file.label}
      accessibilityHint={file.note}
      onPress={() => onChange(!on)}
      style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'flex-start', gap: space.md, minHeight: 44, paddingVertical: space.xs, opacity: pressed ? dim.pressed : 1 })}
    >
      <Icon name={on ? 'checkmark.circle.fill' : 'circle'} color={on ? c.accent : c.inkFaint} size={22} fallback={on ? '☑' : '☐'} />
      <View style={{ flex: 1, gap: space.xxs }}>
        <Text style={{ color: c.ink, fontSize: size.body }}>{file.label}</Text>
        <Text style={{ color: c.inkSoft, fontSize: size.tiny }}>{file.note}</Text>
      </View>
    </Pressable>
  );
}
