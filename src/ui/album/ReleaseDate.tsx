import DateTimePicker from '@react-native-community/datetimepicker';
import React from 'react';
import { Text, View } from 'react-native';
import { dateOfDayKey, dayKeyOf } from '../../core/dates';
import { Button } from '../kit';
import { size, space, useColors, weight } from '../theme';

/** The album's release date, planned or past: a button to add one, then the system's date picker and a way to clear it. */
export function ReleaseDate({ value, onChange }: { value: string | null; onChange(value: string | null): void }) {
  const c = useColors();
  const date = value ? dateOfDayKey(value) : null;
  return (
    <View style={{ gap: space.xs }}>
      <Text style={{ color: c.inkSoft, fontSize: size.small, fontWeight: weight.medium }}>Release date (optional)</Text>
      {date ? (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm }}>
          <DateTimePicker value={date} mode="date" display="compact" accentColor={c.accent} onValueChange={(_, d) => onChange(dayKeyOf(d))} />
          <View style={{ flex: 1 }} />
          <Button title="Remove" kind="ghost" accessibilityLabel="Remove the release date" onPress={() => onChange(null)} />
        </View>
      ) : (
        <View style={{ flexDirection: 'row' }}>
          <Button title="Add release date" icon="calendar" onPress={() => onChange(dayKeyOf(new Date()))} />
        </View>
      )}
    </View>
  );
}
