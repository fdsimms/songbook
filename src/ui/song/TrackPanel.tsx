import React, { useState } from 'react';
import { Alert, Platform, View } from 'react-native';
import { canClean, cleanOf } from '../../core/clean';
import type { LineKind } from '../../core/lines';
import { editTrack, removeTrack } from '../../core/song';
import { songReverbOf } from '../../core/songReverb';
import { songEchoOf } from '../../core/songEcho';
import { TRACK_PANEL_VIEWS, TRACK_PANEL_VIEW_NAME, cleanSummary, hasSoundRow, listed, onOutsideSimple, overTheSongSummary, tuneSummary } from '../../core/trackPanel';
import { canTune, tuneOf } from '../../core/tune';
import type { Song, Take, Track, TrackPanelView } from '../../core/types';
import type { Storage } from '../../state/storage';
import type { Change } from '../../state/useSong';
import { Body, Button, Card, Field, Label, PanelHeader, Segmented } from '../kit';
import { space, useColors } from '../theme';
import { TrackCleanUp } from './CleanUp';
import { DuckControls } from './Duck';
import { Fold, InEffectList } from './EffectParts';
import { EffectStrip } from './EffectStrip';
import { GroupTracks, TrackGroupPicker } from './Groups';
import { OverTheSong, PanSlider, SendSlider, VolumeSlider } from './OverTheSong';
import { TrackPitchCorrection } from './PitchCorrection';
import type { PluginPlayback } from './Plugins';
import { SoundRow } from './SoundRow';
import { TrackTakes } from './TrackTakes';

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
 * Simple has what most tracks need: its name, volume, left and right, a starting sound, its song reverb
 * send and Clean up, and it says what else is switched on. Everything reads like a channel strip, top
 * to bottom: volume and left and right, the sends and where the track plays through, what fixes the
 * recording before the effects, then the effects in the order they play (EffectStrip.tsx), each one
 * line until it's opened. Which rows there are and what they say is src/core/trackPanel.ts.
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
  scopeSwitch,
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
  /** Set when a clip on this track is selected: the "This clip" / "Whole track" switch (ClipTrackScope.tsx), shown under the header. */
  scopeSwitch?: React.ReactNode;
}) {
  const c = useColors();
  const edit = (changes: Parameters<typeof editTrack>[2]) => change((s) => editTrack(s, track.id, changes, new Date()));
  const [linesOpen, setLinesOpen] = useState(false);
  // The row of Clean up, Pitch correction or an effect that's open: one at a time.
  const [openRow, setOpenRow] = useState<string | null>(null);
  const rowOf = (key: string, summary: string) => ({ summary, open: openRow === key, onOpen: (o: boolean) => setOpenRow(o ? key : null) });

  const confirmDelete = () => confirmDeleteTrack(track, change, onDone);

  const cleanUp = canClean(track) ? <TrackCleanUp song={song} track={track} storage={storage} disabled={disabled} onChange={(clean) => edit({ clean })} /> : null;
  const elsewhere = onOutsideSimple(track);

  return (
    <Card style={{ padding: space.lg, gap: space.lg }}>
      <PanelHeader kind={track.isGroup ? 'Group' : 'Track'} title={track.name} onClose={onDone} />
      {scopeSwitch}
      {scopeSwitch ? <Body soft>Changes here affect every clip on this track.</Body> : null}
      <Segmented options={TRACK_PANEL_VIEWS.map((v) => ({ value: v, label: TRACK_PANEL_VIEW_NAME[v] }))} value={view} onChange={onView} />
      <Field label="Name" value={track.name} onChangeText={(name) => edit({ name })} />
      {track.isGroup ? <GroupTracks song={song} group={track} change={change} /> : null}
      <VolumeSlider track={track} edit={edit} />
      <PanSlider track={track} edit={edit} />
      <TrackTakes song={song} track={track} change={change} disabled={disabled} onHear={onHear} storage={storage} />

      {view === 'simple' ? (
        <>
          {hasSoundRow(track) ? <SoundRow song={song} track={track} storage={storage} change={change} view="simple" /> : null}
          {/* A reference never goes into a mix, so it sends nothing to the song reverb. */}
          {track.reference ? null : <SendSlider track={track} edit={edit} to="reverb" room busOn={songReverbOf(song).on} />}
          {cleanUp}
          {elsewhere.length > 0 ? <Body soft>{`Also on: ${listed(elsewhere)}.`}</Body> : null}
          <Button title="Show all controls" small onPress={() => onView('everything')} />
        </>
      ) : (
        <>
          <View style={{ gap: space.md }}>
            <Label>Sends and routing</Label>
            {track.reference ? null : <SendSlider track={track} edit={edit} to="reverb" busOn={songReverbOf(song).on} />}
            {track.reference ? null : <SendSlider track={track} edit={edit} to="echo" busOn={songEchoOf(song).on} />}
            <View style={{ borderTopWidth: 1, borderTopColor: c.border, paddingTop: space.md }}>
              <TrackGroupPicker song={song} track={track} change={change} running={disabled} />
            </View>
            <DuckControls song={song} track={track} edit={edit} />
          </View>

          {cleanUp || canTune(track) ? (
            <View style={{ gap: space.md }}>
              <Label>Before the effects</Label>
              {cleanUp ? <InEffectList row={rowOf('clean', cleanSummary(cleanOf(track, null)))}>{cleanUp}</InEffectList> : null}
              {canTune(track) ? (
                <InEffectList row={rowOf('tune', tuneSummary(tuneOf(track, song.key)))}>
                  <TrackPitchCorrection song={song} track={track} storage={storage} change={change} playback={playback} playing={playing} onChange={(tune) => edit({ tune })} />
                </InEffectList>
              ) : null}
              <Body soft>To make a separate cleaned or tuned version of a recording, tap its clip.</Body>
            </View>
          ) : null}

          <EffectStrip song={song} track={track} storage={storage} change={change} edit={edit} playing={playing} playback={playback} bpm={bpm} beatsPerBar={beatsPerBar} open={openRow} onOpen={setOpenRow} />

          {/* A point picked on the track's lane opens the row, since its controls are in there. */}
          <Fold title="Change over the song" summary={overTheSongSummary(track)} open={linesOpen || point !== null} onOpen={setLinesOpen}>
            <OverTheSong track={track} kind={lineKind} onKind={onLineKind} position={position} picked={point} onPick={onPoint} edit={edit} disabled={disabled} />
          </Fold>
        </>
      )}

      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
        {onMerge && !track.isGroup ? <Button title="Merge with other tracks" icon="arrow.triangle.merge" small disabled={disabled} onPress={onMerge} /> : null}
        <Button title={track.isGroup ? 'Delete group' : 'Delete track'} icon="trash" kind="danger" small disabled={disabled} onPress={confirmDelete} />
      </View>
    </Card>
  );
}
