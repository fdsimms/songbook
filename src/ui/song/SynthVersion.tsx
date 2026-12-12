import React, { useEffect, useRef, useState } from 'react';
import { Text, View } from 'react-native';
import { SongAudio } from '../../../modules/song-audio';
import { addTake, clipsUsingTake, layerAlongside } from '../../core/song';
import { PAD_SOURCE_SECONDS, SYNTH_VOICES, SYNTH_VOICE_LABEL, loudestMoment, padLengths, type SynthVoice } from '../../core/synth';
import { formatTime } from '../../core/timeline';
import type { Song, Take, TuneSettings } from '../../core/types';
import { PEAK_BUCKET } from '../../state/peaks';
import type { Storage } from '../../state/storage';
import { makePad, makeSynthVersion, synthRefusal, type MakeResult } from '../../state/synth';
import { makeTunedVersion, tuneUnavailable } from '../../state/tune';
import { tuneRefusal, tunedTakeName, tunedVersionStart } from '../../core/tune';
import { TuneControls } from './PitchCorrection';
import { Body, Button, Segmented, Slider } from '../kit';
import { size, space, tabular, useColors, weight } from '../theme';

import type { Change } from '../../state/useSong';

const VOICE_HINT: Record<SynthVoice, string> = {
  bright: 'A buzzy sawtooth, like a classic analog synth.',
  hollow: 'A square wave, hollow like a clarinet or an old video game.',
  soft: 'Rounded and gentle, like an organ or a flute.',
  warm: 'Three slightly detuned sawtooths that swell in and fade out slowly, like strings.',
};

type What = 'synth' | 'pad' | 'tune';

type State =
  | { kind: 'idle' }
  | { kind: 'synth'; voice: SynthVoice }
  | { kind: 'pad'; at: number; length: number }
  | { kind: 'tune'; settings: TuneSettings }
  | { kind: 'busy'; what: What; done: number }
  | { kind: 'made'; take: Take; what: What; layered: boolean }
  | { kind: 'failed'; what: What; reason: string };

const MAKING: Record<What, string> = { synth: 'Making the synth version', pad: 'Making the pad', tune: 'Making the tuned version' };
const COULDNT: Record<What, string> = { synth: "Couldn't make the synth version.", pad: "Couldn't make the pad.", tune: "Couldn't make the tuned version." };

/**
 * "Make a synth version", "Make a pad" and "Make a tuned version" on an open take (src/core/synth.ts,
 * src/core/tune.ts): each makes a new take, newest at the top of the list. A synth or tuned version
 * lines up with the take, so when the take is in Layers it can go on a track beside it in one tap.
 */
export function SynthVersion({
  song,
  take,
  peaks,
  storage,
  change,
  disabled,
}: {
  song: Song;
  take: Take;
  peaks: number[] | null;
  storage: Storage | null;
  change: Change;
  disabled: boolean;
}) {
  const c = useColors();
  const [state, setState] = useState<State>({ kind: 'idle' });
  const stop = useRef(false);
  const live = useRef(true);
  useEffect(
    () => () => {
      // Closing the take (or the song) doesn't stop the work: the new take is still added when it's done,
      // through `change`, which saves the song as it is then. Only Stop cancels.
      live.current = false;
    },
    [],
  );
  const lengths = padLengths(song.bpm, song.beatsPerBar);
  const lastStart = Math.max(0, take.duration - PAD_SOURCE_SECONDS);

  async function run(what: What, work: (progress: { onProgress(d: number): void; cancelled(): boolean }) => Promise<MakeResult>) {
    if (!storage) return;
    stop.current = false;
    setState({ kind: 'busy', what, done: 0 });
    const result = await work({ onProgress: (done) => live.current && setState({ kind: 'busy', what, done }), cancelled: () => stop.current });
    if (result.ok) {
      // Added to the song as it is now, whatever changed while this was being made.
      change((s) => addTake(s, result.take, new Date()), { now: true, history: false });
    }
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
        <SubLabel>Sound</SubLabel>
        <Segmented options={SYNTH_VOICES.map((v) => ({ value: v, label: SYNTH_VOICE_LABEL[v] }))} value={state.voice} onChange={(voice) => setState({ kind: 'synth', voice })} />
        <Body soft>{VOICE_HINT[state.voice]}</Body>
        {refusal ? <Body soft>{refusal}</Body> : null}
        <View style={{ flexDirection: 'row', gap: space.sm, flexWrap: 'wrap' }}>
          <Button
            title="Make the synth version"
            icon="pianokeys"
            kind="primary"
            disabled={!!refusal || !storage || disabled}
            onPress={() => storage && void run('synth', (p) => makeSynthVersion(song, take, state.voice, storage, p))}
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
        <TuneControls settings={state.settings} songKey={song.key} onChange={(settings) => setState({ kind: 'tune', settings })} />
        {refusal ? <Body soft>{refusal}</Body> : null}
        <View style={{ gap: space.xs }}>
          <View style={{ flexDirection: 'row', gap: space.sm, flexWrap: 'wrap' }}>
            <Button
              title="Make the tuned version"
              icon="tuningfork"
              kind="primary"
              disabled={!!refusal || !storage || disabled}
              onPress={() => storage && void run('tune', (p) => makeTunedVersion(song, take, state.settings, storage, p))}
            />
            <Button title="Cancel" kind="ghost" onPress={() => setState({ kind: 'idle' })} />
          </View>
          <Body soft>
            Makes a new take, {tunedTakeName(take)}. {take.name} stays as it was. Tuned recordings are mono.
          </Body>
        </View>
      </View>
    );
  }

  if (state.kind === 'busy') {
    return (
      <View style={{ gap: space.sm }}>
        <Button title={MAKING[state.what]} busy disabled onPress={() => undefined} />
        <Body soft>{Math.round(state.done * 100)}% done</Body>
        <Button title="Stop" kind="ghost" onPress={() => (stop.current = true)} />
      </View>
    );
  }

  const inLayers = state.kind === 'made' && state.what !== 'pad' && clipsUsingTake(song, take.id) > 0;
  return (
    <View style={{ gap: space.xs }}>
      <View style={{ flexDirection: 'row', gap: space.sm, flexWrap: 'wrap' }}>
        <Button title="Make a synth version" icon="pianokeys" disabled={!storage || disabled} onPress={() => setState({ kind: 'synth', voice: 'bright' })} />
        <Button
          title="Make a pad"
          icon="waveform"
          disabled={!storage || disabled}
          onPress={() => setState({ kind: 'pad', at: Math.min(lastStart, loudestMoment(peaks, PEAK_BUCKET)), length: Math.min(1, lengths.length - 1) })}
        />
        <Button title="Make a tuned version" icon="tuningfork" disabled={!storage || disabled} onPress={() => setState({ kind: 'tune', settings: tunedVersionStart(song, take) })} />
      </View>
      {state.kind === 'failed' ? (
        <Body soft>
          {COULDNT[state.what]} {state.reason}
        </Body>
      ) : null}
      {state.kind === 'made' ? <Body soft>Added {state.take.name} to the takes.</Body> : null}
      {inLayers && state.kind === 'made' && !state.layered ? (
        <Button
          title={`Add to Layers alongside ${take.name}`}
          icon="square.stack.3d.up"
          onPress={() => {
            change((s) => layerAlongside(s, take.id, state.take.id, new Date()), { now: true });
            setState({ ...state, layered: true });
          }}
        />
      ) : null}
      {state.kind === 'made' && state.layered ? <Body soft>Added to Layers on a new track, in time with {take.name}.</Body> : null}
    </View>
  );
}

function SubLabel({ children }: { children: string }) {
  const c = useColors();
  return <Text style={{ color: c.inkSoft, fontSize: size.small, fontWeight: weight.medium }}>{children}</Text>;
}
