import React from 'react';
import { Pressable, Text, TextInput, View } from 'react-native';
import { editMark, removeMark } from '../../core/marks';
import { formatTime } from '../../core/timeline';
import type { Song, Take } from '../../core/types';
import { IconButton } from '../kit';
import { dim, radius, size, space, tabular, useColors, weight } from '../theme';
import type { Change } from '../../state/useSong';

/**
 * A take's marks under its waveform, one a line: the time (tap to play from there) and what it's
 * about. While the take is open, what it's about can be typed and a mark deleted.
 */
export function TakeMarks({ take, editing, change, onPlayFrom, disabled }: { take: Take; editing: boolean; change: Change; onPlayFrom: (at: number) => void; disabled: boolean }) {
  const c = useColors();
  const marks = take.marks ?? [];
  if (marks.length === 0) return null;
  return (
    <View style={{ gap: space.xs }}>
      {marks.map((m) => (
        <View key={m.id} style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm }}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`Play ${take.name} from ${formatTime(m.at)}`}
            disabled={disabled}
            onPress={() => onPlayFrom(m.at)}
            style={({ pressed }) => ({ paddingHorizontal: space.sm, paddingVertical: space.xs, borderRadius: radius.pill, backgroundColor: c.accentSoft, opacity: disabled ? dim.disabled : pressed ? dim.pressed : 1 })}
          >
            <Text style={{ color: c.accent, fontSize: size.small, fontWeight: weight.semibold, ...tabular }}>{formatTime(m.at)}</Text>
          </Pressable>
          {editing ? (
            <>
              <TextInput
                value={m.text}
                onChangeText={(text) => change((s) => editMark(s, take.id, m.id, text, new Date()))}
                accessibilityLabel={`What happens at ${formatTime(m.at)}`}
                placeholder="e.g. Great line"
                placeholderTextColor={c.inkFaint}
                style={{ flex: 1, color: c.ink, fontSize: size.body, backgroundColor: c.bg, borderRadius: radius.sm, paddingHorizontal: space.md, minHeight: 36 }}
              />
              <IconButton
                icon="xmark"
                label={`Delete the mark at ${formatTime(m.at)}`}
                color={c.inkFaint}
                diameter={32}
                onPress={() => change((s) => removeMark(s, take.id, m.id, new Date()), { now: true })}
                fallback="×"
              />
            </>
          ) : m.text ? (
            <Text style={{ flex: 1, color: c.ink, fontSize: size.small }}>{m.text}</Text>
          ) : null}
        </View>
      ))}
    </View>
  );
}
