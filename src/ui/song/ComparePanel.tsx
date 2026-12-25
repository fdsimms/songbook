import React, { useEffect, useState } from 'react';
import { Alert, Text, View } from 'react-native';
import { referenceTakes } from '../../core/cover';
import { errorDetail } from '../../core/failure';
import { compareTrack, compareTracks, differenceLabel, linedUp, matchLabel, spectrumDifferences, startComparing, type Comparing } from '../../core/reference';
import { addTake, takeToNewTrack } from '../../core/song';
import type { Song } from '../../core/types';
import { canPickFromMusicLibrary, pickReference } from '../../state/musicLibrary';
import { useMixAverage, useSpectrum } from '../../state/spectrum';
import type { Storage } from '../../state/storage';
import type { Transport } from '../../state/useTransport';
import type { Change } from '../../state/useSong';
import { Body, Button, Chips, IconButton, Label, PanelBody, PanelHeader, Segmented, Waiting } from '../kit';
import { radius, size, space, useColors, weight } from '../theme';
import { CompareGraph } from './CompareGraph';
import { CompareMatch, matchKey } from './CompareMatch';
import { StreamReferencePanel, useFindStreamReference } from './StreamReference';
import { useApp } from '../../state/AppState';
import { Toggle } from './EffectParts';

/**
 * Comparing the mix with a reference on Layers (src/core/reference.ts): the panel the mixer's Compare
 * button opens (Mixer.tsx), with the switch between the two,
 * Same loudness, and the two spectra with where they differ. The A/B button in the bar at the bottom
 * switches too, from anywhere on Layers, and `HearingReference` says in the bar when the reference is
 * what's playing. Comparing is the transport's, not the song's: nothing of it is saved.
 */

export function ComparePanel({
  song,
  storage,
  change,
  transport,
  playing,
  disabled,
  onDone,
}: {
  song: Song;
  storage: Storage | null;
  change: Change;
  transport: Transport;
  /** Whether the song is playing, for the mix's spectrum. */
  playing: boolean;
  /** While recording: nothing is added to the song. */
  disabled: boolean;
  onDone: () => void;
}) {
  const c = useColors();
  const { comparing, setComparing, loudnessMatch } = transport;
  const refs = compareTracks(song);
  const ref = compareTrack(song, { trackId: comparing?.trackId ?? null });

  const stream = song.streamReference;
  const { find, sheet } = useFindStreamReference(change);
  // Opening the panel starts comparing, hearing the mix.
  useEffect(() => {
    if (ref && !stream) setComparing((now) => now ?? startComparing('mix'));
    // The reference on Apple Music is the one compared with, so a reference track isn't heard or muted under it.
    if (stream) setComparing(() => null);
  }, [!!ref, !!stream]);

  const hearing = comparing?.hearing ?? 'mix';
  const { spectrum: mix, seconds: mixSeconds } = useMixAverage(playing && hearing === 'mix' && !!ref, matchKey(song));
  const refView = useSpectrum(ref ? { kind: 'track', song, track: ref, storage, live: false } : { kind: 'mix', live: false });
  const refSpectrum = ref ? refView.spectrum : null;

  const [adding, setAdding] = useState(false);
  async function addFromLibrary() {
    if (!storage || adding) return;
    setAdding(true);
    try {
      const now = new Date();
      const take = await pickReference(storage, song.id, now);
      if (!take) return;
      let trackId: string | null = null;
      // After the picker closes the song may have changed, so it goes on the song as it is then.
      change(
        (s) => {
          const next = takeToNewTrack(addTake(s, take, now), take.id, now);
          trackId = next.tracks.find((t) => t.clips.some((cl) => cl.takeId === take.id))?.id ?? null;
          return next;
        },
        { now: true },
      );
      setComparing((cur) => ({ ...(cur ?? startComparing('mix')), trackId, matchDb: null }));
    } catch (e) {
      const detail = errorDetail(e);
      // A protected song can't be read, but it can be played.
      if (/Apple Music protects/.test(detail))
        Alert.alert('This song is protected', "Apple Music won't let Tinpan read it, but you can still compare with it by playing it from Apple Music.", [
          { text: 'Cancel', style: 'cancel' },
          { text: 'Find it on Apple Music', onPress: find },
        ]);
      else Alert.alert("Couldn't add the song", detail);
    } finally {
      setAdding(false);
    }
  }
  const addButton = canPickFromMusicLibrary ? (
    <Button title="Add a reference from your music library" icon="music.note" kind={ref ? 'ghost' : 'secondary'} busy={adding} disabled={!storage || disabled} onPress={() => void addFromLibrary()} />
  ) : null;

  const streamButton = (
    <>
      <Button title="Add a reference from Apple Music" icon="magnifyingglass" kind={ref ? 'ghost' : 'secondary'} disabled={disabled} onPress={find} />
      {sheet}
    </>
  );

  // References in Takes that aren't in Layers yet.
  const unplaced = referenceTakes(song).filter((t) => !song.tracks.some((tr) => tr.clips.some((cl) => cl.takeId === t.id)));
  const placeButtons = unplaced.map((t) => (
    <Button key={t.id} title={`Put ${t.name} on a track`} icon="square.stack.3d.up" kind="ghost" disabled={disabled} onPress={() => change((s) => takeToNewTrack(s, t.id, new Date()), { now: true })} />
  ));

  function stop() {
    setComparing(() => null);
    onDone();
  }

  if (stream) return <StreamReferencePanel reference={stream} change={change} transport={transport} disabled={disabled} onDone={onDone} />;

  if (!ref) {
    return (
      <PanelBody>
        <PanelHeader kind="Compare with a reference" onClose={onDone} />
        <Body soft>Add a finished song you'd like yours to sound like, then switch between it and your mix while the song plays.</Body>
        {streamButton}
        {addButton}
        {placeButtons}
        {!canPickFromMusicLibrary && unplaced.length === 0 ? <Body soft>Share a song to Tinpan from another app and choose As a reference.</Body> : null}
        <Body soft>A reference stays out of Share mix.</Body>
      </PanelBody>
    );
  }

  const differences = mix && refSpectrum ? spectrumDifferences(mix, refSpectrum) : null;

  return (
    <PanelBody>
      <PanelHeader kind="Compare with a reference" onClose={onDone} />
      {refs.length > 1 ? (
        <Chips
          options={refs.map((t) => ({ value: t.id, title: t.name }))}
          value={ref.id}
          onPick={(trackId) => setComparing((cur) => ({ ...(cur ?? startComparing('mix')), trackId, matchDb: null }))}
          label={(name) => `Compare with ${name}`}
        />
      ) : (
        <Body>{ref.name}</Body>
      )}
      <Segmented
        options={[
          { value: 'mix', label: 'Your mix' },
          { value: 'reference', label: 'Reference' },
        ]}
        value={hearing}
        onChange={(h) => setComparing((cur) => ({ ...(cur ?? startComparing(h)), hearing: h }))}
      />
      <View style={{ gap: space.sm }}>
        <Toggle title="Same loudness" on={comparing?.sameLoudness ?? true} onToggle={(on) => setComparing((cur) => ({ ...(cur ?? startComparing('mix')), sameLoudness: on }))} />
        {measuringLoudness(comparing, loudnessMatch, transport.available) ? <Waiting text="Measuring how loud your mix and the reference are…" /> : <Body soft>{loudnessNote(comparing, loudnessMatch, transport.available)}</Body>}
      </View>
      <View style={{ gap: space.sm }}>
        <Label>How loud each pitch is</Label>
        <CompareGraph mix={mix} reference={mix && refSpectrum ? linedUp(mix, refSpectrum) : refSpectrum} referenceName={ref.name} />
        <Differences
          name={ref.name}
          differences={differences}
          waiting={transport.available && !refSpectrum && !!refView.reading}
          note={
            !transport.available
              ? 'The spectrum shows in the iPhone and Mac app, not in this preview.'
              : !refSpectrum
                ? refView.note
                : !mix
                  ? hearing === 'reference' && playing
                    ? 'Switch to Your mix to compare it.'
                    : 'Play the song to compare your mix with it.'
                  : null
          }
        />
        {mix ? <Body soft>Your mix over the last few seconds it played. The reference over the whole song.</Body> : null}
      </View>
      {transport.available ? <CompareMatch song={song} change={change} mix={mix} mixSeconds={mixSeconds} reference={refSpectrum} referenceName={ref.name} disabled={disabled} /> : null}
      <Body soft>The reference plays as it is, without your effects or the whole mix's EQ. It stays out of Share mix.</Body>
      {streamButton}
      {addButton}
      {placeButtons}
      <Button title="Stop comparing" kind="ghost" onPress={stop} />
    </PanelBody>
  );
}

/** Whether Same loudness has nothing to say yet: it's on and hasn't measured the two, nor failed to. */
function measuringLoudness(comparing: Comparing | null, match: Transport['loudnessMatch'], available: boolean): boolean {
  if (!available || comparing?.sameLoudness === false || match.failure) return false;
  return (comparing?.matchDb ?? null) === null && (match.measuring || !match.silent);
}

/** What Same loudness says once it isn't measuring: what it did, or why it can't. */
function loudnessNote(comparing: Comparing | null, match: Transport['loudnessMatch'], available: boolean): string {
  if (comparing && !comparing.sameLoudness) return 'The reference plays as loud as it was recorded.';
  if (!available) return 'Same loudness works in the iPhone and Mac app.';
  if (match.failure) return match.failure;
  if (comparing?.matchDb !== null && comparing?.matchDb !== undefined) return matchLabel(comparing.matchDb);
  return 'Your mix or the reference is silent, so the reference plays as loud as it was recorded.';
}

function Differences({ name, differences, note, waiting }: { name: string; differences: ReturnType<typeof spectrumDifferences> | null; note: string | null; /** The note says what's still being read. */ waiting: boolean }) {
  const c = useColors();
  if (note && waiting) return <Waiting text={note} />;
  if (note) return <Body soft>{note}</Body>;
  if (!differences) return null;
  if (differences.length === 0) return <Body>Your mix and {name} have much the same balance at every pitch.</Body>;
  return (
    <View style={{ gap: space.xxs }}>
      <Body>Compared with {name}, your mix has:</Body>
      {differences.map((d) => (
        <Text key={`${d.more}${d.at}`} style={{ color: c.ink, fontSize: size.body, fontWeight: weight.semibold }}>
          {differenceLabel(d)}
        </Text>
      ))}
    </View>
  );
}

/** The A/B button in the bar at the bottom of Layers, once the song has a reference: switches between the mix and it. */
export function ABButton({ song, transport, diameter }: { song: Song; transport: Transport; diameter?: number }) {
  const c = useColors();
  const { settings } = useApp();
  const { comparing, setComparing, stream } = transport;
  const streamed = song.streamReference && stream.available && settings.appleMusic ? song.streamReference : null;
  const ref = streamed ? null : compareTrack(song, { trackId: comparing?.trackId ?? null });
  const name = streamed?.title ?? ref?.name;
  if (!name) return null;
  const onRef = streamed ? stream.playing : comparing?.hearing === 'reference';
  return (
    <IconButton
      label={onRef ? 'Hear your mix' : `Hear ${name}, the reference`}
      diameter={diameter}
      color={onRef ? c.onReference : c.ink}
      background={onRef ? c.reference : c.fill}
      busy={!!streamed && stream.switching !== null}
      onPress={() => (streamed ? void stream.flip() : setComparing((cur) => (cur ? { ...cur, hearing: cur.hearing === 'reference' ? 'mix' : 'reference' } : startComparing('reference'))))}
    >
      <Text style={{ color: onRef ? c.onReference : c.ink, fontSize: size.small, fontWeight: weight.bold }}>A/B</Text>
    </IconButton>
  );
}

/** The bar's line while the reference is what's playing, so the mix isn't worked on while hearing someone else's song. */
export function HearingReference({ song, transport }: { song: Song; transport: Transport }) {
  const c = useColors();
  const streamed = transport.stream.playing ? song.streamReference : undefined;
  const ref = compareTrack(song, { trackId: transport.comparing?.trackId ?? null });
  const name = streamed?.title ?? (transport.comparing?.hearing === 'reference' ? ref?.name : undefined);
  if (!name) return null;
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.xs }}>
      <View style={{ width: 7, height: 7, borderRadius: radius.xs, backgroundColor: c.reference }} />
      <Text numberOfLines={1} style={{ flex: 1, color: c.reference, fontSize: size.tiny, fontWeight: weight.semibold }}>
        Hearing {name}, not your mix
      </Text>
    </View>
  );
}
