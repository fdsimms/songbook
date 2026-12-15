import React from 'react';
import { View } from 'react-native';
import type { Clip, Song, Take } from '../../core/types';
import { usePeaks } from '../../state/peaks';
import type { Storage } from '../../state/storage';
import type { Change } from '../../state/useSong';
import { Body, Label } from '../kit';
import { space, useColors } from '../theme';
import { FitClip } from './FitClip';
import { ReverseClip } from './ReverseClip';
import { NotesFromTake } from './NotesFromTake';
import { SynthVersion } from './SynthVersion';
import { WriteDown } from './WriteDown';

const noDownload = async () => undefined;

/**
 * The same "Write down the words" and "Make a …" buttons an open take has in Takes, on the open clip in
 * Layers, acting on the clip's recording. What they make is a new take, as in Takes; because the clip
 * plays this take, a synth or tuned version can then go on a track beside it, and a cleaned or louder
 * one can take its place (SynthVersion), as can a reversed or fitted one (ReverseClip, FitClip).
 */
export function ClipMakes({ song, clip, take, storage, change, disabled }: { song: Song; clip: Clip; take: Take; storage: Storage | null; change: Change; disabled: boolean }) {
  const c = useColors();
  const path = storage ? storage.library.path(song.id, take.file) : null;
  const peaks = usePeaks(path, storage?.ensureDownloaded ?? noDownload);
  return (
    <View style={{ gap: space.md, borderTopWidth: 1, borderTopColor: c.border, paddingTop: space.md }}>
      <Label>Make from this recording</Label>
      <WriteDown song={song} take={take} storage={storage} change={change} tab="layers" />
      <SynthVersion song={song} take={take} peaks={peaks} storage={storage} change={change} disabled={disabled} tab="layers" />
      <ReverseClip song={song} clip={clip} take={take} storage={storage} change={change} disabled={disabled} />
      <FitClip song={song} clip={clip} take={take} storage={storage} change={change} disabled={disabled} />
      <NotesFromTake song={song} take={take} storage={storage} change={change} disabled={disabled} tab="layers" />
      <Body soft>A new version is added to the Takes tab, and notes to a new track. {take.name} stays as it is.</Body>
    </View>
  );
}
