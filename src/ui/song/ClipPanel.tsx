import React from 'react';
import { View } from 'react-native';
import { dropRefusal, tracksToMoveTo } from '../../core/clipToTrack';
import { layerRows } from '../../core/groups';
import { isMadeTrack, playedOf } from '../../core/madeClips';
import { removeClip, replaceClip } from '../../core/song';
import { canStretch, recordedPart, stretchRefusal } from '../../core/stretch';
import type { Clip, Song, Track } from '../../core/types';
import type { Storage } from '../../state/storage';
import type { Change } from '../../state/useSong';
import { Body, Button, PanelBody, PanelHeader } from '../kit';
import type { MenuItem } from '../menu';
import { MoreMenu } from '../MoreMenu';
import { useNoteHelp } from '../TermHelp';
import { size, space } from '../theme';
import type { ClipMode } from './ClipBlock';
import { ClipFades } from './ClipFades';
import { ClipMakes } from './ClipMakes';
import { StretchSection, stretchedNote } from './ClipStretch';
import { ClipVolume } from './ClipVolume';
import { dropClips, moveOneClip, trimClip } from './clipEdits';
import { ExactTimes } from './ExactTimes';
import { PassPicker } from './Sections';
import { TightenClip } from './Tighten';

/**
 * A clip's own controls: its volume, where it goes (another track, the playhead), sliding the sound inside it, stretching it, its
 * fades' shapes and its exact times. Splitting, copying and deleting it are above the timeline (ClipStrip.tsx).
 */
export function ClipPanel({ song, lines, storage, clip, track, scopeSwitch, change, position, mode, onMode, onDone, disabled }: { song: Song; lines: boolean; storage: Storage | null; clip: Clip; track: Track | null; scopeSwitch: React.ReactNode; change: Change; position: number; /** What dragging the clip does (ClipBlock.tsx). */ mode: ClipMode | null; onMode: (mode: ClipMode | null) => void; onDone: () => void; disabled: boolean }) {
  const take = song.takes.find((t) => t.id === clip.takeId);
  const help = useNoteHelp('Clips', track && isMadeTrack(track) ? 'A Drums or Keys clip plays what the track makes for the stretch of the song it covers. Drag the clip to move that stretch, an edge to trim it, or a dot in its top corners to set a fade. Draw a line down through it to cut it there. Split and Delete are above the timeline, with Edit beats or Edit notes. Close this to scroll the timeline again.' : 'Drag the clip to move it along, an edge to trim it, or a dot in its top corners to set a fade. With Stretch on, dragging an edge plays the clip slower or faster at the same pitch instead, so it fits the bars. Hold the clip until it lifts to carry it to another track, or onto New track. Draw a line down through it to cut it there. Split, Copy and Delete are above the timeline. Close this to scroll the timeline again. Deleting a clip keeps its take in the Takes tab.');
  // Its recording has gone from the song (deleted on the other device). The clip is still selected, and
  // holds the timeline still, so it gets a panel with the one thing left to do with it.
  if (!take) {
    return (
      <PanelBody>
        <PanelHeader kind="Clip" onClose={onDone} />
        <Body soft>This clip's recording isn't in the song anymore, so it plays nothing.</Body>
        <Button
          title="Remove clip"
          icon="trash"
          kind="danger"
          small
          disabled={disabled}
          onPress={() => {
            change((s) => removeClip(s, clip.id, new Date()), { now: true });
            onDone();
          }}
        />
      </PanelBody>
    );
  }
  // A Drums or note track's clip is a window onto its sound: it reaches no further than what's played of it, and plays it from where it is.
  const played = track && isMadeTrack(track) ? playedOf(song, track) : null;
  const set = (next: Clip) => change((s) => replaceClip(s, next, new Date()));
  const move = (by: number) => moveOneClip(change, clip, by, lines, false);
  // Where the clip can go besides its own track, in the order Tracks shows them. A Drums or Keys clip and a reference stay on theirs.
  const ownTrack = dropRefusal(song, [clip.id], null) === null;
  const tracks: MenuItem[] = [
    ...tracksToMoveTo(song, clip.id, layerRows(song.tracks)).map((t) => ({ title: t.name, onPress: () => dropClips(change, [clip.id], t.id, 0, lines) })),
    { title: 'New track', icon: 'plus', group: true, onPress: () => dropClips(change, [clip.id], null, 0, lines) },
  ];
  const part = recordedPart(song, clip);
  const stretches = !!track && canStretch(track) && !!part;
  const hint = mode === 'stretch' ? (part && stretchRefusal(part)) ?? 'Drag an edge to stretch the clip. It plays slower or faster at the same pitch.' : mode === 'slide' ? 'Drag the clip to move the sound inside it.' : 'Hold the clip and drag to move it anywhere. Drag an edge to trim it.';
  const note = mode === 'stretch' ? null : stretchedNote(song, clip);
  const reach = played === null ? take : { duration: played };
  return (
    <PanelBody>
      <PanelHeader kind={track ? 'Track' : 'Clip'} title={track ? track.name : take.name} mark={help.button} onClose={onDone} />
      {help.panel}
      {scopeSwitch}
      {track ? <Body soft>{`${take.name}, selected on this track. Changes here affect only this clip.`}</Body> : null}
      <View style={{ gap: space.sm }}>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
          <Button title="Move to playhead" icon="arrow.right.to.line" small disabled={disabled} onPress={() => move(Math.max(0, position) - clip.start)} />
          {ownTrack ? <MoreMenu label="Move to track" title="Move to track" disabled={disabled} items={tracks} trigger={(show) => <Button title="Move to track" icon="arrow.up.arrow.down" small disabled={disabled} onPress={show} />} /> : null}
          {played === null ? <Button title="Slide the sound" icon="arrow.left.and.right" small on={mode === 'slide'} disabled={disabled} onPress={() => onMode(mode === 'slide' ? null : 'slide')} /> : null}
          {stretches ? <Button title="Stretch" icon="arrow.left.and.line.vertical.and.arrow.right" small on={mode === 'stretch'} disabled={disabled} onPress={() => onMode(mode === 'stretch' ? null : 'stretch')} /> : null}
        </View>
        {played === null ? <Body soft style={{ fontSize: size.small }}>{hint}</Body> : null}
        {note ? <Body soft style={{ fontSize: size.small }}>{note}</Body> : null}
      </View>
      {mode === 'stretch' && stretches ? <StretchSection song={song} clip={clip} storage={storage} change={change} disabled={disabled} /> : null}
      {played === null ? <PassPicker song={song} clip={clip} change={change} disabled={disabled} /> : null}
      <ClipVolume clip={clip} take={take} set={set} />
      <ClipFades clip={clip} set={set} disabled={disabled} />
      <ExactTimes song={song} clip={clip} duration={reach.duration} made={played !== null} onMove={move} onEdge={(next) => trimClip(change, next, false)} set={set} disabled={disabled} />
      {played === null ? <TightenClip song={song} clip={clip} storage={storage} change={change} disabled={disabled} /> : null}
      {played === null ? <ClipMakes song={song} clip={clip} take={take} storage={storage} change={change} disabled={disabled} /> : null}
    </PanelBody>
  );
}
