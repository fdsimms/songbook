import React from 'react';
import { Pressable, Text, View } from 'react-native';
import { isAsRecorded, nudgeShift, nudgeSpeed, shiftLabel, shiftedKey, speedLabel, AS_RECORDED } from '../../core/speed';
import type { Transport } from '../../state/useTransport';
import { Body, Button, Card, Icon, NudgeRow } from '../kit';
import { radius, size, space, useColors, weight } from '../theme';

/**
 * Speed and key: the song and its takes played slower, or higher or lower, to learn a part or try a
 * key that suits the voice (src/core/speed.ts). Only while this song is open, and never for recording.
 */
export function PracticePanel({ transport, songKey, onDone }: { transport: Transport; songKey: string; onDone: () => void }) {
  const c = useColors();
  const p = transport.practice;
  const set = (changes: Partial<typeof p>) => transport.setPractice({ ...p, ...changes });
  const key = shiftedKey(songKey, p.shift);
  return (
    <Card style={{ padding: space.lg, gap: space.lg, marginHorizontal: space.lg, marginBottom: space.sm }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
        <Text style={{ color: c.ink, fontSize: size.body, fontWeight: weight.semibold }}>Speed and key</Text>
        <Button title="Done" kind="ghost" onPress={onDone} />
      </View>
      <NudgeRow
        label="Speed"
        value={speedLabel(p.speed)}
        buttons={[
          { title: 'Slower', label: 'Play 5% slower', onPress: () => set({ speed: nudgeSpeed(p.speed, -1) }) },
          { title: 'Faster', label: 'Play 5% faster', onPress: () => set({ speed: nudgeSpeed(p.speed, 1) }) },
        ]}
      />
      <View style={{ gap: space.xs }}>
        <NudgeRow
          label="Key"
          value={shiftLabel(p.shift)}
          buttons={[
            { title: 'Lower', label: 'Play a half step lower', onPress: () => set({ shift: nudgeShift(p.shift, -1) }) },
            { title: 'Higher', label: 'Play a half step higher', onPress: () => set({ shift: nudgeShift(p.shift, 1) }) },
          ]}
        />
        {key && p.shift !== 0 ? <Text style={{ color: c.inkSoft, fontSize: size.small }}>Sounds in {key}</Text> : null}
      </View>
      {!isAsRecorded(p) ? <Button title="Back to normal" icon="arrow.uturn.backward" onPress={() => transport.setPractice(AS_RECORDED)} /> : null}
      <Body soft>Changes how the song and its takes play while this song is open. Recording always goes at full speed in the original key.</Body>
    </Card>
  );
}

/** Shown under the tabs while the song plays slower or in another key, so it isn't forgotten. Opens the panel. */
export function PracticeBadge({ transport, onPress }: { transport: Transport; onPress: () => void }) {
  const c = useColors();
  const p = transport.practice;
  if (isAsRecorded(p)) return null;
  const parts = [p.speed !== 1 ? `${speedLabel(p.speed)} speed` : null, p.shift !== 0 ? shiftLabel(p.shift) : null].filter((x): x is string => !!x);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${parts.join(', ')}. Shows speed and key.`}
      onPress={onPress}
      style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.xs, marginHorizontal: space.lg, marginBottom: space.sm }}
    >
      {/* One badge per change, so each reads on its own. */}
      {parts.map((part, i) => (
        <View key={part} style={{ flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: space.sm, paddingVertical: 4, borderRadius: radius.pill, backgroundColor: c.fill }}>
          {i === 0 ? <Icon name="speedometer" color={c.accent} size={14} fallback="⏱" /> : null}
          <Text style={{ color: c.accent, fontSize: size.small, fontWeight: weight.medium }}>{part}</Text>
        </View>
      ))}
    </Pressable>
  );
}
