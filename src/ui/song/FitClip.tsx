import React, { useEffect, useRef, useState } from 'react';
import { Text, View } from 'react-native';
import { fitRefusal, fitSpeed, fitStart, fitSummary, heardKeyLine, heardTempoLine, nudgeFitShift, nudgeFromBpm, playFitted, type FitSettings } from '../../core/fit';
import { tempoLabel } from '../../core/timeline';
import { guessed } from '../../core/detect';
import { jobTitle, runningOnTake } from '../../core/jobs';
import { sameStretch } from '../../core/reverse';
import { addTake } from '../../core/song';
import { shiftLabel } from '../../core/speed';
import type { Clip, Song, Take } from '../../core/types';
import { listenToTake, type Heard } from '../../state/detect';
import { fitUnavailable, makeFittedVersion } from '../../state/fit';
import { beginJob, stopJob, useJobs } from '../../state/jobs';
import type { Storage } from '../../state/storage';
import type { Change } from '../../state/useSong';
import { Body, Button, Notice, NudgeRow, Waiting } from '../kit';
import { size, space, useColors, weight } from '../theme';

type State =
  | { kind: 'idle' }
  | { kind: 'form'; settings: FitSettings; heard: Heard | null; tempoTouched: boolean }
  | { kind: 'made'; take: Take; source: Clip; speed: number; replaced: boolean }
  | { kind: 'failed'; reason: string };

const TEMPO_STEPS = [-5, -1, 1, 5];

/**
 * "Make a fitted version" on the open clip in Layers (src/core/fit.ts): the clip's own stretch sped up or
 * slowed down from its tempo to the song's, and moved up or down in half steps, as a new take in Takes.
 * Opening the form listens to the clip for its tempo and key (src/core/detect.ts), which start From tempo
 * and suggest Shift by. "Use in place of this clip" then plays it from the same place on the track. Like
 * the other makes, closing the clip doesn't stop the work.
 */
export function FitClip({ song, clip, take, storage, change, disabled }: { song: Song; clip: Clip; take: Take; storage: Storage | null; change: Change; disabled: boolean }) {
  const c = useColors();
  const [state, setState] = useState<State>({ kind: 'idle' });
  const live = useRef(true);
  // A listen that comes back after Cancel, or after the form was opened again, must not land on it.
  const run = useRef(0);
  useEffect(
    () => () => {
      live.current = false;
    },
    [],
  );
  const running = runningOnTake(useJobs(), song.id, take.id, ['fit']);
  const unavailable = fitUnavailable();

  async function open() {
    const mine = ++run.current;
    setState({ kind: 'form', settings: fitStart(song, null), heard: null, tempoTouched: false });
    if (unavailable || !storage) return;
    const heard = await listenToTake(song, take, storage, clip.offset, clip.length);
    if (!live.current || run.current !== mine) return;
    setState((s) => {
      if (s.kind !== 'form') return s;
      const tempo = heard.ok && guessed(heard.tempo) ? heard.tempo : null;
      return { ...s, heard, settings: s.tempoTouched ? s.settings : { ...s.settings, fromBpm: fitStart(song, tempo).fromBpm } };
    });
  }

  function edit(settings: FitSettings, tempo = false) {
    setState((s) => (s.kind === 'form' ? { ...s, settings, tempoTouched: s.tempoTouched || tempo } : s));
  }

  async function make(settings: FitSettings) {
    if (!storage) return;
    run.current++;
    const speed = fitSpeed(settings, song.bpm);
    const job = beginJob({ kind: 'fit', songId: song.id, songTitle: song.title, takeId: take.id, target: take.name, tab: 'layers', stoppable: true });
    setState({ kind: 'idle' });
    const result = await makeFittedVersion(song, clip, take, settings, storage, { onProgress: job.progress, cancelled: job.stopped });
    if (result.ok) {
      change((s) => addTake(s, result.take, new Date()), { now: true, history: false });
      job.finish();
    } else if ('cancelled' in result) job.cancel();
    else job.fail(result.reason);
    if (!live.current) return;
    if (result.ok) setState({ kind: 'made', take: result.take, source: clip, speed, replaced: false });
    else if ('cancelled' in result) setState({ kind: 'idle' });
    else setState({ kind: 'failed', reason: result.reason });
  }

  if (running) {
    return (
      <View style={{ gap: space.sm }}>
        <Button title={jobTitle(running)} icon="metronome" busy disabled onPress={() => undefined} />
        <Button title="Stop" kind="ghost" onPress={() => stopJob(running.id)} />
      </View>
    );
  }

  if (state.kind === 'form') {
    const { settings, heard } = state;
    const bpm = song.bpm;
    const refusal = unavailable ?? fitRefusal(clip, take, settings, bpm);
    const summary = fitSummary(clip, settings, song);
    const listening = !unavailable && !!storage && heard === null;
    const keyLine = heard?.ok ? heardKeyLine(heard.key, song.key) : null;
    return (
      <View style={{ gap: space.md }}>
        <Text style={{ color: c.ink, fontSize: size.body, fontWeight: weight.semibold }}>Fitted version</Text>
        {bpm !== null ? (
          <NudgeRow
            disabled={disabled}
            label="From tempo"
            value={tempoLabel(song, settings.fromBpm ?? bpm)}
            buttons={TEMPO_STEPS.map((by) => ({
              title: `${by > 0 ? '+' : '−'}${Math.abs(by)}`,
              label: `${by > 0 ? 'Faster' : 'Slower'} by ${Math.abs(by)} BPM`,
              onPress: () => edit(nudgeFromBpm(settings, by, song), true),
            }))}
          />
        ) : (
          <Body soft>Set the song's tempo in Song details to fit this clip to it.</Body>
        )}
        {listening ? <Waiting small text="Listening to the clip for its tempo and key." /> : null}
        {bpm !== null && heard?.ok ? <Small>{heardTempoLine(heard.tempo, song)}</Small> : null}
        {heard && !heard.ok ? <Small>{heard.reason}</Small> : null}
        <NudgeRow
          disabled={disabled}
          label="Shift by"
          value={shiftLabel(settings.shift)}
          buttons={[
            { title: 'Down a half step', label: 'Down a half step', onPress: () => edit(nudgeFitShift(settings, -1)) },
            { title: 'Up a half step', label: 'Up a half step', onPress: () => edit(nudgeFitShift(settings, 1)) },
          ]}
        />
        {keyLine ? (
          <View style={{ gap: space.xs }}>
            <Small>{keyLine.text}</Small>
            {keyLine.shift !== null && keyLine.shift !== settings.shift ? (
              <Button title={`Use ${shiftLabel(keyLine.shift).toLowerCase()}`} small disabled={disabled} onPress={() => edit({ ...settings, shift: keyLine.shift! })} style={{ alignSelf: 'flex-start' }} />
            ) : null}
          </View>
        ) : null}
        {summary ? <Small>{summary}</Small> : null}
        {refusal ? <Notice text={refusal} /> : null}
        <View style={{ gap: space.xs }}>
          <View style={{ flexDirection: 'row', gap: space.sm, flexWrap: 'wrap' }}>
            <Button title="Make fitted version" icon="metronome" kind="primary" disabled={!!refusal || !storage || disabled} onPress={() => void make(settings)} />
            <Button
              title="Cancel"
              kind="ghost"
              onPress={() => {
                run.current++;
                setState({ kind: 'idle' });
              }}
            />
          </View>
          <Body soft>The original take is kept.</Body>
        </View>
      </View>
    );
  }

  return (
    <View style={{ gap: space.xs }}>
      <Button title="Make a fitted version" icon="metronome" disabled={!storage || disabled} onPress={() => void open()} />
      {state.kind === 'failed' ? <Body soft>Couldn't make the fitted version. {state.reason}</Body> : null}
      {state.kind === 'made' ? <Body soft>Added {state.take.name} to the takes.</Body> : null}
      {state.kind === 'made' && !state.replaced && sameStretch(clip, state.source) ? (
        <Button
          title="Use in place of this clip"
          icon="square.stack.3d.up"
          onPress={() => {
            const { take: made, source, speed } = state;
            change((s) => playFitted(s, source, made, speed, new Date()), { now: true });
            setState({ ...state, replaced: true });
          }}
        />
      ) : null}
      {state.kind === 'made' && state.replaced ? <Body soft>The clip now plays {state.take.name}.</Body> : null}
    </View>
  );
}

function Small({ children }: { children: React.ReactNode }) {
  return (
    <Body soft style={{ fontSize: size.small, lineHeight: size.small * 1.4 }}>
      {children}
    </Body>
  );
}
