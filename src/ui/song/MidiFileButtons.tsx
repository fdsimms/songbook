import React, { useState } from 'react';
import { View } from 'react-native';
import { failureText } from '../../core/failure';
import { broughtInLines, notesFromMidi, readMidiFile, writeMidiFile } from '../../core/midiFile';
import { editNotes, sortNotes } from '../../core/noteTrack';
import type { Song, Track } from '../../core/types';
import { pickMidiFile, shareMidiFile } from '../../state/midiFiles';
import type { Change } from '../../state/useSong';
import { Body, Button } from '../kit';
import { size, space } from '../theme';

/**
 * A Keys track's notes brought in from a MIDI file and shared as one (src/core/midiFile.ts), in its Notes card
 * (NoteVoice.tsx). A file's notes are added to the track's, on the song's beats when it has a tempo, in one
 * change so one Undo takes them back off; what was added, and any drum notes left out, is said under the buttons.
 */
export function MidiFileButtons({ song, track, change, disabled }: { song: Song; track: Track; change: Change; disabled: boolean }) {
  const [told, setTold] = useState<{ lines: string[]; failed: boolean } | null>(null);
  const notes = track.notes?.notes ?? [];

  const bringIn = async () => {
    setTold(null);
    let name = 'the MIDI file';
    try {
      const picked = await pickMidiFile();
      if (!picked) return;
      name = picked.name;
      const read = readMidiFile(picked.bytes);
      const now = new Date();
      // On the song's beats as it is now, in case its tempo changed while the picker was open. Every note
      // the file has becomes one (`notesFromMidi`), so the count is the file's.
      if (read.notes.length > 0) change((s) => editNotes(s, track.id, (ns) => sortNotes([...ns, ...notesFromMidi(read, s, now)]), now));
      setTold({ lines: broughtInLines(read.notes.length, read.drums, picked.name), failed: false });
    } catch (e) {
      setTold({ lines: [failureText(`Couldn't bring in ${name}.`, e)], failed: true });
    }
  };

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
        <Button title="Bring in a MIDI file" icon="square.and.arrow.down" disabled={disabled} onPress={() => void bringIn()} />
        <Button title="Share as a MIDI file" icon="square.and.arrow.up" disabled={notes.length === 0} accessibilityLabel={notes.length === 0 ? 'Share as a MIDI file. There are no notes to share yet.' : undefined} onPress={() => void share()} />
      </View>
      {told
        ? told.lines.map((line) => (
            <Body key={line} soft={!told.failed} style={{ fontSize: size.small }}>
              {line}
            </Body>
          ))
        : null}
    </>
  );
}
