import React, { useState } from 'react';
import { View } from 'react-native';
import { failureText } from '../../core/failure';
import { writeMidiFile } from '../../core/midiFile';
import type { Song, Track } from '../../core/types';
import { shareMidiFile } from '../../state/midiFiles';
import type { Change } from '../../state/useSong';
import { Body, Button } from '../kit';
import { size, space } from '../theme';
import { useBusy } from '../useBusy';
import { useMidiFile, type MidiTold } from './MidiFileSheet';

/**
 * A Keys track's notes brought in from a MIDI file (MidiFileSheet.tsx) and shared as one (src/core/midiFile.ts), in its
 * Notes card (NoteVoice.tsx). What was added, what was left out, and bars that don't line up with the song's are said
 * under the buttons.
 */
export function MidiFileButtons({ song, track, change, disabled }: { song: Song; track: Track; change: Change; disabled: boolean }) {
  const [told, setTold] = useState<MidiTold | null>(null);
  const midi = useMidiFile({ song, track, change, onTold: setTold });
  const { busy, run } = useBusy();
  const notes = track.notes?.notes ?? [];

  const share = async () => {
    setTold(null);
    try {
      await shareMidiFile(writeMidiFile(notes, song, track.name), `${song.title} ${track.name}`);
    } catch (e) {
      setTold({ lines: [failureText("Couldn't share the notes as a MIDI file.", e)], failed: true });
    }
  };

  return (
    <>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
        <Button title="Bring in a MIDI file" icon="square.and.arrow.down" busy={midi.busy} disabled={disabled} onPress={midi.pick} />
        <Button title="Share as a MIDI file" icon="square.and.arrow.up" busy={busy.has('share')} disabled={notes.length === 0} accessibilityLabel={notes.length === 0 ? 'Share as a MIDI file. There are no notes to share yet.' : undefined} onPress={() => void run('share', share)} />
      </View>
      {told
        ? told.lines.map((line) => (
            <Body key={line} soft={!told.failed} style={{ fontSize: size.small }}>
              {line}
            </Body>
          ))
        : null}
      {midi.sheet}
    </>
  );
}
