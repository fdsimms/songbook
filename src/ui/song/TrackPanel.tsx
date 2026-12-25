import React, { useState } from 'react';
import { Alert, Platform, View } from 'react-native';
import { canClean, cleanOf } from '../../core/clean';
import type { LineKind } from '../../core/lines';
import { newId } from '../../core/id';
import { editTrack, removeTrack } from '../../core/song';
import { songReverbOf } from '../../core/songReverb';
import { songEchoOf } from '../../core/songEcho';
import { soundNameOf } from '../../core/instruments';
import { cleanSummary, effectsSummary, fixSummary, overTheSongSummary, routingSummary, tuneSummary } from '../../core/trackPanel';
import { canMoveTrack, duplicateTrack, moveTrack } from '../../core/trackOrder';
import { canTune, tuneOf } from '../../core/tune';
import type { Song, Take, Track, TrackPanelSection } from '../../core/types';
import type { Storage } from '../../state/storage';
import type { Change } from '../../state/useSong';
import { Body, PanelBody, PanelHeader } from '../kit';
import { MoreMenu, type MenuItem } from '../MoreMenu';
import { space, useColors } from '../theme';
import { TrackCleanUp } from './CleanUp';
import { DuckControls } from './Duck';
import { Fold, GoRow, InEffectList } from './EffectParts';
import { GroupTracks, TrackGroupPicker } from './Groups';
import { PerformFold } from './PerformPad';
import { OverTheSong, PanSlider, SendSlider, VolumeSlider } from './OverTheSong';
import { TrackPitchCorrection } from './PitchCorrection';
import { TabSection } from './TabSection';
import { canTab, tabSummary } from '../../core/tab';
import type { PluginPlayback } from './Plugins';
import { TrackTakes } from './TrackTakes';
import { TrackTile } from './TrackTile';
import { useTrackColor } from './trackColor';

/** Asks, then deletes the track or group: the panel's Delete button and Spotlight's Delete track. */
export function confirmDeleteTrack(track: Track, change: Change, onDone: () => void): void {
  const remove = () => {
    change((s) => removeTrack(s, track.id, new Date()), { now: true });
    onDone();
  };
  if (Platform.OS === 'web') return remove();
  Alert.alert(`Delete "${track.name}"?`, track.isGroup ? 'Its tracks stay, and play straight into the mix.' : 'Its takes stay in the Takes tab.', [
    { text: 'Cancel', style: 'cancel' },
    { text: 'Delete', style: 'destructive', onPress: remove },
  ]);
}

/** Puts a copy of the track or group under it, and shows it: the panel's Duplicate button and Spotlight's. */
export function duplicateTrackNow(track: Track, change: Change, onDuplicated: (id: string) => void): void {
  let made: string | null = null;
  change(
    (s) => {
      const { song, id } = duplicateTrack(s, track.id, newId, new Date());
      made = id;
      return song;
    },
    { now: true },
  );
  if (made) onDuplicated(made);
}

/**
 * A track's (or a group's) panel on Layers, laid out like a channel strip. Volume, left and right and
 * the two sends are always shown, so they stay in reach while anything below is open. Under them,
 * Routing, Fix the recording and Change over the song fold shut, one open at a time (the phone remembers
 * which, `Settings.trackPanel`), and Effects goes to a place of its own; each says what's switched on in it.
 * Which sections there are and what they say is src/core/trackPanel.ts.
 */
export function TrackPanel({
  song,
  storage,
  track,
  songKey,
  change,
  onDone,
  onMerge,
  onDuplicated,
  disabled,
  playing,
  position,
  point,
  lineKind,
  onLineKind,
  onPoint,
  playback,
  onHear,
  startingTakeId,
  section,
  onSection,
  onEffects,
  onPart,
  scopeSwitch,
}: {
  song: Song;
  storage: Storage | null;
  track: Track;
  songKey: string;
  change: Change;
  onDone: () => void;
  onMerge?: () => void;
  /** Shows the copy Duplicate made, by its id. */
  onDuplicated: (id: string) => void;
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
  /** The take whose Play was tapped and isn't heard yet. */
  startingTakeId?: string | null;
  /** The section that's open, or null when all are shut. */
  section: TrackPanelSection | null;
  onSection: (section: TrackPanelSection | null) => void;
  /** Shows the track's effects: a panel of their own on a phone (EffectsPanel.tsx), the drawer in a wide window (EffectsTab.tsx). */
  onEffects: () => void;
  /** Shows a Drums track's beat in the drawer of a wide window. Left out on a phone, where it's over this panel. */
  onPart?: () => void;
  /** Set when a clip on this track is selected: the "This clip" / "Whole track" switch (ClipTrackScope.tsx), shown under the header. */
  scopeSwitch?: React.ReactNode;
}) {
  const c = useColors();
  const trackColor = useTrackColor();
  const edit = (changes: Parameters<typeof editTrack>[2]) => change((s) => editTrack(s, track.id, changes, new Date()));
  // The row of Clean up or Pitch correction that's open: one at a time.
  const [openRow, setOpenRow] = useState<string | null>(null);
  const rowOf = (key: string, summary: string) => ({ summary, open: openRow === key, onOpen: (o: boolean) => setOpenRow(o ? key : null) });
  const fold = (key: TrackPanelSection) => ({ open: section === key, onOpen: (o: boolean) => onSection(o ? key : null) });

  // Out of the way of the controls: Spotlight has these too (TrackCommands.ts).
  const actions: MenuItem[] = [
    { title: track.isGroup ? 'Duplicate group' : 'Duplicate track', icon: 'plus.square.on.square', disabled, onPress: () => duplicateTrackNow(track, change, onDuplicated) },
    { title: 'Move up', icon: 'arrow.up', disabled: disabled || !canMoveTrack(song.tracks, track, -1), onPress: () => change((s) => moveTrack(s, track.id, -1, new Date()), { now: true }) },
    { title: 'Move down', icon: 'arrow.down', disabled: disabled || !canMoveTrack(song.tracks, track, 1), onPress: () => change((s) => moveTrack(s, track.id, 1, new Date()), { now: true }) },
    ...(onMerge && !track.isGroup ? [{ title: 'Merge with other tracks', icon: 'arrow.triangle.merge' as const, disabled, onPress: onMerge }] : []),
    { title: track.isGroup ? 'Delete group' : 'Delete track', destructive: true, disabled, onPress: () => confirmDeleteTrack(track, change, onDone) },
  ];

  const cleanUp = canClean(track) ? <TrackCleanUp song={song} track={track} storage={storage} disabled={disabled} onChange={(clean) => edit({ clean })} /> : null;

  return (
    <PanelBody>
      <PanelHeader
        key={track.id}
        kind={track.isGroup ? 'Group' : 'Track'}
        title={track.name}
        onRename={(name) => edit({ name })}
        tile={<TrackTile track={track} color={trackColor(song, track).block} side={44} />}
        menu={<MoreMenu label="More" items={actions} icon="ellipsis" fallback="⋯" color={c.inkSoft} diameter={36} />}
        onClose={onDone}
      />
      {scopeSwitch}
      {scopeSwitch ? <Body soft>Changes here affect every clip on this track.</Body> : null}
      {track.isGroup ? <GroupTracks song={song} group={track} change={change} /> : null}
      <VolumeSlider track={track} edit={edit} />
      <PanSlider track={track} edit={edit} />
      {/* A reference never goes into a mix, so it sends nothing to the song reverb or echo. */}
      {track.reference ? null : <SendSlider track={track} edit={edit} to="reverb" busOn={songReverbOf(song).on} />}
      {track.reference ? null : <SendSlider track={track} edit={edit} to="echo" busOn={songEchoOf(song).on} />}
      <TrackTakes song={song} track={track} change={change} disabled={disabled} onHear={onHear} startingId={startingTakeId} storage={storage} />

      <Fold title="Routing" summary={routingSummary(song, track)} {...fold('routing')}>
        <View style={{ gap: space.md }}>
          <TrackGroupPicker song={song} track={track} change={change} disabled={disabled} />
          <DuckControls song={song} track={track} edit={edit} />
        </View>
      </Fold>

      {cleanUp || canTune(track) ? (
        <Fold title="Fix the recording" summary={fixSummary(track, songKey)} {...fold('fix')}>
          <View style={{ gap: space.md }}>
            {cleanUp ? <InEffectList row={rowOf('clean', cleanSummary(cleanOf(track, null)))}>{cleanUp}</InEffectList> : null}
            {canTune(track) ? (
              <InEffectList row={rowOf('tune', tuneSummary(tuneOf(track, song.key)))}>
                <TrackPitchCorrection song={song} track={track} storage={storage} change={change} playback={playback} playing={playing} onChange={(tune) => edit({ tune })} />
              </InEffectList>
            ) : null}
            <Body soft>These run on the recording before the effects. To make a separate cleaned or tuned version of a recording, tap its clip.</Body>
          </View>
        </Fold>
      ) : null}

      {canTab(track) ? (
        <Fold title="Tab" summary={tabSummary(track)} {...fold('tab')}>
          <TabSection song={song} track={track} storage={storage} change={change} />
        </Fold>
      ) : null}

      {onPart ? <GoRow title="Beat" summary={soundNameOf(track)} onPress={onPart} /> : null}
      <GoRow title="Effects" summary={effectsSummary(track)} onPress={onEffects} />

      <PerformFold track={track} playing={playing} position={position} edit={edit} disabled={disabled} />

      {/* A point picked on the track's lane opens the section, since its controls are in there. */}
      <Fold title="Change over the song" summary={overTheSongSummary(track)} open={section === 'lines' || point !== null} onOpen={fold('lines').onOpen}>
        <OverTheSong track={track} kind={lineKind} onKind={onLineKind} position={position} picked={point} onPick={onPoint} edit={edit} disabled={disabled} />
      </Fold>

    </PanelBody>
  );
}
