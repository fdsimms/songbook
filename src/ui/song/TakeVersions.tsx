import React from 'react';
import { View } from 'react-native';
import type { Song, Take } from '../../core/types';
import type { Storage } from '../../state/storage';
import type { Change } from '../../state/useSong';
import { space } from '../theme';
import { useNotesFromTake } from './NotesFromTake';
import { SynthVersion } from './SynthVersion';

/**
 * What can be made from a take, as one row of short buttons (Synth, Pad, Tuned, Harmony, Louder, Cleaned, Notes):
 * under its waveform on Takes and in an open clip on Tracks. A form one opens takes the row's place.
 */
export function TakeVersions(props: { song: Song; take: Take; peaks: number[] | null; storage: Storage | null; change: Change; disabled: boolean; tab: 'takes' | 'layers' }) {
  const notes = useNotesFromTake(props);
  return (
    <View style={{ gap: space.sm }}>
      {notes.form}
      <SynthVersion {...props} extra={notes.button} quiet={!!notes.form} />
      {notes.status}
    </View>
  );
}
