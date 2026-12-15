import React from 'react';
import { Text, View } from 'react-native';
import { STATUSES, type Song } from '../../core/types';
import { editSong } from '../../core/song';
import { TEMPO_RANGE } from '../../core/timeline';
import type { Change } from '../../state/useSong';
import { Button, Field, Segmented } from '../kit';
import { STATUS_LABEL } from '../StatusBadge';
import { radius, size, space, useColors, weight } from '../theme';
import { TimeSignature } from './TimeSignature';

/** The badge on the folded Song details row that was tapped: it opens only its own fields, in a card under the row. */
export type PillFocus = 'status' | 'tempo' | 'signature';

/**
 * The fields behind one badge of the folded Song details row (status, tempo, time signature), so a
 * tap on a badge doesn't have to open the whole form. The tempo's typed text and Tap tempo live in
 * SongDetails, which the full form shares, so they come in as props rather than a second copy.
 */
export function PillEditor({
  focus,
  song,
  change,
  bpmText,
  onBpmText,
  bpmRefused,
  tapAlong,
  clickButton,
  onDone,
}: {
  focus: PillFocus;
  song: Song;
  change: Change;
  bpmText: string;
  onBpmText: (text: string) => void;
  bpmRefused: boolean;
  tapAlong: () => void;
  clickButton: React.ReactNode;
  onDone: () => void;
}) {
  const c = useColors();
  const edit = (changes: Parameters<typeof editSong>[1]) => change((s) => editSong(s, changes, new Date()));
  return (
    <View style={{ gap: space.md, backgroundColor: c.surface, borderRadius: radius.md, padding: space.md }}>
      {focus === 'status' ? (
        <View style={{ gap: space.xs }}>
          <Text style={{ color: c.inkSoft, fontSize: size.small, fontWeight: weight.medium }}>Status</Text>
          <Segmented options={STATUSES.map((v) => ({ value: v, label: STATUS_LABEL[v] }))} value={song.status} onChange={(status) => edit({ status })} />
        </View>
      ) : null}
      {focus === 'tempo' ? (
        <>
          <Field label="Tempo (BPM)" optional value={bpmText} onChangeText={onBpmText} placeholder="e.g. 92" keyboardType="number-pad" autoFocus />
          {bpmRefused ? <Text style={{ color: c.danger, fontSize: size.small }}>{TEMPO_RANGE}</Text> : null}
          <View style={{ flexDirection: 'row', gap: space.sm, flexWrap: 'wrap' }}>
            <Button title="Tap tempo" icon="hand.tap" accessibilityLabel="Tap tempo. Tap along with the song at least three times to set the tempo." onPress={tapAlong} />
            {clickButton}
          </View>
        </>
      ) : null}
      {focus === 'signature' ? <TimeSignature song={song} change={change} /> : null}
      <View style={{ flexDirection: 'row' }}>
        <View style={{ flex: 1 }} />
        <Button title="Done" kind="ghost" onPress={onDone} />
      </View>
    </View>
  );
}
