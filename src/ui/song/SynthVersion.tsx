import React, { useCallback, useEffect, useRef, useState } from 'react';
import { hasKeyChanges } from '../../core/keyChanges';
import { Text, View } from 'react-native';
import { SongAudio } from '../../../modules/song-audio';
import { cleanedVersionStart } from '../../core/clean';
import { addTake, clipsUsingTake, layerAlongside, layerInPlaceOf } from '../../core/song';
import { PAD_SOURCE_SECONDS, SYNTH_MODES, SYNTH_MODE_LABEL, loudestMoment, padLengths, type SynthMode, type SynthVoice } from '../../core/synth';
import { formatTime } from '../../core/timeline';
import type { CleanSettings, Song, Take, TuneSettings } from '../../core/types';
import { PEAK_BUCKET } from '../../state/peaks';
import type { Storage } from '../../state/storage';
import { makePad, makeSynthVersion, synthRefusal, type MakeResult } from '../../state/synth';
import { makeCleanedVersion } from '../../state/clean';
import { boostUnavailable, makeLouderVersion } from '../../state/boost';
import { boostRefusal } from '../../core/boost';
import { jobTitle, runningOnTake, type JobKind } from '../../core/jobs';
import { beginJob, stopJob, useJobs } from '../../state/jobs';
import { makeTunedVersion, tuneUnavailable } from '../../state/tune';
import { tuneRefusal, tunedVersionStart } from '../../core/tune';
import { harmonyStart, type HarmonySettings } from '../../core/harmony';
import { makeHarmony } from '../../state/harmony';
import { HarmonyForm } from './HarmonyForm';
import { CleanedVersionForm } from './CleanUp';
import { HelpLabel } from './EffectParts';
import { TuneControls } from './PitchCorrection';
import { VOICE_HINT, VoiceRow } from './VoicePicker';
import { Body, Button, Label, Notice, Segmented, Slider } from '../kit';
import { size, space, tabular, useColors, weight } from '../theme';

import type { Change } from '../../state/useSong';

type What = 'synth' | 'pad' | 'tune' | 'harmony' | 'clean' | 'louder';

type State =
  | { kind: 'idle' }
  | { kind: 'synth'; voice: SynthVoice; mode: SynthMode }
  | { kind: 'pad'; at: number; length: number }
  | { kind: 'tune'; settings: TuneSettings }
  | { kind: 'harmony'; settings: HarmonySettings }
  | { kind: 'clean'; settings: CleanSettings; humSet: boolean }
  | { kind: 'made'; take: Take; what: What; layered: boolean }
  | { kind: 'failed'; what: What; reason: string };

const MAKES: readonly JobKind[] = ['synth', 'pad', 'tune', 'harmony', 'clean', 'louder'];
const MODE_HINT: Record<SynthMode, string> = {
  melody: 'Plays one note at a time and holds a slide on a single note. Best for a voice, a whistle or a lead line.',
  chords: 'Plays every note it hears at once. Best for a guitar or a piano.',
};

const COULDNT: Record<What, string> = {
  synth: "Couldn't make the synth version.",
  pad: "Couldn't make the pad.",
  tune: "Couldn't make the tuned version.",
  harmony: "Couldn't make the harmony.",
  clean: "Couldn't make the cleaned version.",
  louder: "Couldn't make the louder version.",
};

/**
 * Synth, Pad, Tuned, Harmony, Cleaned and Louder under "Make a new version" on an open take (TakeVersions.tsx, which adds Notes; src/core/synth.ts, src/core/tune.ts, src/core/harmony.ts, src/core/clean.ts): each makes a new take, newest at the
 * top of the list. A synth or tuned version or a harmony lines up with the take, so when the take is in Layers it can
 * go on a track beside it in one tap; a cleaned or louder version can take its place there.
 */
export function SynthVersion({
  song,
  take,
  peaks,
  storage,
  change,
  disabled,
  tab,
  extra,
  quiet,
}: {
  song: Song;
  take: Take;
  peaks: number[] | null;
  storage: Storage | null;
  change: Change;
  disabled: boolean;
  /** The tab the take is open on, which the activity bar goes back to for this work. */
  tab: 'takes' | 'layers';
  /** One more button at the end of the row. */
  extra?: React.ReactNode;
  /** Leaves the row of buttons out, while another form is open in its place. */
  quiet?: boolean;
}) {
  const c = useColors();
  const [state, setState] = useState<State>({ kind: 'idle' });
  const live = useRef(true);
  useEffect(
    () => () => {
      // Closing the take (or the song) doesn't stop the work: the new take is still added when it's done,
      // through `change`, which saves the song as it is then. Only Stop cancels. What's running is on the
      // jobs list (src/state/jobs.ts), so the take shows it again when it's opened.
      live.current = false;
    },
    [],
  );
  const running = runningOnTake(useJobs(), song.id, take.id, MAKES);
  const setClean = useCallback((settings: CleanSettings, humSet: boolean) => setState({ kind: 'clean', settings, humSet }), []);
  const lengths = padLengths(song.bpm, song.beatsPerBar);
  const lastStart = Math.max(0, take.duration - PAD_SOURCE_SECONDS);

  async function run(what: What, work: (progress: { onProgress(d: number): void; cancelled(): boolean }) => Promise<MakeResult>) {
    if (!storage) return;
    const job = beginJob({ kind: what, songId: song.id, songTitle: song.title, takeId: take.id, target: take.name, tab, stoppable: true });
    setState({ kind: 'idle' });
    const result = await work({ onProgress: job.progress, cancelled: job.stopped });
    if (result.ok) {
      // Added to the song as it is now, whatever changed while this was being made.
      change((s) => addTake(s, result.take, new Date()), { now: true, history: false });
      job.finish();
    } else if ('cancelled' in result) job.cancel();
    else job.fail(result.reason);
    if (!live.current) return;
    if (result.ok) setState({ kind: 'made', take: result.take, what, layered: false });
    else if ('cancelled' in result) setState({ kind: 'idle' });
    else setState({ kind: 'failed', what, reason: result.reason });
  }

  if (state.kind === 'synth') {
    const refusal = synthRefusal(take);
    return (
      <View style={{ gap: space.sm }}>
        <Body soft>Listens for the notes in {take.name} and plays them on a synth, as a new take. Works best on one instrument played cleanly.</Body>
        <HelpLabel name="Notes" text={MODE_HINT[state.mode]}>
          <SubLabel>Notes</SubLabel>
        </HelpLabel>
        <Segmented options={SYNTH_MODES.map((m) => ({ value: m, label: SYNTH_MODE_LABEL[m] }))} value={state.mode} onChange={(mode) => setState({ ...state, mode })} />
        <HelpLabel name="Sound" text={VOICE_HINT[state.voice]}>
          <SubLabel>Sound</SubLabel>
        </HelpLabel>
        <VoiceRow song={song} storage={storage} trackId={null} voice={state.voice} onPick={(voice) => setState((s) => (s.kind === 'synth' ? { ...s, voice } : s))} quiet={disabled} />
        {refusal ? <Notice text={refusal} /> : null}
        <View style={{ flexDirection: 'row', gap: space.sm, flexWrap: 'wrap' }}>
          <Button
            title="Make the synth version"
            icon="pianokeys"
            kind="primary"
            disabled={!!refusal || !storage || disabled}
            onPress={() => storage && void run('synth', (p) => makeSynthVersion(song, take, state.voice, state.mode, storage, p))}
          />
          <Button title="Cancel" kind="ghost" onPress={() => setState({ kind: 'idle' })} />
        </View>
      </View>
    );
  }

  if (state.kind === 'pad') {
    const seconds = lengths[state.length]?.seconds ?? lengths[0].seconds;
    return (
      <View style={{ gap: space.sm }}>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
          <SubLabel>Moment to hold</SubLabel>
          <Text style={{ color: c.ink, fontSize: size.small, ...tabular }}>{formatTime(state.at)}</Text>
        </View>
        <Slider label="Moment to hold" value={state.at} min={0} max={Math.max(0.01, lastStart)} onChange={(at) => setState({ ...state, at })} onDone={(at) => setState({ ...state, at })} />
        <SubLabel>Length</SubLabel>
        <Segmented options={lengths.map((l, i) => ({ value: String(i), label: l.label }))} value={String(state.length)} onChange={(v) => setState({ ...state, length: Number(v) })} />
        <Body soft>Holds the sound at this moment of {take.name} for as long as you choose, as a new take. Pick a moment where a chord is ringing.</Body>
        {!SongAudio ? <Body soft>Pads work in the iPhone and Mac app.</Body> : null}
        <View style={{ flexDirection: 'row', gap: space.sm, flexWrap: 'wrap' }}>
          <Button
            title="Make the pad"
            icon="waveform"
            kind="primary"
            disabled={!SongAudio || !storage || disabled}
            onPress={() => storage && void run('pad', (p) => makePad(song, take, state.at, seconds, storage, p))}
          />
          <Button title="Cancel" kind="ghost" onPress={() => setState({ kind: 'idle' })} />
        </View>
      </View>
    );
  }

  if (state.kind === 'tune') {
    const refusal = tuneUnavailable() ?? tuneRefusal(take);
    return (
      <View style={{ gap: space.md }}>
        <Text style={{ color: c.ink, fontSize: size.body, fontWeight: weight.semibold }}>Tuned version</Text>
        <TuneControls settings={state.settings} songKey={song.key} changesKey={hasKeyChanges(song.lyrics)} onChange={(settings) => setState({ kind: 'tune', settings })} />
        {refusal ? <Notice text={refusal} /> : null}
        <View style={{ gap: space.xs }}>
          <View style={{ flexDirection: 'row', gap: space.sm, flexWrap: 'wrap' }}>
            <Button
              title="Make tuned version"
              icon="tuningfork"
              kind="primary"
              disabled={!!refusal || !storage || disabled}
              onPress={() => storage && void run('tune', (p) => makeTunedVersion(song, take, state.settings, storage, p))}
            />
            <Button title="Cancel" kind="ghost" onPress={() => setState({ kind: 'idle' })} />
          </View>
          <Body soft>The original take is kept.</Body>
        </View>
      </View>
    );
  }

  if (state.kind === 'harmony') {
    const settings = state.settings;
    return (
      <HarmonyForm
        song={song}
        take={take}
        storage={storage}
        disabled={disabled}
        settings={settings}
        onChange={(next) => setState({ kind: 'harmony', settings: next })}
        onMake={() => storage && void run('harmony', (p) => makeHarmony(song, take, settings, storage, p))}
        onCancel={() => setState({ kind: 'idle' })}
      />
    );
  }

  if (state.kind === 'clean') {
    const settings = state.settings;
    return (
      <CleanedVersionForm
        song={song}
        take={take}
        storage={storage}
        disabled={disabled}
        settings={settings}
        humSet={state.humSet}
        onChange={setClean}
        onMake={() => storage && void run('clean', (p) => makeCleanedVersion(song, take, settings, storage, p))}
        onCancel={() => setState({ kind: 'idle' })}
      />
    );
  }

  if (running) {
    return (
      <View style={{ gap: space.sm }}>
        <Button title={jobTitle(running)} icon="waveform" busy disabled onPress={() => undefined} />
        {running.done !== null ? <Body soft>{Math.round(running.done * 100)}% done</Body> : null}
        <Button title="Stop" kind="ghost" onPress={() => stopJob(running.id)} />
      </View>
    );
  }

  const inLayers = state.kind === 'made' && state.what !== 'pad' && clipsUsingTake(song, take.id) > 0;
  return (
    <View style={{ gap: space.xs }}>
      {quiet ? null : (
        <View style={{ flexDirection: 'row', gap: space.sm, flexWrap: 'wrap' }}>
          <MakeButton title="Synth" what="a synth version" disabled={!storage || disabled} onPress={() => setState({ kind: 'synth', voice: 'bright', mode: 'chords' })} />
          <MakeButton
            title="Pad"
            what="a pad"
            disabled={!storage || disabled}
            onPress={() => setState({ kind: 'pad', at: Math.min(lastStart, loudestMoment(peaks, PEAK_BUCKET)), length: Math.min(1, lengths.length - 1) })}
          />
          <MakeButton title="Tuned" what="a tuned version" disabled={!storage || disabled} onPress={() => setState({ kind: 'tune', settings: tunedVersionStart(song, take) })} />
          <MakeButton title="Harmony" what="a harmony" disabled={!storage || disabled} onPress={() => setState({ kind: 'harmony', settings: harmonyStart(song, take) })} />
          <MakeButton
            title="Louder"
            what="a louder version"
            disabled={!storage || disabled || !!boostUnavailable() || !!boostRefusal(take)}
            onPress={() => storage && void run('louder', (p) => makeLouderVersion(song, take, storage, p))}
          />
          <MakeButton
            title="Cleaned"
            what="a cleaned version"
            disabled={!storage || disabled}
            // A hum already set on a track that plays the take stands; otherwise the hum found is picked once it's heard.
            onPress={() => {
              const settings = cleanedVersionStart(song, take, null);
              setState({ kind: 'clean', settings, humSet: settings.hum !== null });
            }}
          />
          {extra}
        </View>
      )}
      {state.kind === 'failed' ? (
        <Body soft>
          {COULDNT[state.what]} {state.reason}
        </Body>
      ) : null}
      {state.kind === 'made' ? <Body soft>Added {state.take.name} to the takes.</Body> : null}
      {inLayers && state.kind === 'made' && !state.layered ? (
        state.what === 'clean' || state.what === 'louder' ? (
          <Button
            title={`Use in place of ${take.name} on its track`}
            icon="square.stack.3d.up"
            onPress={() => {
              change((s) => layerInPlaceOf(s, take.id, state.take.id, new Date()), { now: true });
              setState({ ...state, layered: true });
            }}
          />
        ) : (
          <Button
            title={`Add on a new track next to ${take.name}`}
            icon="square.stack.3d.up"
            onPress={() => {
              change((s) => layerAlongside(s, take.id, state.take.id, new Date()), { now: true });
              setState({ ...state, layered: true });
            }}
          />
        )
      ) : null}
      {state.kind === 'made' && state.layered ? (
        <Body soft>{state.what === 'clean' || state.what === 'louder' ? `${state.take.name} now plays on the track in place of ${take.name}.` : `Added on a new track, in time with ${take.name}.`}</Body>
      ) : null}
    </View>
  );
}

/** One thing to make from a take: its short name on the row, and the whole of it to VoiceOver ("Make a synth version"). */
export function MakeButton({ title, what, disabled, onPress }: { title: string; what: string; disabled: boolean; onPress: () => void }) {
  return <Button title={title} accessibilityLabel={`Make ${what}`} small disabled={disabled} onPress={onPress} style={{ minHeight: 40 }} />;
}

export function SubLabel({ children }: { children: string }) {
  return <Label>{children}</Label>;
}
