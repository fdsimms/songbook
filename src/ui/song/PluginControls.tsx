import React, { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Text, View } from 'react-native';
import { SongAudio, type NativePluginDetails } from '../../../modules/song-audio';
import { errorDetail, failureText } from '../../core/failure';
import { namedPresets, withPluginState, type PluginStatus } from '../../core/plugins';
import type { TrackPlugin } from '../../core/types';
import { enginePlugin, notePluginFailure, savePluginState } from '../../state/plugins';
import type { Storage } from '../../state/storage';
import { Body, Button, Chips, Icon, Label, Notice } from '../kit';
import { PluginPresets } from './PluginPresets';
import { radius, size, space, useColors } from '../theme';

/** What a button in the controls sheet asked for (`onPluginSheet`). */
export type SheetAction = 'play' | 'stop' | 'on' | 'off';

/**
 * What can be changed in a plugin from another app: its presets, the owner's own ones, and its own controls
 * in a sheet. The same for an effect on a track or the whole mix (Plugins.tsx) and for the instrument a Keys
 * track plays on (InstrumentControls.tsx). Every change is saved as a new settings file in the song and
 * then named on the plugin, so Undo takes it back.
 */
export function PluginControls({
  songId,
  homeId,
  plugin,
  status,
  storage,
  edit,
  onSheet,
  beforeControls,
  afterControls,
  disabled,
  children,
}: {
  songId: string;
  /** What the engine knows the plugin's place by: a track's id, or `WHOLE_MIX_ID`. */
  homeId: string;
  plugin: TrackPlugin;
  status: PluginStatus;
  storage: Storage | null;
  /** Changes the plugin, given as a list of it alone or with its neighbors. */
  edit: (change: (list: readonly TrackPlugin[]) => TrackPlugin[]) => void;
  /** A button in the sheet was tapped. */
  onSheet: (action: SheetAction) => void;
  /** Waited for before the sheet opens, and called once it has closed or couldn't open. */
  beforeControls?: () => Promise<void>;
  afterControls?: () => void;
  disabled?: boolean;
  /** Buttons after Show its controls. */
  children?: React.ReactNode;
}) {
  const c = useColors();
  // The sheet stays open across renders: its buttons reach what they do now, not what they did then.
  const now = useRef({ onSheet, edit });
  now.current = { onSheet, edit };
  const usable = !!SongAudio && !!storage && status.kind !== 'missing' && status.kind !== 'failed';
  const [details, setDetails] = useState<NativePluginDetails | null>(null);
  const [busy, setBusy] = useState<{ kind: 'controls' } | { kind: 'preset'; name: string } | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  // What the plugin offers, read once it's shown, and again when its settings change.
  useEffect(() => {
    const engine = SongAudio;
    if (!engine || !storage || status.kind === 'missing') return;
    let stopped = false;
    engine
      .pluginDetails(homeId, enginePlugin(songId, plugin, storage))
      .then((d) => {
        if (stopped) return;
        setDetails(d);
        notePluginFailure(homeId, plugin.id, null);
      })
      .catch((e) => !stopped && notePluginFailure(homeId, plugin.id, errorDetail(e)));
    return () => {
      stopped = true;
    };
    // The plugin is asked again only when which one it is or its settings change.
  }, [storage, status.kind, homeId, songId, plugin.id, plugin.state]);

  async function showControls() {
    const engine = SongAudio;
    if (!engine || !storage) return;
    setBusy({ kind: 'controls' });
    setMessage(null);
    try {
      await beforeControls?.();
      const native = enginePlugin(songId, plugin, storage);
      const tapped = engine.addListener('onPluginSheet', (e) => now.current.onSheet(e.action));
      const temp = await engine.showPlugin(homeId, native, plugin.name).finally(() => tapped.remove());
      // Whatever preset it's on now, if the knobs still match one.
      const after = await engine.pluginDetails(homeId, native).catch(() => null);
      const file = await savePluginState(storage, songId, temp, plugin.id);
      now.current.edit((list) => withPluginState(list, plugin.id, file, after?.preset ?? null));
    } catch (e) {
      setMessage(failureText(`Couldn't show ${plugin.name}'s controls.`, e));
    } finally {
      afterControls?.();
      setBusy(null);
    }
  }

  async function pickPreset(name: string) {
    const engine = SongAudio;
    if (!engine || !storage) return;
    setBusy({ kind: 'preset', name });
    setMessage(null);
    try {
      const temp = await engine.setPluginPreset(homeId, enginePlugin(songId, plugin, storage), name);
      const file = await savePluginState(storage, songId, temp, plugin.id);
      now.current.edit((list) => withPluginState(list, plugin.id, file, name));
    } catch (e) {
      setMessage(failureText(`Couldn't switch ${plugin.name} to its ${name} preset.`, e));
    } finally {
      setBusy(null);
    }
  }

  const presets = namedPresets(details?.presets ?? []);
  const off = disabled || busy !== null;
  return (
    <View style={{ gap: space.md }}>
      {usable && !details ? (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm }}>
          <ActivityIndicator size="small" color={c.inkSoft} />
          <Body soft>Opening {plugin.name}</Body>
        </View>
      ) : null}
      {usable && presets.length > 0 ? (
        <View style={{ gap: space.xsm }}>
          <Label>Presets</Label>
          <Chips
            options={presets.map((p) => ({ value: p, title: p }))}
            value={plugin.preset ?? details?.preset ?? null}
            onPick={(p) => void pickPreset(p)}
            label={(p) => `${p} preset`}
            disabled={off}
            busy={busy?.kind === 'preset' ? busy.name : null}
          />
        </View>
      ) : null}
      {usable && details ? <PluginPresets songId={songId} plugin={plugin} storage={storage} own={presets} edit={edit} disabled={off} hasControls={details.hasControls} /> : null}
      {(usable && details?.hasControls !== false) || children ? (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
          {usable && details?.hasControls !== false ? (
            <Button title="Show its controls" icon="slider.horizontal.3" busy={busy?.kind === 'controls'} disabled={off} onPress={() => void showControls()} />
          ) : null}
          {children}
        </View>
      ) : null}
      {usable && details && !details.hasControls ? <Body soft>{presets.length > 0 ? `${plugin.name} has no controls of its own. Pick one of its presets instead.` : `${plugin.name} has no controls or presets to change.`}</Body> : null}
      {message ? <Notice text={message} /> : null}
    </View>
  );
}

/** Why a plugin isn't heard here, in a box with a mark (src/core/plugins.ts `pluginNotice`, src/core/instruments.ts `instrumentNotice`). */
export function PluginNotice({ text }: { text: string }) {
  const c = useColors();
  return (
    <View style={{ flexDirection: 'row', gap: space.smd, padding: space.md, borderRadius: radius.sm, backgroundColor: c.fill }}>
      <Icon name="exclamationmark.triangle" color={c.accent} size={18} fallback="!" />
      <Text style={{ flex: 1, color: c.ink, fontSize: size.callout, lineHeight: 20 }}>{text}</Text>
    </View>
  );
}
