import React, { useState } from 'react';
import { Alert, View } from 'react-native';
import { errorDetail, failureText, unreadFilesText } from '../../core/failure';
import { newId } from '../../core/id';
import { presetNameProblem, presetOf, presetsFor } from '../../core/pluginPresets';
import { pluginStateFile, withPluginState } from '../../core/plugins';
import type { TrackPlugin } from '../../core/types';
import type { Storage } from '../../state/storage';
import { usePluginPresets } from '../../state/usePluginPresets';
import { Body, Button, Chips, Field, Notice } from '../kit';
import { radius, space, useColors } from '../theme';
import { SubLabel } from './EffectParts';

/**
 * A plugin's presets of the owner's own, under the ones the plugin brings (src/core/pluginPresets.ts): Yours,
 * and saving the plugin's current settings under a name, renaming one or deleting it. Picking one is an
 * ordinary edit of the track's plugin, so Undo takes it back.
 */
export function PluginPresets({
  songId,
  plugin,
  storage,
  own,
  edit,
  disabled,
  hasControls,
}: {
  songId: string;
  plugin: TrackPlugin;
  storage: Storage | null;
  /** The names of the presets the plugin brings, which a name of yours can't repeat. */
  own: readonly string[];
  edit: (change: (list: readonly TrackPlugin[]) => TrackPlugin[]) => void;
  disabled: boolean;
  /** Whether the plugin has controls to change, which is how a preset of yours gets made. */
  hasControls: boolean;
}) {
  const c = useColors();
  const { presets, unreadable, replace, drop } = usePluginPresets(storage);
  const [mode, setMode] = useState<'idle' | 'saving' | 'renaming'>('idle');
  const [name, setName] = useState('');
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  // The preset picked and still being copied into the song.
  const [picking, setPicking] = useState<string | null>(null);

  const mine = presetsFor(presets, plugin);
  const picked = presetOf(presets, plugin);

  async function pick(id: string) {
    const preset = mine.find((p) => p.id === id);
    if (!preset || !storage || busy) return;
    setBusy(true);
    setPicking(id);
    try {
      // The settings are in the song before the track names them.
      const file = await storage.library.copyPluginPreset(preset.id, songId, pluginStateFile(plugin.id, new Date()));
      edit((list) => withPluginState(list, plugin.id, file, preset.name));
    } catch (e) {
      Alert.alert(`Couldn't use ${preset.name}`, errorDetail(e));
    } finally {
      setPicking(null);
      setBusy(false);
    }
  }

  function open(next: 'saving' | 'renaming') {
    setMode(next);
    setName(next === 'renaming' && picked ? picked.name : '');
    setProblem(null);
  }

  async function save() {
    if (!storage || busy) return;
    const renaming = mode === 'renaming' ? picked : null;
    const wrong = presetNameProblem(name, own, mine, renaming?.id ?? null);
    if (wrong) return setProblem(wrong);
    setBusy(true);
    try {
      if (renaming) {
        const next = { ...renaming, name: name.trim() };
        await storage.library.renamePluginPreset(next);
        replace(next);
        // The plugin on the track goes by the name it was picked with.
        edit((list) => list.map((p) => (p.id === plugin.id && p.preset === renaming.name ? { ...p, preset: next.name } : p)));
      } else if (plugin.state) {
        const made = { id: newId(), name: name.trim(), type: plugin.type, subtype: plugin.subtype, manufacturer: plugin.manufacturer, savedAt: new Date().toISOString() };
        await storage.library.savePluginPreset(made, songId, plugin.state);
        replace(made);
        edit((list) => list.map((p) => (p.id === plugin.id ? { ...p, preset: made.name } : p)));
      }
      setMode('idle');
    } catch (e) {
      setProblem(failureText(renaming ? "Couldn't rename the preset." : "Couldn't save the preset.", e));
    } finally {
      setBusy(false);
    }
  }

  function remove() {
    if (!picked || !storage) return;
    const gone = picked;
    Alert.alert(`Delete "${gone.name}"?`, 'Tracks that use it keep their settings. It goes from this plugin in every song, on iPhone and Mac.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: () =>
          void storage.library.deletePluginPreset(gone.id).then(
            () => drop(gone.id),
            (e) => Alert.alert(`Couldn't delete ${gone.name}`, errorDetail(e)),
          ),
      },
    ]);
  }

  return (
    <View style={{ gap: space.sm }}>
      {mine.length > 0 ? (
        <View style={{ gap: space.xsm }}>
          <SubLabel>Yours</SubLabel>
          <Chips options={mine.map((p) => ({ value: p.id, title: p.name }))} value={picked?.id ?? null} onPick={(id) => void pick(id)} label={(title) => `${title} preset`} disabled={disabled || busy || !storage} busy={picking} />
        </View>
      ) : null}
      {/* A file that can't be read doesn't say which plugin its preset is for. */}
      {unreadable > 0 ? <Body soft>{`${unreadFilesText(unreadable, 'preset')} ${unreadable === 1 ? 'It' : 'They'} may be for another plugin.`}</Body> : null}
      {mode === 'idle' ? (
        picked ? (
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
            <Button title="Rename" small disabled={!storage} onPress={() => open('renaming')} />
            <Button title={`Delete ${picked.name}`} kind="danger" small disabled={!storage} onPress={remove} />
          </View>
        ) : plugin.state ? (
          <View style={{ flexDirection: 'row' }}>
            <Button title="Save as preset" icon="square.and.arrow.down" small disabled={disabled || !storage} onPress={() => open('saving')} />
          </View>
        ) : hasControls ? (
          <Body soft>To save a preset, open its controls and change something first.</Body>
        ) : null
      ) : (
        <View style={{ gap: space.sm, padding: space.md, borderRadius: radius.md, backgroundColor: c.bg }}>
          <Field
            label="Name"
            value={name}
            onChangeText={(text) => {
              setName(text);
              setProblem(null);
            }}
            placeholder="e.g. Vocal wide"
            autoFocus
            returnKeyType="done"
            onSubmitEditing={() => void save()}
          />
          {problem ? <Notice text={problem} /> : null}
          <View style={{ flexDirection: 'row', gap: space.sm }}>
            <Button title={mode === 'saving' ? 'Save preset' : 'Rename'} kind="primary" busy={busy} disabled={!name.trim()} onPress={() => void save()} />
            <Button title="Cancel" kind="ghost" onPress={() => setMode('idle')} />
          </View>
        </View>
      )}
    </View>
  );
}
