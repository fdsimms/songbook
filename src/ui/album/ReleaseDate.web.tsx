import React, { useState } from 'react';
import { Text, View } from 'react-native';
import { dateOfDayKey } from '../../core/dates';
import { Field } from '../kit';
import { size, space, useColors } from '../theme';

/** The web preview has no date picker, so the release date is typed as year, month and day. */
export function ReleaseDate({ value, onChange }: { value: string | null; onChange(value: string | null): void }) {
  const c = useColors();
  const [text, setText] = useState(value ?? '');
  const refused = text.trim() !== '' && !dateOfDayKey(text.trim());
  return (
    <View style={{ gap: space.xs }}>
      <Field
        label="Release date"
        optional
        value={text}
        placeholder="e.g. 2027-05-01"
        onChangeText={(t) => {
          setText(t);
          if (!t.trim()) onChange(null);
          else if (dateOfDayKey(t.trim())) onChange(t.trim());
        }}
      />
      {refused ? <Text style={{ color: c.danger, fontSize: size.small }}>Write the date as year, month and day, e.g. 2027-05-01.</Text> : null}
    </View>
  );
}
