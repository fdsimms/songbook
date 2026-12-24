import React, { useRef, useState } from 'react';
import { Alert, Text, View } from 'react-native';
import { HIT_VELOCITY, isOwnSound, soundLabel } from '../../core/drumRows';
import { panLabel, trimOf } from '../../core/drumSamples';
import { editRow, setRowSample } from '../../core/drumTracks';
import { errorDetail } from '../../core/failure';
import type { DrumSound, Song, Track } from '../../core/types';
import { pickDrumSounds } from '../../state/drumSamples';
import { PEAK_BUCKET, usePeaks } from '../../state/peaks';
import { canPickAudioFiles } from '../../state/pickAudio';
import type { Storage } from '../../state/storage';
import type { DrumPlaying } from '../../state/useDrumPlaying';
import type { Change } from '../../state/useSong';
import { DropZone } from '../DropZone';
import { Body, Button, Label } from '../kit';
import { SheetModal } from '../SheetModal';
import { radius, size, space, useColors, weight } from '../theme';
import { Waveform } from '../Waveform';
import { Amount, DrumSampleSheet } from './DrumSampleSheet';
import { useDrumDrop } from './useDrumDrop';

const WAVE_H = 40;

/**
 * The Sound part of a row's settings on Tinpan's kit (DrumRowPanel.tsx): the person's own file for it, with
 * editing, changing and going back to Tinpan's sound, then left or right. A row of their own has no Tinpan
 * sound to go back to.
 */
export function DrumRowSound({ song, storage, track, sound, change, playing, disabled }: { song: Song; storage: Storage | null; track: Track; sound: DrumSound; change: Change; playing: DrumPlaying; disabled: boolean }) {
  const c = useColors();
  const [editing, setEditing] = useState(false);
  const busy = useRef(false);
  const drop = useDrumDrop({ song, storage, track, change, disabled });
  const drums = track.drums;
  if (!drums) return null;
  const row = drums.rows?.[sound];
  const sample = row?.sample;
  const name = soundLabel(drums, sound);

  async function choose() {
    if (!storage || busy.current) return;
    busy.current = true;
    try {
      const { added, refused } = await pickDrumSounds(storage, song.id, new Date(), true);
      const picked = added[0];
      if (picked)
        change((s) => {
          // A row of the person's own removed while the picker was open stays removed.
          const still = !isOwnSound(sound) || !!s.tracks.find((t) => t.id === track.id)?.drums?.rows?.[sound];
          return still ? setRowSample(s, track.id, sound, picked, new Date()) : s;
        }, { now: true });
      if (refused.length > 0) Alert.alert(picked ? 'Only one file was used' : "Couldn't add the sound", refused.join('\n'));
    } catch (e) {
      Alert.alert("Couldn't add the sound", errorDetail(e));
    } finally {
      busy.current = false;
    }
  }

  return (
    <View style={{ gap: space.md }}>
      <View style={{ gap: space.sm }}>
        <Label>Sound</Label>
        <DropZone onFiles={drop(sound)}>
          <View style={{ gap: space.sm, padding: space.md, borderRadius: radius.md, borderWidth: 1, borderColor: c.border, backgroundColor: c.surface }}>
            <Text numberOfLines={1} style={{ color: c.ink, fontSize: size.callout, fontWeight: weight.semibold }}>{sample ? sample.name : 'Tinpan kit'}</Text>
            {sample && storage ? <SmallWave path={storage.library.path(song.id, sample.file)} ensureDownloaded={storage.ensureDownloaded} offset={trimOf(sample).start} length={trimOf(sample).end - trimOf(sample).start} /> : null}
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
              {sample && storage ? <Button title="Edit sound" small disabled={disabled} onPress={() => setEditing(true)} /> : null}
              {canPickAudioFiles && storage ? <Button title={sample ? 'Change' : 'Use your own file'} small disabled={disabled} accessibilityLabel={sample ? `Change the file for ${name}` : `Use your own file for ${name}`} onPress={() => void choose()} /> : null}
              {sample && !isOwnSound(sound) ? <Button title="Use kit sound" small disabled={disabled} onPress={() => change((s) => setRowSample(s, track.id, sound, null, new Date()), { now: true })} /> : null}
            </View>
            {!canPickAudioFiles && !sample ? <Body soft style={{ fontSize: size.small }}>Add your own files in the iPhone and Mac app.</Body> : null}
          </View>
        </DropZone>
      </View>
      <Amount label="Left or right" value={row?.pan ?? 0} min={-1} max={1} step={0.05} shown={panLabel} disabled={disabled} onDone={(pan) => {
        change((s) => editRow(s, track.id, sound, { pan }, new Date()), { now: true });
      }} />
      {storage ? (
        <SheetModal visible={editing && !!sample} onClose={() => setEditing(false)}>
          <DrumSampleSheet song={song} storage={storage} track={track} sound={sound} change={change} playing={playing} disabled={disabled} onClose={() => setEditing(false)} />
        </SheetModal>
      ) : null}
    </View>
  );
}

function SmallWave({ path, ensureDownloaded, offset, length }: { path: string; ensureDownloaded: (path: string) => Promise<void>; offset: number; length: number }) {
  const c = useColors();
  const peaks = usePeaks(path, ensureDownloaded);
  const [width, setWidth] = useState(0);
  return (
    <View onLayout={(e) => setWidth(e.nativeEvent.layout.width)} style={{ height: WAVE_H }}>
      <Waveform peaks={peaks} bucket={PEAK_BUCKET} offset={offset} length={length} width={width} height={WAVE_H} color={c.accent} />
    </View>
  );
}
