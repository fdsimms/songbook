import React, { useRef, useState } from 'react';
import { Alert, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { DRUM_SOUND_LABEL } from '../../core/drumRows';
import { addOwnRows, ownSound } from '../../core/drumTracks';
import { errorDetail } from '../../core/failure';
import { COLUMN } from '../../core/layout';
import { SongAudio } from '../../../modules/song-audio';
import { pickDrumSounds } from '../../state/drumSamples';
import { pickSoundFolder, type SoundFolder } from '../../state/soundFolder';
import { SoundFolderSheet } from './SoundFolderSheet';
import { canPickAudioFiles } from '../../state/pickAudio';
import { Body, Button, Label, tap } from '../kit';
import { SheetHeader } from '../SheetHeader';
import { SheetModal } from '../SheetModal';
import { space, useColors, useContentMax } from '../theme';
import type { Beat } from './useBeat';
import { SoundChoice, SoundList } from './VoicePicker';

/**
 * Add a sound, under a beat: the person's own files, a row for each, or one of Tinpan's sounds the grid doesn't
 * have yet. Files are only offered where they'd be heard: on Tinpan's kit, in the iPhone and Mac app.
 */
export function AddSound({ beat: b }: { beat: Beat }) {
  const c = useColors();
  const insets = useSafeAreaInsets();
  const contentWidth = useContentMax(COLUMN.list);
  const [open, setOpen] = useState(false);
  const [adding, setAdding] = useState(false);
  const busy = useRef(false);
  const [folder, setFolder] = useState<SoundFolder | null>(null);
  const files = canPickAudioFiles && !b.app && !!b.storage;
  if (!files && b.toAdd.length === 0) return null;

  async function fromFiles() {
    const { storage, song, track, change } = b;
    if (!storage || busy.current) return;
    busy.current = true;
    setAdding(true);
    try {
      const now = new Date();
      const { added, refused } = await pickDrumSounds(storage, song.id, now);
      if (added.length > 0) {
        const rows = added.map((sample) => ({ sound: ownSound(now), sample }));
        change((s) => addOwnRows(s, track.id, rows, now), { now: true });
        setOpen(false);
      }
      if (refused.length > 0) Alert.alert(added.length > 0 ? "Some files weren't added" : "Couldn't add the sound", refused.join('\n'));
    } catch (e) {
      Alert.alert("Couldn't add the sound", errorDetail(e));
    } finally {
      busy.current = false;
      setAdding(false);
    }
  }

  async function fromFolder() {
    if (busy.current) return;
    busy.current = true;
    try {
      setFolder(await pickSoundFolder());
    } catch (e) {
      Alert.alert("Couldn't open the folder", errorDetail(e));
    } finally {
      busy.current = false;
    }
  }

  const close = () => {
    setOpen(false);
    setFolder(null);
  };

  return (
    <>
      <Button title="Add a sound" small disabled={b.disabled} onPress={() => setOpen(true)} />
      <SheetModal visible={open} onClose={close}>
        {folder && b.storage ? (
          <SoundFolderSheet beat={b} storage={b.storage} folder={folder} onClose={close} />
        ) : (
        <>
        <SheetHeader title="Add a sound" onCancel={close} />
        <ScrollView style={{ flex: 1, backgroundColor: c.bg }} contentContainerStyle={{ padding: space.lg, paddingBottom: space.xxl + insets.bottom, gap: space.lg, maxWidth: contentWidth, width: '100%', alignSelf: 'center' }}>
          {files ? (
            <SoundList>
              <SoundChoice name="From Files" detail="Pick one or more. Each gets its own row." opens busy={adding} disabled={adding} last={false} onPress={() => void fromFiles()} />
              <SoundChoice name="From a folder" detail="Hear each sound before you add it." opens disabled={adding} last onPress={() => void fromFolder()} />
            </SoundList>
          ) : null}
          {b.toAdd.length > 0 ? (
            <View style={{ gap: space.sm }}>
              <Label>Tinpan kit</Label>
              <SoundList>
                {b.toAdd.map((sound, i) => (
                  <SoundChoice
                    key={sound}
                    name={DRUM_SOUND_LABEL[sound]}
                    detail=""
                    opens
                    last={i === b.toAdd.length - 1}
                    onPress={() => {
                      tap();
                      setOpen(false);
                      b.addRow(sound);
                    }}
                  />
                ))}
              </SoundList>
            </View>
          ) : null}
          {files ? <Body soft>Your files are copied into the song, so they sync with it.</Body> : null}
          {files && SongAudio?.onMac() ? <Body soft>You can also drag files onto the grid, or onto a row's name to use one on that row.</Body> : null}
        </ScrollView>
        </>
        )}
      </SheetModal>
    </>
  );
}
