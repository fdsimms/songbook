import React from 'react';
import { View } from 'react-native';
import { notesRefusal } from '../../core/noteSound';
import { setNoteVoice, voiceOf } from '../../core/noteTrack';
import type { Song, Track } from '../../core/types';
import type { Storage } from '../../state/storage';
import { notesUnavailable, useNotesStatus } from '../../state/useNoteSound';
import type { Change } from '../../state/useSong';
import { Body, Button, Card, Label } from '../kit';
import { HelpLabel } from './EffectParts';
import { MakingRow } from './MakingRow';
import { MidiFileButtons } from './MidiFileButtons';
import { VOICE_HINT, VoiceRow } from './VoicePicker';
import { size, space } from '../theme';

/**
 * A note track's sound (src/core/noteSound.ts): the synth voice its notes play on, and whether the sound is
 * up to date with them, and the button that opens where the notes are entered (NoteEntry.tsx). Shown above the
 * track's own panel, as a Drums track's beats are (DrumBeats.tsx), and the button that opens the keyboard to
 * play it on (PlayKeys.tsx), and its notes brought in from a MIDI file or shared as one (MidiFileButtons.tsx).
 * Nothing is recorded onto a note track.
 */
export function NoteVoice({
  song,
  storage,
  track,
  change,
  disabled,
  onEdit,
  onPlay,
}: {
  song: Song;
  storage: Storage | null;
  track: Track;
  change: Change;
  disabled: boolean;
  /** Opens the note entry screens (NoteEntry.tsx). */
  onEdit: () => void;
  /** Opens the keyboard in place of this panel (PlayKeys.tsx `KeysPanel`). */
  onPlay: () => void;
}) {
  const status = useNotesStatus(track.id);
  const voice = voiceOf(track);
  const refusal = notesRefusal(track) ?? notesUnavailable();
  return (
    <Card style={{ padding: space.lg, gap: space.md }}>
      <Label>Notes</Label>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
        <Button title="Edit notes" icon="pianokeys" onPress={onEdit} />
        <Button title="Play the keys" icon="pianokeys" onPress={onPlay} />
      </View>
      <MidiFileButtons song={song} track={track} change={change} disabled={disabled} />
      <HelpLabel name="Sound" text={VOICE_HINT[voice]}>
        <Label>Sound</Label>
      </HelpLabel>
      <VoiceRow song={song} storage={storage} trackId={track.id} voice={voice} onPick={(next) => change((s) => setNoteVoice(s, track.id, next, new Date()))} disabled={disabled} />
      {refusal ? (
        <Body soft style={{ fontSize: size.small }}>{refusal}</Body>
      ) : status?.making ? (
        <MakingRow label="Updating the sound" done={status.done} small />
      ) : status && !status.making ? (
        <Body soft style={{ fontSize: size.small }}>Couldn't make the sound of the notes. {status.failed}</Body>
      ) : (
        <Body soft style={{ fontSize: size.small }}>The sound updates by itself after each change.</Body>
      )}
    </Card>
  );
}
