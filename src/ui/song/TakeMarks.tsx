import React from 'react';
import { Pressable, Text, TextInput, View } from 'react-native';
import { editMark, removeMark } from '../../core/marks';
import { formatTime } from '../../core/timeline';
import type { Take, TakeMark } from '../../core/types';
import { IconButton } from '../kit';
import { dim, radius, size, space, tabular, useColors, weight } from '../theme';
import type { Change } from '../../state/useSong';

type Pill = { /** The time's pill, and the text on it. */ back: string; ink: string };

/** A take's marks under its waveform while it's closed: each one's time (tap to play from there) and what it's about, in `text`. */
export function MarkPills({ take, pill, text, onPlayFrom, disabled }: { take: Take; pill: Pill; text: string; onPlayFrom: (at: number) => void; disabled: boolean }) {
  if (!take.marks?.length) return null;
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', columnGap: space.md, rowGap: space.xsm }}>
      {take.marks.map((m) => (
        <View key={m.id} style={{ flexShrink: 1, flexDirection: 'row', alignItems: 'center', gap: space.xsm }}>
          <MarkTime take={take} mark={m} pill={pill} onPlayFrom={onPlayFrom} disabled={disabled} />
          {m.text ? <Text style={{ flexShrink: 1, color: text, fontSize: size.small }}>{m.text}</Text> : null}
        </View>
      ))}
    </View>
  );
}

/** An open take's marks, one a line: the time, what it's about to type, and a button to delete it. */
export function TakeMarks({ take, pill, change, onPlayFrom, disabled }: { take: Take; pill: Pill; change: Change; onPlayFrom: (at: number) => void; disabled: boolean }) {
  const c = useColors();
  if (!take.marks?.length) return null;
  return (
    <View style={{ gap: space.xsm }}>
      {take.marks.map((m) => (
        <View key={m.id} style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm }}>
          <MarkTime take={take} mark={m} pill={pill} onPlayFrom={onPlayFrom} disabled={disabled} />
          <TextInput
            value={m.text}
            onChangeText={(text) => change((s) => editMark(s, take.id, m.id, text, new Date()))}
            accessibilityLabel={`What happens at ${formatTime(m.at)}`}
            placeholder="e.g. Great line"
            placeholderTextColor={c.inkFaint}
            style={{ flex: 1, minWidth: 0, color: c.ink, fontSize: size.body, backgroundColor: c.bg, borderRadius: radius.sm, borderWidth: 1, borderColor: c.border, paddingHorizontal: space.md, minHeight: 40 }}
          />
          <IconButton icon="xmark" label={`Delete the mark at ${formatTime(m.at)}`} color={c.inkSoft} diameter={36} onPress={() => change((s) => removeMark(s, take.id, m.id, new Date()), { now: true })} fallback="×" />
        </View>
      ))}
    </View>
  );
}

function MarkTime({ take, mark, pill, onPlayFrom, disabled }: { take: Take; mark: TakeMark; pill: Pill; onPlayFrom: (at: number) => void; disabled: boolean }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`Play ${take.name} from ${formatTime(mark.at)}`}
      disabled={disabled}
      hitSlop={space.xsm}
      onPress={() => onPlayFrom(mark.at)}
      style={({ pressed }) => ({ paddingHorizontal: space.smd, paddingVertical: space.xs, borderRadius: radius.pill, backgroundColor: pill.back, cursor: 'pointer', opacity: disabled ? dim.disabled : pressed ? dim.pressed : 1 })}
    >
      <Text style={{ color: pill.ink, fontSize: size.small, fontWeight: weight.semibold, ...tabular }}>{formatTime(mark.at)}</Text>
    </Pressable>
  );
}
