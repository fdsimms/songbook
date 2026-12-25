import React, { useState } from 'react';
import { Alert, View } from 'react-native';
import { effectsOf } from '../../core/effects';
import { errorDetail, failureText, unreadFilesText } from '../../core/failure';
import { newId } from '../../core/id';
import { savedSoundHint, savedSoundOf, soundFromTrack, soundNameProblem, withSavedSound, type SavedSound } from '../../core/savedSounds';
import { editTrack } from '../../core/song';
import { heardRoom } from '../../core/realRoom';
import { SOUND_NAME, STARTING_SOUNDS, soundHint, soundOf, withSound, type StartingSound } from '../../core/sounds';
import { hasSoundRow } from '../../core/trackPanel';
import type { Song, Track } from '../../core/types';
import type { Storage } from '../../state/storage';
import { useSavedSounds } from '../../state/useSavedSounds';
import type { Change } from '../../state/useSong';
import { Body, Button, Field, Notice } from '../kit';
import { MenuPill } from '../MenuPill';
import type { MenuItem } from '../menu';
import { radius, space, useColors } from '../theme';

/** The sounds a Sound menu offers: as recorded, the ones that come with Tinpan, then the owner's own. `saved` is the id of the owner's own that's picked. */
export function soundItems({ sounds, sound, saved, disabled, onPick, onSaved }: { sounds: readonly SavedSound[]; sound: StartingSound | null | undefined; saved: string | null; disabled: boolean; onPick: (sound: StartingSound | null) => void; onSaved: (id: string) => void }): MenuItem[] {
  return [
    { title: 'As recorded', checked: saved === null && sound === null, onPress: () => onPick(null) },
    ...STARTING_SOUNDS.map((s) => ({ title: SOUND_NAME[s], checked: saved === null && sound === s, onPress: () => onPick(s) })),
    ...sounds.map((s, i) => ({ title: s.name, checked: saved === s.id, group: i === 0, disabled, onPress: () => onSaved(s.id) })),
  ];
}

/**
 * The Sound menu at the top of a track's effects (EffectChain.tsx): the starting sounds that come with Tinpan
 * (src/core/sounds.ts), the owner's own under Yours (src/core/savedSounds.ts), and saving this track's effects as
 * one, renaming it or deleting it. Picking either kind is one edit, so Undo takes it back. `menu` is its button, and
 * `form` the field for a name while one is being saved or renamed, for the panel it's in to show. Both are null on a
 * track with no starting sounds.
 */
export function useSoundMenu({ song, track, storage, change }: { song: Song; track: Track; storage: Storage | null; change: Change }): { menu: React.ReactNode; form: React.ReactNode } {
  const c = useColors();
  const { sounds, unreadable, replace, drop } = useSavedSounds(storage);
  const [mode, setMode] = useState<'idle' | 'saving' | 'renaming'>('idle');
  const [name, setName] = useState('');
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  // One of the owner's own is picked, and what it needs is still being copied into the song.
  const [picking, setPicking] = useState(false);
  if (!hasSoundRow(track)) return { menu: null, form: null };

  const effects = effectsOf(track);
  const saved = savedSoundOf(track, sounds);
  const sound = soundOf(effects);
  const edit = (changes: Parameters<typeof editTrack>[2]) => change((s) => editTrack(s, track.id, changes, new Date()), { now: true });

  async function pickSaved(id: string) {
    const picked = sounds.find((s) => s.id === id);
    if (!picked || !storage || busy) return;
    const { changes, copies } = withSavedSound(picked, track, song.key, newId, new Date());
    setBusy(true);
    setPicking(true);
    try {
      // The plugins' settings are in the song before the song names them.
      await storage.library.copySoundFiles(picked.id, song.id, copies);
      edit(changes);
    } catch (e) {
      Alert.alert(`Couldn't use ${picked.name}`, errorDetail(e));
    } finally {
      setPicking(false);
      setBusy(false);
    }
  }

  function open(next: 'saving' | 'renaming') {
    setMode(next);
    setName(next === 'renaming' && saved ? saved.name : '');
    setProblem(null);
  }

  async function save() {
    if (!storage || busy) return;
    const renaming = mode === 'renaming' && saved ? saved : null;
    const wrong = soundNameProblem(name, sounds, renaming?.id ?? null);
    if (wrong) return setProblem(wrong);
    setBusy(true);
    try {
      if (renaming) {
        const next = { ...renaming, name: name.trim() };
        await storage.library.renameSound(next);
        replace(next);
      } else {
        const made = soundFromTrack(track, newId(), name, new Date());
        await storage.library.saveSound(made.sound, song.id, made.copies);
        replace(made.sound);
      }
      setMode('idle');
    } catch (e) {
      setProblem(failureText(renaming ? "Couldn't rename the sound." : "Couldn't save the sound.", e));
    } finally {
      setBusy(false);
    }
  }

  function remove() {
    if (!saved || !storage) return;
    const gone = saved;
    Alert.alert(`Delete "${gone.name}"?`, 'Tracks that use it keep their effects. It goes from the Sound menu in every song, on iPhone and Mac.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: () =>
          void storage.library.deleteSound(gone.id).then(
            () => drop(gone.id),
            (e) => Alert.alert(`Couldn't delete ${gone.name}`, errorDetail(e)),
          ),
      },
    ]);
  }

  const now = saved ? saved.name : sound === undefined ? 'Sound' : sound === null ? 'As recorded' : SOUND_NAME[sound];
  const menu = (
    <MenuPill
      text={now}
      label={`Sound: ${now}`}
      title="Sound"
      message={[saved ? savedSoundHint(saved) : soundHint(sound), ...(unreadable > 0 ? [unreadFilesText(unreadable, 'saved sound')] : [])].join(' ')}
      busy={picking}
      disabled={busy && !picking}
      items={[
        ...soundItems({ sounds, sound, saved: saved?.id ?? null, disabled: !storage, onPick: (s) => edit({ effects: withSound(effects, s) }), onSaved: (id) => void pickSaved(id) }),
        ...(saved
          ? [
              { title: `Rename ${saved.name}`, icon: 'pencil' as const, group: true, disabled: !storage, onPress: () => open('renaming') },
              { title: `Delete ${saved.name}`, icon: 'trash' as const, destructive: true, disabled: !storage, onPress: remove },
            ]
          : [{ title: "Save this track's sound", icon: 'square.and.arrow.down' as const, group: true, disabled: !storage, onPress: () => open('saving') }]),
      ]}
    />
  );

  const form =
    mode === 'idle' ? null : (
      <View style={{ gap: space.sm, padding: space.md, borderRadius: radius.lg, backgroundColor: c.fill }}>
        {mode === 'saving' ? <Body soft>Saves this track's effects and plugins under this name. Pick it from the Sound menu on any track, in any song, on iPhone or Mac.</Body> : null}
        {mode === 'saving' && heardRoom(track) ? <Body soft>{`Real room isn't saved with it, because its rooms are recordings of ${track.name}.`}</Body> : null}
        <Field
          label="Name"
          value={name}
          onChangeText={(text) => {
            setName(text);
            setProblem(null);
          }}
          placeholder="e.g. My lead vocal"
          autoFocus
          returnKeyType="done"
          onSubmitEditing={() => void save()}
        />
        {problem ? <Notice text={problem} /> : null}
        <View style={{ flexDirection: 'row', gap: space.sm }}>
          <Button title={mode === 'saving' ? 'Save sound' : 'Rename'} kind="primary" busy={busy} disabled={!name.trim()} onPress={() => void save()} />
          <Button title="Cancel" kind="ghost" onPress={() => setMode('idle')} />
        </View>
      </View>
    );
  return { menu, form };
}
