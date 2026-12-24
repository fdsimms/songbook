import React, { useState } from 'react';
import { Alert, View } from 'react-native';
import { kitCopies, kitFrom, kitNameProblem, kitOn, kitRows, withKit, type DrumKit } from '../../core/drumKits';
import { errorDetail, failureText, unreadFilesText } from '../../core/failure';
import { newId } from '../../core/id';
import type { Song, Track } from '../../core/types';
import type { Storage } from '../../state/storage';
import { useDrumKits } from '../../state/useDrumKits';
import type { Change } from '../../state/useSong';
import { Body, Button, Field, Label, Notice, tap } from '../kit';
import { MoreMenu } from '../MoreMenu';
import { radius, space, useColors } from '../theme';
import { SoundChoice, SoundList } from './VoicePicker';

/**
 * Your kits, in a Drums track's Sound list (DrumSound.tsx): picking one gives the track its sounds, and the
 * sounds the track plays now can be saved as one (src/core/drumKits.ts). `onPicked` runs as one is picked,
 * to go back to Tinpan's kit from another app's drums, which would not play it.
 */
export function DrumKitList({ song, storage, track, change, quiet, onPicked }: { song: Song; storage: Storage | null; track: Track; change: Change; quiet: boolean; onPicked: () => void }) {
  const c = useColors();
  const { kits, unreadable, replace, drop } = useDrumKits(storage);
  const [naming, setNaming] = useState<'saving' | DrumKit | null>(null);
  const [name, setName] = useState('');
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const drums = track.drums;
  if (!drums || !storage) return null;
  const app = !!drums.instrument?.on;
  const have = kitRows(drums).length > 0;

  async function pick(kit: DrumKit) {
    if (!storage || busy || quiet) return;
    setBusy(kit.id);
    try {
      // The kit's files are in the song before the song names them.
      await storage.library.copyKitFiles(kit.id, song.id, kitCopies(kit));
      onPicked();
      change((s) => withKit(s, track.id, kit, new Date()), { now: true });
    } catch (e) {
      Alert.alert(`Couldn't use ${kit.name}`, errorDetail(e));
    } finally {
      setBusy(null);
    }
  }

  function open(next: 'saving' | DrumKit) {
    setNaming(next);
    setName(next === 'saving' ? '' : next.name);
    setProblem(null);
  }

  async function save() {
    if (!storage || !drums || busy || !naming) return;
    const renaming = naming === 'saving' ? null : naming;
    const wrong = kitNameProblem(name, kits, renaming?.id ?? null);
    if (wrong) return setProblem(wrong);
    setBusy('naming');
    try {
      if (renaming) {
        const next = { ...renaming, name: name.trim() };
        await storage.library.renameKit(next);
        replace(next);
      } else {
        const made = kitFrom(drums, newId(), name, new Date());
        await storage.library.saveKit(made.kit, song.id, made.copies);
        replace(made.kit);
      }
      setNaming(null);
    } catch (e) {
      setProblem(failureText(renaming ? "Couldn't rename the kit." : "Couldn't save the kit.", e));
    } finally {
      setBusy(null);
    }
  }

  function remove(kit: DrumKit) {
    Alert.alert(`Delete "${kit.name}"?`, 'Songs that use it keep their sounds. The kit goes from this list in every song, on iPhone and Mac.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: () =>
          void storage?.library.deleteKit(kit.id).then(
            () => drop(kit.id),
            (e) => Alert.alert(`Couldn't delete ${kit.name}`, errorDetail(e)),
          ),
      },
    ]);
  }

  if (kits.length === 0 && !have && unreadable === 0) return null;
  return (
    <View style={{ gap: space.sm }}>
      <Label>Your kits</Label>
      {kits.length > 0 ? (
        <SoundList>
          {kits.map((kit, i) => (
            <View key={kit.id} style={{ flexDirection: 'row', alignItems: 'center' }}>
              <View style={{ flex: 1 }}>
                <SoundChoice
                  name={kit.name}
                  detail={`${kit.sounds.length} ${kit.sounds.length === 1 ? 'sound' : 'sounds'}`}
                  on={!app && kitOn(drums, kit)}
                  busy={busy === kit.id}
                  last={i === kits.length - 1}
                  disabled={quiet}
                  onPress={() => {
                    tap();
                    void pick(kit);
                  }}
                />
              </View>
              <MoreMenu
                label={`More for ${kit.name}`}
                items={[
                  { title: 'Rename', icon: 'pencil', onPress: () => open(kit) },
                  { title: 'Delete', icon: 'trash', destructive: true, onPress: () => remove(kit) },
                ]}
              />
            </View>
          ))}
        </SoundList>
      ) : null}
      {unreadable > 0 ? <Body soft>{unreadFilesText(unreadable, 'kit')}</Body> : null}
      {naming ? (
        <View style={{ gap: space.sm, padding: space.md, borderRadius: radius.lg, backgroundColor: c.fill }}>
          {naming === 'saving' ? <Body soft>Saves this track's own sounds, with how each is set, to use in any song on iPhone or Mac.</Body> : null}
          <Field
            label="Name"
            value={name}
            onChangeText={(text) => {
              setName(text);
              setProblem(null);
            }}
            placeholder="e.g. Toy keys"
            autoFocus
            returnKeyType="done"
            onSubmitEditing={() => void save()}
          />
          {problem ? <Notice text={problem} /> : null}
          <View style={{ flexDirection: 'row', gap: space.sm }}>
            <Button title={naming === 'saving' ? 'Save kit' : 'Rename'} kind="primary" busy={busy === 'naming'} disabled={!name.trim()} onPress={() => void save()} />
            <Button title="Cancel" kind="ghost" onPress={() => setNaming(null)} />
          </View>
        </View>
      ) : have && !app && !kits.some((k) => kitOn(drums, k)) ? (
        <View style={{ alignItems: 'flex-start' }}>
          <Button title="Save these sounds as a kit" small onPress={() => open('saving')} />
        </View>
      ) : null}
    </View>
  );
}
