import React, { useState } from 'react';
import { Alert, View } from 'react-native';
import { effectsOf } from '../../core/effects';
import { errorDetail, failureText } from '../../core/failure';
import { newId } from '../../core/id';
import { savedSoundHint, savedSoundOf, soundFromTrack, soundNameProblem, withSavedSound } from '../../core/savedSounds';
import { editTrack } from '../../core/song';
import { SOUND_NAME, STARTING_SOUNDS, soundHint, soundOf, withSound, type StartingSound } from '../../core/sounds';
import type { Song, Track, TrackPanelView } from '../../core/types';
import type { Storage } from '../../state/storage';
import { useSavedSounds } from '../../state/useSavedSounds';
import type { Change } from '../../state/useSong';
import { Body, Button, Chips, Field } from '../kit';
import { space, useColors } from '../theme';
import { SubLabel } from './EffectParts';

const AS_RECORDED = 'none';

/**
 * The Sound row in a track's panel, in both views (at the top of the effects in Everything): the starting sounds that come with Tinpan
 * (src/core/sounds.ts), the owner's own under Yours (src/core/savedSounds.ts), and saving this track's
 * effects as one, renaming it or deleting it. Picking either kind is one edit, so Undo takes it back.
 */
export function SoundRow({ song, track, storage, change, disabled, view }: { song: Song; track: Track; storage: Storage | null; change: Change; disabled: boolean; /** Which view of the track's panel it's in, for where its hint says the effects are. */ view: TrackPanelView }) {
  const c = useColors();
  const { sounds, replace, drop } = useSavedSounds(storage);
  const [mode, setMode] = useState<'idle' | 'saving' | 'renaming'>('idle');
  const [name, setName] = useState('');
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const effects = effectsOf(track);
  const saved = savedSoundOf(track, sounds);
  const sound = soundOf(effects);
  const edit = (changes: Parameters<typeof editTrack>[2]) => change((s) => editTrack(s, track.id, changes, new Date()), { now: true });

  async function pickSaved(id: string) {
    const picked = sounds.find((s) => s.id === id);
    if (!picked || !storage || busy) return;
    const { changes, copies } = withSavedSound(picked, newId, new Date());
    setBusy(true);
    try {
      // The plugins' settings are in the song before the song names them.
      await storage.library.copySoundFiles(picked.id, song.id, copies);
      edit(changes);
    } catch (e) {
      Alert.alert(`Couldn't use ${picked.name}`, errorDetail(e));
    } finally {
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
    Alert.alert(`Delete ${gone.name}?`, 'Tracks that use it keep their effects. It goes from the Sound row in every song, on your iPhone and Mac.', [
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

  return (
    <View style={{ gap: space.sm, borderTopWidth: 1, borderTopColor: c.border, paddingTop: space.md }}>
      <SubLabel>Sound</SubLabel>
      <Chips<StartingSound | typeof AS_RECORDED>
        options={[{ value: AS_RECORDED, title: 'As recorded' }, ...STARTING_SOUNDS.map((s) => ({ value: s, title: SOUND_NAME[s] }))]}
        value={saved || sound === undefined ? null : (sound ?? AS_RECORDED)}
        onPick={(s) => edit({ effects: withSound(effects, s === AS_RECORDED ? null : s) })}
        label={(title) => (title === 'As recorded' ? 'Sound as recorded: its effects off' : `Start from the ${title.toLowerCase()} sound`)}
        disabled={disabled || busy}
      />
      {sounds.length > 0 ? (
        <>
          <SubLabel>Yours</SubLabel>
          <Chips options={sounds.map((s) => ({ value: s.id, title: s.name }))} value={saved?.id ?? null} onPick={(id) => void pickSaved(id)} label={(title) => `Start from ${title}`} disabled={disabled || busy || !storage} />
        </>
      ) : null}
      <Body soft>{saved ? savedSoundHint(saved, view) : soundHint(sound, view)}</Body>

      {mode === 'idle' ? (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
          {saved ? (
            <>
              <Button title="Rename" small disabled={disabled || !storage} onPress={() => open('renaming')} />
              <Button title={`Delete ${saved.name}`} kind="danger" small disabled={disabled || !storage} onPress={remove} />
            </>
          ) : (
            <Button title="Save this track's sound" icon="square.and.arrow.down" small disabled={disabled || !storage} onPress={() => open('saving')} />
          )}
        </View>
      ) : (
        <View style={{ gap: space.sm, padding: space.md, borderRadius: 12, backgroundColor: c.bg }}>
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
          {problem ? <Body>{problem}</Body> : null}
          {mode === 'saving' ? (
            <Body soft>{`Saves every effect on ${track.name}, the order they play in and its plugins, to start any track from, in any song, on your iPhone and Mac.`}</Body>
          ) : null}
          <View style={{ flexDirection: 'row', gap: space.sm }}>
            <Button title={mode === 'saving' ? 'Save sound' : 'Rename'} kind="primary" busy={busy} disabled={!name.trim()} onPress={() => void save()} />
            <Button title="Cancel" kind="ghost" onPress={() => setMode('idle')} />
          </View>
        </View>
      )}
    </View>
  );
}
