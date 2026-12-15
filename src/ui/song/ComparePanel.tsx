import React, { useEffect, useState } from 'react';
import { Alert, Pressable, Text, View } from 'react-native';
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
import { Body, Button, Card, Chips, Icon, Label, PanelHeader, Segmented } from '../kit';
import { radius, size, space, useColors, weight } from '../theme';
import { CompareGraph } from './CompareGraph';
import { CompareMatch, matchKey } from './CompareMatch';
import { Toggle } from './EffectParts';
import { SONG_REVERB_H } from './SongReverbPanel';
import { MixLaneCell } from './MixLaneCell';

/**
 * Comparing the mix with a reference on Layers (src/core/reference.ts): a row under the whole mix,
 * beside a lane naming the reference, and the panel the row opens, with the switch between the two,
 * Same loudness, and the two spectra with where they differ. The A/B button in the bar at the bottom
 * switches too, from anywhere on Layers, and `HearingReference` says in the bar when the reference is
 * what's playing. Comparing is the transport's, not the song's: nothing of it is saved.
 */

/** The row under the track names: tap it for the panel. As tall as the song reverb's. */
export function CompareHeader({ selected, onPress }: { selected: boolean; onPress: () => void }) {
  const c = useColors();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel="Compare with a reference"
      accessibilityState={{ selected }}
      onPress={onPress}
      style={{
        height: SONG_REVERB_H,
        borderBottomWidth: 1,
        borderBottomColor: c.border,
        flexDirection: 'row',
        alignItems: 'center',
        gap: space.xs,
        paddingHorizontal: space.sm,
        backgroundColor: selected ? c.fill : c.accentSoft,
      }}
    >
      <Icon name="arrow.left.arrow.right" size={14} color={c.accent} fallback="⇄" />
      <Text numberOfLines={2} style={{ flex: 1, color: c.ink, fontSize: size.small, fontWeight: weight.semibold }}>
        Compare
      </Text>
    </Pressable>
  );
}

/** Its lane on the timeline: which reference, or that there's none yet; a tap opens the panel too. */
export function CompareLane({ song, comparing, width, selected, onPress }: { song: Song; comparing: Comparing | null; width: number; selected: boolean; onPress: () => void }) {
  const c = useColors();
  const ref = compareTrack(song, { trackId: comparing?.trackId ?? null });
  return (
    <MixLaneCell label="Compare" width={width} selected={selected} onPress={onPress}>
      <Text numberOfLines={1} style={{ color: c.inkSoft, fontSize: size.small }}>
        {ref ? `With ${ref.name}` : 'No reference yet'}
      </Text>
    </MixLaneCell>
  );
}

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

  // Opening the panel starts comparing, hearing the mix.
  useEffect(() => {
    if (ref) setComparing((now) => now ?? startComparing('mix'));
  }, [!!ref]);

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
      Alert.alert("Couldn't add the song", errorDetail(e));
    } finally {
      setAdding(false);
    }
  }
  const addButton = canPickFromMusicLibrary ? (
    <Button title="Add a reference from your music library" icon="music.note" kind={ref ? 'ghost' : 'secondary'} busy={adding} disabled={!storage || disabled} onPress={() => void addFromLibrary()} />
  ) : null;

  // References in Takes that aren't in Layers yet.
  const unplaced = referenceTakes(song).filter((t) => !song.tracks.some((tr) => tr.clips.some((cl) => cl.takeId === t.id)));
  const placeButtons = unplaced.map((t) => (
    <Button key={t.id} title={`Put ${t.name} on a track`} icon="square.stack.3d.up" kind="ghost" disabled={disabled} onPress={() => change((s) => takeToNewTrack(s, t.id, new Date()), { now: true })} />
  ));

  function stop() {
    setComparing(() => null);
    onDone();
  }

  if (!ref) {
    return (
      <Card style={{ padding: space.lg, gap: space.lg }}>
        <PanelHeader kind="Compare with a reference" onClose={onDone} />
        <Body soft>Add a finished song you'd like yours to sound like, then switch between it and your mix while the song plays.</Body>
        {addButton}
        {placeButtons}
        {!canPickFromMusicLibrary && unplaced.length === 0 ? <Body soft>Share a song to Tinpan from another app and choose As a reference.</Body> : null}
        <Body soft>A reference stays out of Share mix.</Body>
      </Card>
    );
  }

  const differences = mix && refSpectrum ? spectrumDifferences(mix, refSpectrum) : null;

  return (
    <Card style={{ padding: space.lg, gap: space.lg }}>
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
        <Body soft>{loudnessNote(comparing, loudnessMatch, transport.available)}</Body>
      </View>
      <View style={{ gap: space.sm }}>
        <Label>How loud each pitch is</Label>
        <CompareGraph mix={mix} reference={mix && refSpectrum ? linedUp(mix, refSpectrum) : refSpectrum} referenceName={ref.name} />
        <Differences
          name={ref.name}
          differences={differences}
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
      {addButton}
      {placeButtons}
      <Button title="Stop comparing" kind="ghost" onPress={stop} />
    </Card>
  );
}

/** What Same loudness says: what it did, that it's measuring, or why it can't. */
function loudnessNote(comparing: Comparing | null, match: Transport['loudnessMatch'], available: boolean): string {
  if (comparing && !comparing.sameLoudness) return 'The reference plays as loud as it was recorded.';
  if (!available) return 'Same loudness works in the iPhone and Mac app.';
  if (match.failure) return match.failure;
  if (comparing?.matchDb !== null && comparing?.matchDb !== undefined) return matchLabel(comparing.matchDb);
  if (match.measuring) return 'Measuring how loud your mix and the reference are…';
  if (match.silent) return 'Your mix or the reference is silent, so the reference plays as loud as it was recorded.';
  return 'Measuring how loud your mix and the reference are…';
}

function Differences({ name, differences, note }: { name: string; differences: ReturnType<typeof spectrumDifferences> | null; note: string | null }) {
  const c = useColors();
  if (note) return <Body soft>{note}</Body>;
  if (!differences) return null;
  if (differences.length === 0) return <Body>Your mix and {name} have much the same balance at every pitch.</Body>;
  return (
    <View style={{ gap: 2 }}>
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
export function ABButton({ song, transport }: { song: Song; transport: Transport }) {
  const c = useColors();
  const { comparing, setComparing } = transport;
  const ref = compareTrack(song, { trackId: comparing?.trackId ?? null });
  if (!ref) return null;
  const onRef = comparing?.hearing === 'reference';
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={onRef ? 'Hear your mix' : `Hear ${ref.name}, the reference`}
      accessibilityState={{ selected: onRef }}
      onPress={() => setComparing((cur) => (cur ? { ...cur, hearing: cur.hearing === 'reference' ? 'mix' : 'reference' } : startComparing('reference')))}
      style={{ height: 44, paddingHorizontal: space.md, borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center', backgroundColor: onRef ? c.reference : c.fill }}
    >
      <Text style={{ color: onRef ? c.onReference : c.ink, fontSize: size.small, fontWeight: weight.bold }}>A/B</Text>
    </Pressable>
  );
}

/** The bar's line while the reference is what's playing, so the mix isn't worked on while hearing someone else's song. */
export function HearingReference({ song, transport }: { song: Song; transport: Transport }) {
  const c = useColors();
  const ref = compareTrack(song, { trackId: transport.comparing?.trackId ?? null });
  if (!ref || transport.comparing?.hearing !== 'reference') return null;
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.xs }}>
      <View style={{ width: 7, height: 7, borderRadius: 4, backgroundColor: c.reference }} />
      <Text numberOfLines={1} style={{ flex: 1, color: c.reference, fontSize: size.tiny, fontWeight: weight.semibold }}>
        Hearing {ref.name}, not your mix
      </Text>
    </View>
  );
}
