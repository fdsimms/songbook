import React, { useState } from 'react';
import { Alert, Platform, View } from 'react-native';
import { canClean } from '../../core/clean';
import { heardOrder } from '../../core/effectOrder';
import { effectsOf } from '../../core/effects';
import { beatUnitOf } from '../../core/timeSignature';
import type { LineKind } from '../../core/lines';
import { editTrack, removeTrack } from '../../core/song';
import { SOUND_NAME, STARTING_SOUNDS, soundHint, soundOf, withSound, type StartingSound } from '../../core/sounds';
import { TRACK_PANEL_VIEWS, TRACK_PANEL_VIEW_NAME, hasSoundRow, listed, moreEffectsSummary, onOutsideSimple, orderSummary, overTheSongSummary } from '../../core/trackPanel';
import { canTune } from '../../core/tune';
import type { Song, Take, Track, TrackPanelView } from '../../core/types';
import type { Storage } from '../../state/storage';
import type { Change } from '../../state/useSong';
import { Body, Button, Card, Chips, Field, Label, PanelHeader, Segmented } from '../kit';
import { space, useColors } from '../theme';
import { TrackCleanUp } from './CleanUp';
import { DuckControls } from './Duck';
import { EffectOrder } from './EffectOrder';
import { Fold, SubLabel } from './EffectParts';
import { TrackEffectsEditor } from './Effects';
import { GroupTracks, TrackGroupPicker } from './Groups';
import { OverTheSong, PanSlider, SendSlider, VolumeSlider } from './OverTheSong';
import { TrackPitchCorrection } from './PitchCorrection';
import { TrackPlugins, type PluginPlayback } from './Plugins';
import { TrackTakes } from './TrackTakes';

const AS_RECORDED = 'none';

/** Asks, then deletes the track or group: the panel's Delete button and Spotlight's Delete track. */
export function confirmDeleteTrack(track: Track, change: Change, onDone: () => void): void {
  const remove = () => {
    change((s) => removeTrack(s, track.id, new Date()), { now: true });
    onDone();
  };
  if (Platform.OS === 'web') return remove();
  Alert.alert(`Delete ${track.name}?`, track.isGroup ? 'Its tracks stay, and play straight into the mix.' : 'Its takes stay in the Takes tab.', [
    { text: 'Cancel', style: 'cancel' },
    { text: 'Delete', style: 'destructive', onPress: remove },
  ]);
}

/**
 * A track's (or a group's) panel on Layers, in two views the phone remembers (`Settings.trackPanel`).
 * Simple has what most tracks need: its name, volume, left and right, a starting sound, how much room
 * it has and Clean up, and it says what else is switched on. Everything has every control, grouped,
 * with the ones used less often folded under rows that say what's on inside them. Which rows there are
 * and what the folded ones say is src/core/trackPanel.ts.
 */
export function TrackPanel({
  song,
  storage,
  track,
  songKey,
  bpm,
  beatsPerBar,
  change,
  onDone,
  onMerge,
  disabled,
  playing,
  position,
  point,
  lineKind,
  onLineKind,
  onPoint,
  playback,
  onHear,
  view,
  onView,
}: {
  song: Song;
  storage: Storage | null;
  track: Track;
  songKey: string;
  bpm: number | null;
  beatsPerBar: number;
  change: Change;
  onDone: () => void;
  onMerge?: () => void;
  disabled: boolean;
  /** Whether the song is playing, for the EQ's spectrum. */
  playing: boolean;
  /** The playhead, where a new line's first point goes. */
  position: number;
  lineKind: LineKind;
  onLineKind: (kind: LineKind) => void;
  point: number | null;
  onPoint: (index: number | null) => void;
  /** Play and Stop for a plugin's controls sheet, the same as the Space key. */
  playback: PluginPlayback;
  /** Plays one of the track's takes alone, from its start (the picker's play buttons). */
  onHear?: (take: Take) => void;
  view: TrackPanelView;
  onView: (view: TrackPanelView) => void;
}) {
  const c = useColors();
  const edit = (changes: Parameters<typeof editTrack>[2]) => change((s) => editTrack(s, track.id, changes, new Date()));
  const [moreOpen, setMoreOpen] = useState(false);
  const [linesOpen, setLinesOpen] = useState(false);
  const [orderOpen, setOrderOpen] = useState(false);

  const confirmDelete = () => confirmDeleteTrack(track, change, onDone);

  const cleanUp = canClean(track) ? <TrackCleanUp song={song} track={track} storage={storage} disabled={disabled} onChange={(clean) => edit({ clean })} /> : null;
  const level = (
    <>
      <VolumeSlider track={track} edit={edit} />
      <PanSlider track={track} edit={edit} />
    </>
  );
  const effectsEditor = (part: 'main' | 'more') => (
    <TrackEffectsEditor track={track} part={part} bpm={bpm} beatsPerBar={beatsPerBar} beatUnit={beatUnitOf(song)} onChange={(effects) => edit({ effects })} spectrum={{ kind: 'track', song, track, storage, live: playing }} />
  );
  const sound = soundOf(effectsOf(track));
  const elsewhere = onOutsideSimple(track);

  return (
    <Card style={{ padding: space.lg, gap: space.lg }}>
      <PanelHeader kind={track.isGroup ? 'Group' : 'Track'} title={track.name} onClose={onDone} />
      <Segmented options={TRACK_PANEL_VIEWS.map((v) => ({ value: v, label: TRACK_PANEL_VIEW_NAME[v] }))} value={view} onChange={onView} />
      <Field label="Name" value={track.name} onChangeText={(name) => edit({ name })} />
      {track.isGroup ? <GroupTracks song={song} group={track} change={change} disabled={disabled} /> : null}
      {level}
      <TrackTakes song={song} track={track} change={change} disabled={disabled} onHear={onHear} />

      {view === 'simple' ? (
        <>
          {hasSoundRow(track) ? (
            <View style={{ gap: space.sm, borderTopWidth: 1, borderTopColor: c.border, paddingTop: space.md }}>
              <SubLabel>Sound</SubLabel>
              <Chips<StartingSound | typeof AS_RECORDED>
                options={[{ value: AS_RECORDED, title: 'As recorded' }, ...STARTING_SOUNDS.map((s) => ({ value: s, title: SOUND_NAME[s] }))]}
                value={sound === undefined ? null : sound ?? AS_RECORDED}
                onPick={(s) => edit({ effects: withSound(effectsOf(track), s === AS_RECORDED ? null : s) })}
                label={(title) => (title === 'As recorded' ? 'Sound as recorded: EQ and Compression off' : `Start from the ${title.toLowerCase()} sound`)}
              />
              <Body soft>{soundHint(sound)}</Body>
            </View>
          ) : null}
          {/* A reference never goes into a mix, so it sends nothing to the song reverb. */}
          {track.reference ? null : <SendSlider track={track} edit={edit} to="reverb" room />}
          {cleanUp}
          {elsewhere.length > 0 ? <Body soft>{`Also on: ${listed(elsewhere)}.`}</Body> : null}
          <Button title="Show all controls" small onPress={() => onView('everything')} />
        </>
      ) : (
        <>
          {track.reference ? null : <SendSlider track={track} edit={edit} to="reverb" />}
          {track.reference ? null : <SendSlider track={track} edit={edit} to="echo" />}

          {cleanUp || canTune(track) ? (
            <View style={{ gap: space.md }}>
              <Label>Fix the recording</Label>
              {cleanUp}
              {canTune(track) ? <TrackPitchCorrection song={song} track={track} storage={storage} change={change} playback={playback} playing={playing} onChange={(tune) => edit({ tune })} /> : null}
              <Body soft>To make a separate cleaned or tuned version of a recording, tap its clip.</Body>
            </View>
          ) : null}

          <View style={{ gap: space.md }}>
            <Label>Shape the sound</Label>
            {effectsEditor('main')}
            <Fold title="More effects" summary={moreEffectsSummary(track)} open={moreOpen} onOpen={setMoreOpen}>
              {effectsEditor('more')}
              <TrackPlugins song={song} track={track} storage={storage} change={change} playback={playback} />
            </Fold>
            <Body soft>Effects don't change the recordings. They're heard when the song plays, in Share mix, and in wired headphones while recording onto this track.</Body>
          </View>

          <View style={{ gap: space.md }}>
            <Label>Advanced</Label>
            {/* A point picked on the track's lane opens the row, since its controls are in there. */}
            <Fold title="Change over the song" summary={overTheSongSummary(track)} open={linesOpen || point !== null} onOpen={setLinesOpen}>
              <OverTheSong track={track} kind={lineKind} onKind={onLineKind} position={position} picked={point} onPick={onPoint} edit={edit} disabled={disabled} />
            </Fold>
            <DuckControls song={song} track={track} edit={edit} disabled={disabled} />
            <View style={{ borderTopWidth: 1, borderTopColor: c.border, paddingTop: space.md }}>
              <TrackGroupPicker song={song} track={track} change={change} disabled={disabled} />
            </View>
            {/* One effect alone has nothing to move past, so the row waits for a second. */}
            {heardOrder(track).length >= 2 ? (
              <Fold title="Order of effects" summary={orderSummary(track)} open={orderOpen} onOpen={setOrderOpen}>
                <EffectOrder track={track} onChange={(effectOrder) => edit({ effectOrder })} />
              </Fold>
            ) : null}
          </View>
        </>
      )}

      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
        {onMerge && !track.isGroup ? <Button title="Merge with other tracks" icon="arrow.triangle.merge" small disabled={disabled} onPress={onMerge} /> : null}
        <Button title={track.isGroup ? 'Delete group' : 'Delete track'} icon="trash" kind="danger" small disabled={disabled} onPress={confirmDelete} />
      </View>
    </Card>
  );
}
