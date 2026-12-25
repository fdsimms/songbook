import React from 'react';
import { asInstrument, instrumentOf, setNoteInstrument } from '../../core/instruments';
import { newId } from '../../core/id';
import { setNoteVoice, voiceOf } from '../../core/noteTrack';
import type { Song, Track } from '../../core/types';
import type { Storage } from '../../state/storage';
import type { Change } from '../../state/useSong';
import { InstrumentControls } from './InstrumentControls';
import { VoiceButton, VoiceRow, type PickerProps } from './VoicePicker';

/**
 * A Keys track's sound, picked from the one list that has Tinpan's own sounds and the instruments from other
 * apps (VoicePicker.tsx): as the row in its Notes card, and as the button on the live keyboard and in the note
 * editor. The change is the same from all three.
 */
interface Props {
  song: Song;
  storage: Storage | null;
  track: Track;
  change: Change;
  /** While recording: a tap picks the sound without playing it. */
  quiet?: boolean;
  disabled?: boolean;
}

function pickerProps({ song, storage, track, change, quiet, disabled }: Props): PickerProps {
  return {
    song,
    storage,
    trackId: track.id,
    voice: voiceOf(track),
    onPick: (voice) => change((s) => setNoteVoice(s, track.id, voice, new Date())),
    instruments: {
      picked: instrumentOf(track),
      make: (info) => asInstrument(info, track.notes?.instrument, newId()),
      onPick: (instrument) => change((s) => setNoteInstrument(s, track.id, instrument, new Date())),
      controls: (instrument) => <InstrumentControls key={instrument.id} song={song} storage={storage} track={track} instrument={instrument} change={change} disabled={!!(quiet || disabled)} />,
    },
    quiet,
    disabled,
  };
}

export function TrackSoundRow(props: Props) {
  return <VoiceRow {...pickerProps(props)} />;
}

export function TrackSoundButton(props: Props) {
  return <VoiceButton {...pickerProps(props)} />;
}
