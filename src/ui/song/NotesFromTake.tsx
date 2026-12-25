import React, { useEffect, useRef, useState } from 'react';
import { View } from 'react-native';
import { addNotesFromTake, KEYS_TRACK_NAME } from '../../core/noteSound';
import { DEFAULT_NOTE_VOICE } from '../../core/noteTrack';
import { SYNTH_MODES, SYNTH_MODE_LABEL, type SynthMode, type SynthVoice } from '../../core/synth';
import { runningOnTake } from '../../core/jobs';
import type { Song, Take } from '../../core/types';
import type { Storage } from '../../state/storage';
import { beginJob, stopJob, useJobs } from '../../state/jobs';
import { findNotes, synthRefusal } from '../../state/synth';
import type { Change } from '../../state/useSong';
import { Body, Button, Notice, Segmented } from '../kit';
import { HelpLabel } from './EffectParts';
import { MakeButton, SubLabel } from './SynthVersion';
import { VoiceRow } from './VoicePicker';
import { jobTitle } from '../../core/jobs';
import { space } from '../theme';

const MODE_HINT: Record<SynthMode, string> = {
  melody: 'Finds one note at a time and holds a slide on a single note. Best for a voice, a whistle or a lead line.',
  chords: 'Finds every note it hears at once. Best for a guitar or a piano.',
};

type State = { kind: 'idle' } | { kind: 'form'; voice: SynthVoice; mode: SynthMode } | { kind: 'made' } | { kind: 'failed'; reason: string };

/**
 * Notes, beside the versions made from a take (TakeVersions.tsx): listens for the notes
 * in the take, the same way a synth version does (`hearNotesIn`, src/state/synth.ts), and keeps them as
 * notes on a new Keys track that can be edited and played on any voice (src/core/noteSound.ts), instead of
 * as one fixed recording. Notes are only made from a recording the person made: nothing writes them for them.
 * Returns its button, the form it opens (in place of the buttons) and what to say under them.
 */
export function useNotesFromTake({ song, take, storage, change, disabled, tab }: { song: Song; take: Take; storage: Storage | null; change: Change; disabled: boolean; tab: 'takes' | 'layers' }): { button: React.ReactNode; form: React.ReactNode; status: React.ReactNode } {
  const [state, setState] = useState<State>({ kind: 'idle' });
  const live = useRef(true);
  useEffect(
    () => () => {
      // As a synth version: closing the take doesn't stop the work, and the track is still added when it's done.
      live.current = false;
    },
    [],
  );
  const running = runningOnTake(useJobs(), song.id, take.id, ['findNotes']);

  async function run(voice: SynthVoice, mode: SynthMode) {
    if (!storage) return;
    const job = beginJob({ kind: 'findNotes', songId: song.id, songTitle: song.title, takeId: take.id, target: take.name, tab, stoppable: true });
    setState({ kind: 'idle' });
    const result = await findNotes(song, take, mode, storage, { onProgress: job.progress, cancelled: job.stopped });
    if (result.ok) {
      // Added to the song as it is now, whatever changed while the notes were found.
      change((s) => addNotesFromTake(s, take, result.notes, voice, new Date()), { now: true });
      job.finish();
    } else if ('cancelled' in result) job.cancel();
    else job.fail(result.reason);
    if (!live.current) return;
    if (result.ok) setState({ kind: 'made' });
    else if ('cancelled' in result) setState({ kind: 'idle' });
    else setState({ kind: 'failed', reason: result.reason });
  }

  if (state.kind === 'form') {
    const refusal = synthRefusal(take);
    const form = (
      <View style={{ gap: space.sm }}>
        <Body soft>Listens for the notes in {take.name} and keeps them as notes on a new {KEYS_TRACK_NAME} track. Works best on one instrument played cleanly.</Body>
        <HelpLabel name="Notes" text={MODE_HINT[state.mode]}>
          <SubLabel>Notes</SubLabel>
        </HelpLabel>
        <Segmented options={SYNTH_MODES.map((m) => ({ value: m, label: SYNTH_MODE_LABEL[m] }))} value={state.mode} onChange={(mode) => setState({ ...state, mode })} />
        <SubLabel>Sound</SubLabel>
        <VoiceRow song={song} storage={storage} trackId={null} voice={state.voice} onPick={(voice) => setState((s) => (s.kind === 'form' ? { ...s, voice } : s))} quiet={disabled} />
        {refusal ? <Notice text={refusal} /> : null}
        <View style={{ flexDirection: 'row', gap: space.sm, flexWrap: 'wrap' }}>
          <Button title={`Make the ${KEYS_TRACK_NAME} track`} icon="pianokeys" kind="primary" disabled={!!refusal || !storage || disabled} onPress={() => void run(state.voice, state.mode)} />
          <Button title="Cancel" kind="ghost" onPress={() => setState({ kind: 'idle' })} />
        </View>
      </View>
    );
    return { button: null, form, status: null };
  }

  if (running) {
    const status = (
      <View style={{ gap: space.sm }}>
        <Button title={jobTitle(running)} icon="pianokeys" busy disabled onPress={() => undefined} />
        {running.done !== null ? <Body soft>{Math.round(running.done * 100)}% done</Body> : null}
        <Button title="Stop" kind="ghost" onPress={() => stopJob(running.id)} />
      </View>
    );
    return { button: null, form: null, status };
  }

  return {
    button: <MakeButton title="Notes" what="notes from this take" disabled={!storage || disabled} onPress={() => setState({ kind: 'form', voice: DEFAULT_NOTE_VOICE, mode: 'chords' })} />,
    form: null,
    status:
      state.kind === 'failed' ? <Body soft>Couldn't find the notes. {state.reason}</Body> : state.kind === 'made' ? <Body soft>Added a {KEYS_TRACK_NAME} track to the Tracks tab.</Body> : null,
  };
}
