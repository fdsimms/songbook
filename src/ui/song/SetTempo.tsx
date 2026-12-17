import React from 'react';
import { Text, View } from 'react-native';
import { tempoRangeText } from '../../core/timeline';
import { feltName } from '../../core/timeSignature';
import type { Song } from '../../core/types';
import type { Change } from '../../state/useSong';
import { Button, Field } from '../kit';
import { size, space, useColors } from '../theme';
import { useTempoEntry } from './useTempoEntry';

/**
 * The tempo field under a message that a part of the song needs its tempo (Bars, Tighten, Drums, Keys notes), so
 * the tempo is set where it's needed instead of in Song details. It is Song details' own field (`useTempoEntry`):
 * the same range, the same refusal for a tempo that would put a pickup note before the song starts, and one Undo
 * step that moves the notes with it.
 */
export function SetTempo({ song, change, disabled }: { song: Song; change: Change; disabled?: boolean }) {
  const c = useColors();
  const tempo = useTempoEntry(song, change);
  return (
    <View style={{ gap: space.sm }}>
      <Field
        label={feltName(song) ? `Tempo (${feltName(song)}s a minute)` : 'Tempo (BPM)'}
        value={tempo.text}
        onChangeText={tempo.type}
        onBlur={() => void tempo.save()}
        onSubmitEditing={() => void tempo.save()}
        placeholder="e.g. 92"
        keyboardType="number-pad"
      />
      {tempo.refused ? (
        <Text style={{ color: c.danger, fontSize: size.small }}>{tempoRangeText(song)}</Text>
      ) : tempo.blocked ? (
        <Text style={{ color: c.danger, fontSize: size.small }}>{tempo.blocked}</Text>
      ) : null}
      <View style={{ flexDirection: 'row', gap: space.sm, flexWrap: 'wrap' }}>
        <Button title="Set tempo" kind="primary" disabled={disabled || tempo.refused || tempo.text.trim() === ''} onPress={() => void tempo.save()} />
        <Button title="Tap tempo" icon="hand.tap" accessibilityLabel="Tap tempo. Tap along with the song at least three times to set the tempo." disabled={disabled} onPress={tempo.tap} />
      </View>
    </View>
  );
}
