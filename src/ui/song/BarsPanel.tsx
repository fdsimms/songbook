import React, { useState } from 'react';
import { View } from 'react-native';
import { barNumberAt, barsHint, barStartAt, deleteBars, insertBars } from '../../core/arrange';
import { newId } from '../../core/id';
import type { Song } from '../../core/types';
import type { Change } from '../../state/useSong';
import { Body, Button, Card, NudgeRow, PanelHeader } from '../kit';
import { space } from '../theme';
import { SetTempo } from './SetTempo';

const MOST_BARS = 32;

/**
 * Bars, from the Tracks tab's toolbar: putting empty bars in at the playhead's bar, or taking bars out
 * there, with everything after moving to match (src/core/arrange.ts). Each is one edit, so Undo takes it back.
 */
export function BarsPanel({ song, position, change, disabled, onDone }: { song: Song; position: number; change: Change; disabled: boolean; onDone: () => void }) {
  const [bars, setBars] = useState(1);
  const at = barNumberAt(song, position);
  const hasReference = song.tracks.some((t) => t.reference);
  const count = bars === 1 ? '1 bar' : `${bars} bars`;
  const apply = (edit: typeof insertBars) => change((s) => edit(s, barStartAt(s, position), bars, newId, new Date()), { now: true });
  return (
    <Card style={{ padding: space.lg, gap: space.lg }}>
      <PanelHeader kind="Bars" title={at ? `Bars at bar ${at}` : undefined} onClose={onDone} />
      {at === null ? (
        <>
          <Body soft>Inserting and deleting bars needs the song's tempo.</Body>
          <SetTempo song={song} change={change} disabled={disabled} />
        </>
      ) : (
        <>
          <NudgeRow
            disabled={disabled}
            label="How many"
            value={count}
            buttons={[
              { title: '−', label: 'One bar fewer', onPress: () => setBars((n) => Math.max(1, n - 1)) },
              { title: '+', label: 'One bar more', onPress: () => setBars((n) => Math.min(MOST_BARS, n + 1)) },
            ]}
          />
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
            <Button title={`Insert ${count}`} icon="plus" kind="primary" disabled={disabled} onPress={() => apply(insertBars)} />
            <Button title={`Delete ${count}`} icon="minus" kind="danger" disabled={disabled} onPress={() => apply(deleteBars)} />
          </View>
          <Body soft>{barsHint(at, bars)}</Body>
          {hasReference ? <Body soft>The reference track stays where it is.</Body> : null}
        </>
      )}
    </Card>
  );
}
