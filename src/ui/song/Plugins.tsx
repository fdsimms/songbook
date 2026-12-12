import React, { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, Text, View } from 'react-native';
import { SongAudio, type NativePluginDetails } from '../../../modules/song-audio';
import { errorDetail, failureText } from '../../core/failure';
import { newId } from '../../core/id';
import {
  pluginChoices,
  pluginNotice,
  pluginStatus,
  pluginsHint,
  pluginsOf,
  withPluginAdded,
  withPluginMoved,
  withPluginOn,
  withPluginRemoved,
  withPluginState,
  type PluginInfo,
} from '../../core/plugins';
import { editTrack } from '../../core/song';
import type { Song, Track, TrackPlugin } from '../../core/types';
import { deviceName, enginePlugin, notePluginFailure, pluginsUnavailable, savePluginState, useInstalledPlugins, usePluginFailure } from '../../state/plugins';
import type { Storage } from '../../state/storage';
import type { Change } from '../../state/useSong';
import { Body, Button, Chips, Icon, IconButton, Switch } from '../kit';
import { radius, size, space, useColors, weight } from '../theme';

/**
 * A track's effect plugins, among its effects on Layers (src/core/plugins.ts): the ones on it in the order
 * they play, each with its own switch and, opened, its presets, its own controls, its place in the order
 * and Remove; and Add a plugin, which lists what's installed. A plugin this device doesn't have says so
 * and keeps its settings.
 */
/** Starting and stopping the song from a plugin's controls sheet, so a change can be heard as it's made. */
export interface PluginPlayback {
  play(): void;
  stop(): void;
}

export function TrackPlugins({
  song,
  track,
  storage,
  change,
  playback,
}: {
  song: Song;
  track: Track;
  storage: Storage | null;
  change: Change;
  playback: PluginPlayback;
}) {
  const c = useColors();
  const plugins = pluginsOf(track);
  const installed = useInstalledPlugins();
  const unavailable = pluginsUnavailable();
  const [picking, setPicking] = useState(false);
  const [openId, setOpenId] = useState<string | null>(null);

  // Applied to the track as it is when it runs, so a change made after an await isn't lost to an older copy.
  const editPlugins = (fn: (list: TrackPlugin[]) => TrackPlugin[]) =>
    change((s) => {
      const t = s.tracks.find((x) => x.id === track.id);
      return t ? editTrack(s, t.id, { plugins: fn(pluginsOf(t)) }, new Date()) : s;
    });

  function add(info: PluginInfo) {
    const id = newId();
    editPlugins((list) => withPluginAdded(list, info, id));
    setPicking(false);
    setOpenId(id);
  }

  return (
    <View style={{ gap: space.sm + 2, paddingTop: space.sm, borderTopWidth: 1, borderTopColor: c.border }}>
      <View style={{ gap: 2 }}>
        <Text style={{ color: c.ink, fontSize: size.body, fontWeight: weight.semibold }}>Plugins</Text>
        {plugins.length > 1 ? <Body soft>Played in this order, top to bottom.</Body> : null}
      </View>
      {plugins.map((p, i) => (
        <PluginCard
          key={p.id}
          song={song}
          track={track}
          plugin={p}
          number={i + 1}
          first={i === 0}
          last={i === plugins.length - 1}
          installed={installed}
          storage={storage}
          open={openId === p.id}
          onOpen={(open) => setOpenId(open ? p.id : null)}
          editPlugins={editPlugins}
          playback={playback}
        />
      ))}
      {unavailable ? null : picking ? (
        <PluginPicker installed={installed} onPick={add} onCancel={() => setPicking(false)} />
      ) : (
        <Button title="Add a plugin" icon="plus" onPress={() => setPicking(true)} style={{ alignSelf: 'flex-start' }} />
      )}
      <Body soft>{pluginsHint(track.name)}</Body>
      {unavailable ? <Body soft>{unavailable}</Body> : null}
    </View>
  );
}

function PluginPicker({ installed, onPick, onCancel }: { installed: PluginInfo[] | null; onPick: (p: PluginInfo) => void; onCancel: () => void }) {
  const c = useColors();
  const choices = installed ? pluginChoices(installed) : null;
  return (
    <View style={{ gap: space.sm }}>
      <Text style={{ color: c.inkSoft, fontSize: size.small, fontWeight: weight.medium }}>Pick a plugin</Text>
      {!choices ? (
        <ActivityIndicator color={c.inkSoft} style={{ alignSelf: 'flex-start' }} />
      ) : choices.length === 0 ? (
        <Body soft>No effect plugins are installed. Amp sims and other effects from the App Store that work in GarageBand show up here.</Body>
      ) : (
        <>
          <View style={{ borderWidth: 1, borderColor: c.border, borderRadius: radius.md, overflow: 'hidden', backgroundColor: c.bg }}>
            {choices.map((p, i) => (
              <Pressable
                key={`${p.type}|${p.subtype}|${p.manufacturer}`}
                accessibilityRole="button"
                accessibilityLabel={`Add ${p.name}${p.maker ? `, by ${p.maker}` : ''}`}
                onPress={() => onPick(p)}
                style={({ pressed }) => ({
                  minHeight: 56,
                  paddingVertical: space.sm,
                  paddingHorizontal: space.md + 2,
                  flexDirection: 'row',
                  alignItems: 'center',
                  gap: space.sm + 2,
                  borderBottomWidth: i < choices.length - 1 ? 1 : 0,
                  borderBottomColor: c.border,
                  opacity: pressed ? 0.6 : 1,
                })}
              >
                <View style={{ flex: 1, gap: 2 }}>
                  <Text style={{ color: c.ink, fontSize: size.body }}>{p.name}</Text>
                  {p.maker ? <Text style={{ color: c.inkSoft, fontSize: size.tiny + 1 }}>{p.maker}</Text> : null}
                </View>
                <Icon name="plus" color={c.song} size={18} fallback="+" />
              </Pressable>
            ))}
          </View>
          <Body soft>
            Effects you've installed from the App Store that also work in other apps, like GarageBand, are listed here. An amp sim makes a guitar plugged into an interface sound like
            it's played through an amp.
          </Body>
        </>
      )}
      <Button title="Cancel" kind="ghost" onPress={onCancel} style={{ alignSelf: 'flex-start' }} />
    </View>
  );
}

function PluginCard({
  song,
  track,
  plugin,
  number,
  first,
  last,
  installed,
  storage,
  open,
  onOpen,
  editPlugins,
  playback,
}: {
  song: Song;
  track: Track;
  plugin: TrackPlugin;
  number: number;
  first: boolean;
  last: boolean;
  installed: PluginInfo[] | null;
  storage: Storage | null;
  open: boolean;
  onOpen: (open: boolean) => void;
  editPlugins: (fn: (list: TrackPlugin[]) => TrackPlugin[]) => void;
  playback: PluginPlayback;
}) {
  const c = useColors();
  // The sheet stays open across renders: its button reaches the playback as it is now, not as it was.
  const playbackNow = useRef(playback);
  playbackNow.current = playback;
  const failure = usePluginFailure(track.id, plugin.id);
  const status = pluginStatus(plugin, installed, failure, false);
  const notice = pluginNotice(plugin, status, track.name, deviceName());
  const usable = !!SongAudio && !!storage && status.kind !== 'missing' && status.kind !== 'failed';
  const [details, setDetails] = useState<NativePluginDetails | null>(null);
  const [busy, setBusy] = useState<'controls' | 'preset' | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  // What the plugin offers, read once it's opened, and again when its settings change.
  useEffect(() => {
    const engine = SongAudio;
    if (!open || !engine || !storage || status.kind === 'missing') return;
    let stopped = false;
    engine
      .pluginDetails(track.id, enginePlugin(song.id, plugin, storage))
      .then((d) => {
        if (stopped) return;
        setDetails(d);
        notePluginFailure(track.id, plugin.id, null);
      })
      .catch((e) => !stopped && notePluginFailure(track.id, plugin.id, errorDetail(e)));
    return () => {
      stopped = true;
    };
    // The plugin is asked again only when which one it is or its settings change.
  }, [open, storage, status.kind, track.id, song.id, plugin.id, plugin.state]);

  async function showControls() {
    const engine = SongAudio;
    if (!engine || !storage) return;
    setBusy('controls');
    setMessage(null);
    try {
      const native = enginePlugin(song.id, plugin, storage);
      const tapped = engine.addListener('onPluginSheet', (e) => (e.action === 'play' ? playbackNow.current.play() : playbackNow.current.stop()));
      const temp = await engine.showPlugin(track.id, native, plugin.name).finally(() => tapped.remove());
      // Whatever preset it's on now, if the knobs still match one.
      const after = await engine.pluginDetails(track.id, native).catch(() => null);
      const file = await savePluginState(storage, song.id, temp, plugin.id);
      editPlugins((list) => withPluginState(list, plugin.id, file, after?.preset ?? null));
    } catch (e) {
      setMessage(failureText(`Couldn't show ${plugin.name}'s controls.`, e));
    } finally {
      setBusy(null);
    }
  }

  async function pickPreset(name: string) {
    const engine = SongAudio;
    if (!engine || !storage) return;
    setBusy('preset');
    setMessage(null);
    try {
      const temp = await engine.setPluginPreset(track.id, enginePlugin(song.id, plugin, storage), name);
      const file = await savePluginState(storage, song.id, temp, plugin.id);
      editPlugins((list) => withPluginState(list, plugin.id, file, name));
    } catch (e) {
      setMessage(failureText(`Couldn't switch ${plugin.name} to its ${name} preset.`, e));
    } finally {
      setBusy(null);
    }
  }

  const presets = details?.presets ?? [];
  return (
    <View style={{ borderWidth: 1, borderColor: c.border, borderRadius: radius.md, backgroundColor: c.bg, paddingVertical: space.sm + 2, paddingHorizontal: space.md, gap: space.md }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.md }}>
        <Pressable
          accessibilityRole="button"
          accessibilityState={{ expanded: open }}
          accessibilityLabel={`${plugin.name}${plugin.maker ? `, by ${plugin.maker}` : ''}, number ${number}`}
          onPress={() => onOpen(!open)}
          style={{ flex: 1, minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: space.sm + 2 }}
        >
          <View style={{ width: 24, height: 24, borderRadius: radius.pill, backgroundColor: c.fill, alignItems: 'center', justifyContent: 'center' }}>
            <Text style={{ color: c.inkSoft, fontSize: size.tiny + 1, fontWeight: weight.semibold }}>{number}</Text>
          </View>
          <View style={{ flex: 1, gap: 2 }}>
            <Text style={{ color: c.ink, fontSize: size.body, fontWeight: weight.semibold }}>{plugin.name}</Text>
            {plugin.maker ? <Text style={{ color: c.inkSoft, fontSize: size.tiny + 1 }}>{plugin.maker}</Text> : null}
          </View>
          <Icon name={open ? 'chevron.up' : 'chevron.down'} color={c.inkFaint} size={13} fallback={open ? '▴' : '▾'} />
        </Pressable>
        <Switch value={plugin.on} onValueChange={(on) => editPlugins((list) => withPluginOn(list, plugin.id, on))} accessibilityLabel={`${plugin.name} on`} />
      </View>
      {notice ? (
        <View style={{ flexDirection: 'row', gap: space.sm + 2, padding: space.md, borderRadius: radius.sm + 2, backgroundColor: c.fill }}>
          <Icon name="exclamationmark.triangle" color={c.song} size={18} fallback="!" />
          <Text style={{ flex: 1, color: c.ink, fontSize: size.small + 1, lineHeight: 20 }}>{notice}</Text>
        </View>
      ) : null}
      {open ? (
        <View style={{ gap: space.md }}>
          {usable && !details ? (
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm }}>
              <ActivityIndicator size="small" color={c.inkSoft} />
              <Body soft>Opening {plugin.name}</Body>
            </View>
          ) : null}
          {usable && presets.length > 0 ? (
            <View style={{ gap: space.xs + 2 }}>
              <Text style={{ color: c.inkSoft, fontSize: size.small, fontWeight: weight.medium }}>Presets</Text>
              <Chips
                options={presets.map((p) => ({ value: p, title: p }))}
                value={plugin.preset ?? details?.preset ?? null}
                onPick={(p) => void pickPreset(p)}
                label={(p) => `${p} preset`}
                disabled={busy !== null}
              />
            </View>
          ) : null}
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
            {usable && details?.hasControls !== false ? (
              <Button title="Show its controls" icon="slider.horizontal.3" busy={busy === 'controls'} disabled={busy !== null} onPress={() => void showControls()} />
            ) : null}
            <IconButton
              icon="chevron.up"
              label={`Move ${plugin.name} earlier`}
              background={c.fill}
              disabled={first}
              onPress={() => editPlugins((list) => withPluginMoved(list, plugin.id, -1))}
              fallback="▴"
            />
            <IconButton
              icon="chevron.down"
              label={`Move ${plugin.name} later`}
              background={c.fill}
              disabled={last}
              onPress={() => editPlugins((list) => withPluginMoved(list, plugin.id, 1))}
              fallback="▾"
            />
            <Button title="Remove" kind="danger" onPress={() => editPlugins((list) => withPluginRemoved(list, plugin.id))} />
          </View>
          {usable && details && !details.hasControls ? <Body soft>{plugin.name} has no controls of its own. Pick one of its presets instead.</Body> : null}
          {message ? <Body soft>{message}</Body> : null}
        </View>
      ) : null}
    </View>
  );
}
