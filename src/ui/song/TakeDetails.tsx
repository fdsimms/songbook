import React from 'react';
import { Alert, Platform, View } from 'react-native';
import { compareChoices } from '../../core/compare';
import { errorDetail } from '../../core/failure';
import { clipsUsingTake, editTake } from '../../core/song';
import type { Song, Take, Track } from '../../core/types';
import { usePeaks } from '../../state/peaks';
import { shareTake } from '../../state/share';
import type { Storage } from '../../state/storage';
import type { Change } from '../../state/useSong';
import { Button, Chips, Field, Label } from '../kit';
import { NameField } from '../NameField';
import { space, useColors } from '../theme';
import { useBusy } from '../useBusy';
import { HelpLabel } from './EffectParts';
import { TakeMarks } from './TakeMarks';
import { TakeVersions } from './TakeVersions';
import { TrackAccent } from './TrackAccent';
import { WriteDown } from './WriteDown';

/**
 * What can be done with a take once it's open: its marks, then putting it on a track, sharing and deleting it, then the
 * versions to make from it, its name and note, writing it down and comparing it. Under its block on a phone
 * (TakeBlock.tsx), in the inspector in a roomy window. Its buttons are in its track's color.
 */
export function TakeDetails({
  song,
  take,
  track,
  color,
  storage,
  change,
  disabled,
  onPlayFrom,
  onCompare,
  onAddToTrack,
  onDelete,
}: {
  song: Song;
  take: Take;
  /** The track it's listed under, or null for one on no track and a reference. */
  track: Track | null;
  /** Its block's color. */
  color: string;
  storage: Storage | null;
  change: Change;
  disabled: boolean;
  onPlayFrom: (at: number) => void;
  onCompare: (otherId: string) => void;
  onAddToTrack: (take: Take) => void;
  onDelete: () => void;
}) {
  const c = useColors();
  const { busy, run } = useBusy();
  const peaks = usePeaks(storage ? storage.library.path(song.id, take.file) : null, storage?.ensureDownloaded ?? noDownload);
  const edit = (changes: Parameters<typeof editTake>[2]) => change((s) => editTake(s, take.id, changes, new Date()));
  const others = compareChoices(song.takes, take);

  function confirmDelete() {
    const used = clipsUsingTake(song, take.id);
    if (Platform.OS === 'web') return onDelete();
    const kept = 'You can put it back from Recently Deleted, under the takes, for 30 days.';
    Alert.alert(
      `Delete "${take.name}"?`,
      used > 0 ? `Its ${used === 1 ? 'clip' : `${used} clips`} on the Tracks tab will be removed too. ${kept}` : kept,
      [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Delete', style: 'destructive', onPress: onDelete },
      ],
    );
  }

  return (
    <TrackAccent song={song} track={track}>
      <View style={{ gap: space.md }}>
        {take.reference ? (
          <HelpLabel name="Reference" text="Speed and key work on a reference, like a take. Put it on a track to loop a section with it, or to compare your mix with it. It stays out of Share mix.">
            <Label>Reference</Label>
          </HelpLabel>
        ) : null}
        <TakeMarks take={take} pill={{ back: color, ink: c.onTrack }} change={change} onPlayFrom={onPlayFrom} disabled={disabled} />
        <View style={{ flexDirection: 'row', gap: space.sm, flexWrap: 'wrap' }}>
          <Button title="Add to a track" icon="square.stack.3d.up" kind="primary" onPress={() => onAddToTrack(take)} />
          {/* Someone else's recording never leaves the app (src/core/cover.ts). */}
          {take.reference ? null : (
            <Button
              title="Share"
              icon="square.and.arrow.up"
              disabled={!storage}
              busy={busy.has('share')}
              onPress={() =>
                storage &&
                void run('share', () => shareTake(song, take, storage).catch((e: unknown) => Alert.alert(`Couldn't share ${take.name}`, errorDetail(e))))
              }
            />
          )}
          <Button title="Delete" icon="trash" kind="danger" onPress={confirmDelete} disabled={disabled} />
        </View>
        <View style={{ gap: space.xsm }}>
          <Label>Make a new version</Label>
          <TakeVersions song={song} take={take} peaks={peaks} storage={storage} change={change} disabled={disabled} tab="takes" />
        </View>
        <NameField key={take.id} value={take.name} onName={(name) => edit({ name })} placeholder="e.g. Chorus idea" />
        <Field label="Note" optional value={take.note} onChangeText={(note) => edit({ note })} placeholder="e.g. Good feel, flat on the high note" multiline />
        <WriteDown song={song} take={take} storage={storage} change={change} tab="takes" />
        {others.length > 0 ? (
          <View style={{ gap: space.xs }}>
            <Label>Compare with</Label>
            <Chips options={others.map((t) => ({ value: t.id, title: t.name }))} value={null} onPick={onCompare} label={(name) => `Compare ${take.name} with ${name}`} />
          </View>
        ) : null}
      </View>
    </TrackAccent>
  );
}

const noDownload = async () => undefined;
