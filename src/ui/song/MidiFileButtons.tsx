import React, { useState } from 'react';
import { Alert, View } from 'react-native';
import { failureText } from '../../core/failure';
import { bringInMidi, broughtInLines, meterLine, notesBeforeStart, readMidiFile, writeMidiFile, type BringInHow, type MidiRead } from '../../core/midiFile';
import type { Song, Track } from '../../core/types';
import { pickMidiFile, shareMidiFile } from '../../state/midiFiles';
import type { Change } from '../../state/useSong';
import { Body, Button } from '../kit';
import { size, space } from '../theme';
import { useBusy } from '../useBusy';

/**
 * A Keys track's notes brought in from a MIDI file and shared as one (src/core/midiFile.ts), in its Notes card
 * (NoteVoice.tsx). A file's notes go into the track on the song's beats when it has a tempo, in one change so
 * one Undo takes them back off; when the track already has notes, it asks whether they're replaced or added to
 * (bringing the same file in twice would otherwise play every note twice). What was added, any drum notes left
 * out, and bars that don't line up with the song's (`meterLine`) are said under the buttons.
 */
export function MidiFileButtons({ song, track, change, disabled }: { song: Song; track: Track; change: Change; disabled: boolean }) {
  const [told, setTold] = useState<{ lines: string[]; failed: boolean } | null>(null);
  const { busy, run } = useBusy();
  const notes = track.notes?.notes ?? [];

  const bringIn = async () => {
    setTold(null);
    let name = 'the MIDI file';
    try {
      const picked = await pickMidiFile();
      if (!picked) return;
      name = picked.name;
      const read = readMidiFile(picked.bytes);
      const fileName = picked.name;
      if (read.notes.length === 0 || notes.length === 0) put(read, fileName, 'add');
      else
        Alert.alert(`Replace the notes in ${track.name}?`, `${track.name} has ${notes.length === 1 ? '1 note' : `${notes.length} notes`}. ${fileName}'s notes can replace them or be added to them. Undo brings back what was there.`, [
          { text: 'Cancel', style: 'cancel' },
          { text: 'Add to them', onPress: () => put(read, fileName, 'add') },
          { text: 'Replace', style: 'destructive', onPress: () => put(read, fileName, 'replace') },
        ]);
    } catch (e) {
      setTold({ lines: [failureText(`Couldn't bring in ${name}.`, e)], failed: true });
    }
  };

  const put = (read: MidiRead, fileName: string, how: BringInHow) => {
    const now = new Date();
    // On the song's beats as it is now, in case its tempo changed while the picker or the question was open.
    // Every note the file has becomes one (`notesFromMidi`), except any that would start before the song does.
    change((s) => bringInMidi(s, track.id, read, how, now));
    const early = notesBeforeStart(read, song);
    const bars = read.notes.length > 0 ? meterLine(read, song, fileName) : null;
    setTold({ lines: [...broughtInLines(read.notes.length - early, read.drums, early, fileName, how), ...(bars ? [bars] : [])], failed: false });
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
        <Button title="Bring in a MIDI file" icon="square.and.arrow.down" busy={busy.has('bring in')} disabled={disabled} onPress={() => void run('bring in', bringIn)} />
        <Button title="Share as a MIDI file" icon="square.and.arrow.up" busy={busy.has('share')} disabled={notes.length === 0} accessibilityLabel={notes.length === 0 ? 'Share as a MIDI file. There are no notes to share yet.' : undefined} onPress={() => void run('share', share)} />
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
