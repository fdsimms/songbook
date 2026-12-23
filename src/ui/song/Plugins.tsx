import React from 'react';
import { ActivityIndicator, Pressable, Text, View } from 'react-native';
import { newId } from '../../core/id';
import {
  noPluginsNotice,
  pluginChoices,
  pluginNotice,
  pluginStatus,
  pluginsOf,
  withPluginAdded,
  withPluginOn,
  withPluginRemoved,
  type PluginInfo,
} from '../../core/plugins';
import { editSong, editTrack } from '../../core/song';
import { wholeMixOf } from '../../core/wholeMix';
import type { Section, Song, Track, TrackPlugin } from '../../core/types';
import { deviceName, pluginsUnavailable, useInstalledPluginsFailure, usePluginFailure } from '../../state/plugins';
import type { Storage } from '../../state/storage';
import type { Change } from '../../state/useSong';
import { Body, Button, Icon } from '../kit';
import { PluginControls, PluginNotice } from './PluginControls';
import { HelpLabel, ListRow, SubLabel, type EffectRow } from './EffectParts';
import { dim, radius, size, space, useColors, weight } from '../theme';

/** Starting and stopping the song from a plugin's controls sheet, so a change can be heard as it's made. */
export interface PluginPlayback {
  /** Plays the song from the playhead, or from `from` seconds (the Notes editor plays from a note). */
  play(from?: number): void;
  /** Plays `section` round and round, with only `alone`'s track heard when given (the Notes editor's note loop). */
  loop(section: Section, alone: string | null): void;
  stop(): void;
  /** The stretch going round while the song loops, and the track heard on its own; null when it isn't looping. */
  looping: { section: Section; alone: string | null } | null;
  /** Where the song is playing, in song time; null when it isn't. */
  at: number | null;
}

/**
 * Changes a track's plugins, applied to the track as it is when the change runs, so a change made after
 * an await isn't lost to an older copy.
 */
export function usePluginEdit(track: Track, change: Change): PluginEdit {
  return (fn) =>
    change((s) => {
      const t = s.tracks.find((x) => x.id === track.id);
      return t ? editTrack(s, t.id, { plugins: fn(pluginsOf(t)) }, new Date()) : s;
    });
}

/**
 * Changes the whole mix's plugins (src/core/wholeMix.ts), applied to the song as it is when the change runs,
 * as `usePluginEdit` does for a track.
 */
export function useWholeMixPluginEdit(change: Change): PluginEdit {
  return (fn) =>
    change((s) => {
      const now = wholeMixOf(s);
      return editSong(s, { wholeMix: { ...now, plugins: fn(pluginsOf(now)) } }, new Date());
    });
}

/** What changes a list of plugins: a track's (`usePluginEdit`) or the whole mix's (`useWholeMixPluginEdit`). */
export type PluginEdit = (fn: (list: TrackPlugin[]) => TrackPlugin[]) => void;

/**
 * Where a plugin sits, for its row: `id` is what the engine knows the list by (a track's id, or
 * `WHOLE_MIX_ID`), `name` is what its notices call it ("Vocal", "the whole mix"), and `edit` changes the list.
 */
export interface PluginHome {
  id: string;
  name: string;
  edit: PluginEdit;
}

/** Adds `info` to the track, and gives the id it's added under, for opening its row. */
export function addPlugin(edit: PluginEdit, info: PluginInfo): string {
  const id = newId();
  edit((list) => withPluginAdded(list, info, id));
  return id;
}

/**
 * The plugins installed on this device, to add one to a track, under Add an effect (EffectStrip.tsx). A
 * plugin this device can't use says why instead.
 */
export function PluginChoices({ installed, onPick, onFind }: { installed: PluginInfo[] | null; onPick: (p: PluginInfo) => void; onFind: () => void }) {
  const unavailable = pluginsUnavailable();
  if (unavailable) return <Body soft>{unavailable}</Body>;
  return <PluginPicker installed={installed} onPick={onPick} onFind={onFind} />;
}

function PluginPicker({ installed, onPick, onFind }: { installed: PluginInfo[] | null; onPick: (p: PluginInfo) => void; onFind: () => void }) {
  const c = useColors();
  const choices = installed ? pluginChoices(installed) : null;
  const lookupFailure = useInstalledPluginsFailure();
  return (
    <View style={{ gap: space.sm }}>
      {!choices ? (
        <ActivityIndicator color={c.inkSoft} style={{ alignSelf: 'flex-start' }} />
      ) : choices.length === 0 ? (
        <Body soft>{lookupFailure ?? noPluginsNotice(installed ?? [])}</Body>
      ) : (
        <>
          <HelpLabel
            name="Effect plugins"
            text="Effects you've installed from the App Store that also work in other apps, like GarageBand, are listed here. An amp sim makes a guitar plugged into an interface sound like it's played through an amp."
          >
            <SubLabel>Effect plugins</SubLabel>
          </HelpLabel>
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
                  paddingHorizontal: space.md,
                  flexDirection: 'row',
                  alignItems: 'center',
                  gap: space.smd,
                  borderBottomWidth: i < choices.length - 1 ? 1 : 0,
                  borderBottomColor: c.border,
                  opacity: pressed ? dim.pressed : 1,
                })}
              >
                <View style={{ flex: 1, gap: space.xxs }}>
                  <Text style={{ color: c.ink, fontSize: size.body }}>{p.name}</Text>
                  {p.maker ? <Text style={{ color: c.inkSoft, fontSize: size.caption }}>{p.maker}</Text> : null}
                </View>
                <Icon name="plus" color={c.song} size={18} fallback="+" />
              </Pressable>
            ))}
          </View>
        </>
      )}
      {choices ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Find plugins"
          onPress={onFind}
          style={({ pressed }) => ({
            minHeight: 56,
            paddingVertical: space.sm,
            paddingHorizontal: space.md,
            flexDirection: 'row',
            alignItems: 'center',
            gap: space.smd,
            borderWidth: 1,
            borderColor: c.border,
            borderRadius: radius.md,
            backgroundColor: c.surface,
            opacity: pressed ? dim.pressed : 1,
          })}
        >
          <Icon name="magnifyingglass" color={c.song} size={18} fallback="?" />
          <View style={{ flex: 1, gap: space.xxs }}>
            <Text style={{ color: c.ink, fontSize: size.body, fontWeight: weight.semibold }}>Find plugins</Text>
            <Text style={{ color: c.inkSoft, fontSize: size.small }}>Browse effects in the App Store</Text>
          </View>
          <Icon name="chevron.right" color={c.inkSoft} size={16} fallback="›" />
        </Pressable>
      ) : null}
    </View>
  );
}

/**
 * One effect plugin among a track's effects on Layers, or the whole mix's plugins (src/core/plugins.ts): its line in the list, with
 * its own switch and, opened, its presets, its own controls and Remove. A plugin this device doesn't
 * have says so and keeps its settings.
 */
export function PluginRow({
  song,
  home,
  plugin,
  installed,
  storage,
  row,
  playback,
}: {
  song: Song;
  home: PluginHome;
  plugin: TrackPlugin;
  /** What this device has installed, read once for the whole list (`useInstalledPlugins`). */
  installed: PluginInfo[] | null;
  storage: Storage | null;
  /** Its place in the list, and whether it's open (EffectStrip.tsx). */
  row: EffectRow;
  playback: PluginPlayback;
}) {
  const editPlugins = home.edit;
  const open = row.open;
  const failure = usePluginFailure(home.id, plugin.id);
  const status = pluginStatus(plugin, installed, failure, false);
  const notice = pluginNotice(plugin, status, home.name, deviceName());
  const c = useColors();
  return (
    <View style={{ gap: space.md, paddingTop: space.sm, borderTopWidth: 1, borderTopColor: c.border }}>
      <ListRow title={plugin.name} detail={plugin.maker ? `Plugin by ${plugin.maker}` : 'Plugin'} on={plugin.on} onToggle={(on) => editPlugins((list) => withPluginOn(list, plugin.id, on))} row={row} />
      {notice ? <PluginNotice text={notice} /> : null}
      {open ? (
        <PluginControls
          songId={song.id}
          homeId={home.id}
          plugin={plugin}
          status={status}
          storage={storage}
          edit={editPlugins}
          onSheet={(action) => {
            if (action === 'on' || action === 'off') editPlugins((list) => withPluginOn(list, plugin.id, action === 'on'));
            else if (action === 'play') playback.play();
            else playback.stop();
          }}
        >
          <Button title="Remove" kind="danger" onPress={() => editPlugins((list) => withPluginRemoved(list, plugin.id))} />
        </PluginControls>
      ) : null}
    </View>
  );
}
