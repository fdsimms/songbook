import React, { useMemo, useRef, useState } from 'react';
import { Alert, Pressable, ScrollView, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { addOwnRows, ownSound } from '../../core/drumTracks';
import { errorDetail, failureText } from '../../core/failure';
import { COLUMN } from '../../core/layout';
import { addSoundsTitle, notDownloadedLine, type FolderEntry } from '../../core/soundFolder';
import { playFile } from '../../state/drumAudio';
import { importDrumSounds } from '../../state/drumSamples';
import { copyToCache, readSoundFolder, type SoundFolder } from '../../state/soundFolder';
import type { Storage } from '../../state/storage';
import { Body, Button, Icon, IconButton, Notice, pressDim, tap } from '../kit';
import { SheetHeader } from '../SheetHeader';
import { size, space, useColors, useContentMax } from '../theme';
import { useBusy } from '../useBusy';
import type { Beat } from './useBeat';
import { SoundChoice, SoundList } from './VoicePicker';

/** A folder of sounds to hear one at a time, and pick several to add, a row each (Add a sound, AddSound.tsx). */
export function SoundFolderSheet({ beat: b, storage, folder, onClose }: { beat: Beat; storage: Storage; folder: SoundFolder; onClose: () => void }) {
  const c = useColors();
  const insets = useSafeAreaInsets();
  const contentWidth = useContentMax(COLUMN.list);
  // The folders opened inside the picked one, the one shown last.
  const [inside, setInside] = useState<SoundFolder[]>([]);
  const [picked, setPicked] = useState<FolderEntry[]>([]);
  const [failed, setFailed] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const busy = useRef(false);
  // The copy of each sound already played, so hearing it again doesn't copy it again.
  const copies = useRef(new Map<string, string>());
  const shown = inside.at(-1) ?? folder;
  const read = useMemo(() => {
    try {
      return { contents: readSoundFolder(shown.uri), error: null };
    } catch (e) {
      return { contents: null, error: failureText("Couldn't read the folder.", e) };
    }
  }, [shown.uri]);
  // The sounds being copied to play, by where they are.
  const hearing = useBusy();
  const missing = read.contents ? notDownloadedLine(read.contents.notDownloaded) : null;

  async function hear(sound: FolderEntry) {
    setFailed(null);
    try {
      let path = copies.current.get(sound.uri);
      if (!path) {
        path = (await copyToCache(sound)).path;
        copies.current.set(sound.uri, path);
      }
      await playFile(path);
    } catch (e) {
      setFailed(failureText(`Couldn't play ${sound.name}.`, e));
    }
  }

  async function add() {
    if (busy.current || picked.length === 0) return;
    busy.current = true;
    setAdding(true);
    const { song, track, change } = b;
    try {
      const files = [];
      const refused: string[] = [];
      for (const sound of picked) {
        try {
          files.push(await copyToCache(sound));
        } catch (e) {
          refused.push(`Couldn't add ${sound.name}. ${errorDetail(e)}`);
        }
      }
      const now = new Date();
      const got = await importDrumSounds(storage, song.id, files, now);
      refused.push(...got.refused);
      if (got.added.length > 0) {
        const rows = got.added.map((sample) => ({ sound: ownSound(now), sample }));
        change((s) => addOwnRows(s, track.id, rows, now), { now: true });
        onClose();
      }
      if (refused.length > 0) Alert.alert(got.added.length > 0 ? "Some files weren't added" : "Couldn't add the sound", refused.join('\n'));
    } catch (e) {
      Alert.alert("Couldn't add the sound", errorDetail(e));
    } finally {
      busy.current = false;
      setAdding(false);
    }
  }

  return (
    <>
      <SheetHeader title={shown.name} onCancel={onClose} />
      <ScrollView style={{ flex: 1, backgroundColor: c.bg }} contentContainerStyle={{ padding: space.lg, gap: space.lg, maxWidth: contentWidth, width: '100%', alignSelf: 'center' }}>
        <Body soft>Tap ▶ to hear a sound. Pick the ones to add.</Body>
        {failed ? <Notice text={failed} /> : null}
        {read.error ? <Notice text={read.error} /> : null}
        {inside.length > 0 ? <Button title={`Back to ${(inside.at(-2) ?? folder).name}`} icon="chevron.left" small onPress={() => setInside((now) => now.slice(0, -1))} /> : null}
        {read.contents && read.contents.folders.length > 0 ? (
          <SoundList>
            {read.contents.folders.map((f, i) => (
              <SoundChoice key={f.uri} name={f.name} detail="" opens last={i === read.contents!.folders.length - 1} onPress={() => setInside((now) => [...now, f])} />
            ))}
          </SoundList>
        ) : null}
        {read.contents && read.contents.sounds.length > 0 ? (
          <SoundList>
            {read.contents.sounds.map((s, i) => {
              const on = picked.some((p) => p.uri === s.uri);
              return (
                <View key={s.uri} style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm, paddingHorizontal: space.sm, borderBottomWidth: i < read.contents!.sounds.length - 1 ? 1 : 0, borderBottomColor: c.border }}>
                  <IconButton icon="play.fill" label={`Play ${s.name}`} color={c.ink} diameter={40} fallback="▶" busy={hearing.busy.has(s.uri)} onPress={() => void hearing.run(s.uri, () => hear(s))} />
                  <Pressable
                    accessibilityRole="checkbox"
                    accessibilityLabel={s.name}
                    accessibilityState={{ checked: on }}
                    onPress={() => {
                      tap();
                      setPicked((now) => (on ? now.filter((p) => p.uri !== s.uri) : [...now, s]));
                    }}
                    style={pressDim({ flex: 1, minHeight: 52, flexDirection: 'row', alignItems: 'center', gap: space.sm, paddingRight: space.sm, cursor: 'pointer' })}
                  >
                    <Text numberOfLines={2} style={{ flex: 1, color: c.ink, fontSize: size.body }}>{s.name}</Text>
                    <Icon name={on ? 'checkmark.circle.fill' : 'circle'} color={on ? c.accent : c.inkSoft} size={24} fallback={on ? '●' : '○'} />
                  </Pressable>
                </View>
              );
            })}
          </SoundList>
        ) : read.contents && read.contents.folders.length === 0 && !missing ? (
          <Body soft>No sounds in this folder. Tinpan reads m4a, caf, wav, aif, aiff, mp3, aac and flac.</Body>
        ) : null}
        {missing ? <Body soft>{missing}</Body> : null}
      </ScrollView>
      <View style={{ padding: space.lg, paddingBottom: space.lg + insets.bottom, backgroundColor: c.bg, width: '100%', maxWidth: contentWidth, alignSelf: 'center' }}>
        <Button title={addSoundsTitle(picked.length)} kind="primary" busy={adding} disabled={picked.length === 0 || b.disabled} onPress={() => void add()} />
      </View>
    </>
  );
}
