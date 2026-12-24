import React from 'react';
import { ScrollView, View } from 'react-native';
import { pluginNotice, pluginStatus, withPluginOn, withPluginRemoved, type PluginInfo } from '../../core/plugins';
import type { Song, TrackPlugin } from '../../core/types';
import { deviceName, usePluginFailure } from '../../state/plugins';
import type { Storage } from '../../state/storage';
import { Button } from '../kit';
import { radius, space, useColors } from '../theme';
import { CardFrame, CardPill, type CardPlace } from './EffectCardParts';
import { CardNote } from './EqCard';
import { PluginControls, PluginNotice } from './PluginControls';
import type { PluginHome, PluginPlayback } from './Plugins';

/** What a plugin's card says it's set to. */
const settingOf = (plugin: TrackPlugin) => (plugin.preset ? `${plugin.preset} preset` : 'Its own settings');

/**
 * An effect plugin's card among a track's effects (EffectChain.tsx) or the whole mix's (src/core/plugins.ts): its
 * switch, what it's set to and, opened, its presets, its own controls and Remove. A plugin this device doesn't have
 * says so and keeps its settings.
 */
export function PluginCard({ song, home, plugin, installed, storage, place, playback }: { song: Song; home: PluginHome; plugin: TrackPlugin; /** What this device has installed, read once for the whole list (`useInstalledPlugins`). */ installed: PluginInfo[] | null; storage: Storage | null; place: CardPlace; playback: PluginPlayback }) {
  const c = useColors();
  const failure = usePluginFailure(home.id, plugin.id);
  const status = pluginStatus(plugin, installed, failure, false);
  const notice = pluginNotice(plugin, status, home.name, deviceName());
  const edit = home.edit;
  // Its buttons and presets are the page's, so they're on a piece of it rather than on the track's color.
  const settings = (
    <View style={{ gap: space.md, padding: space.md, borderRadius: radius.md, backgroundColor: c.surface }}>
      {notice ? <PluginNotice text={notice} /> : null}
      <PluginControls
        songId={song.id}
        homeId={home.id}
        plugin={plugin}
        status={status}
        storage={storage}
        edit={edit}
        onSheet={(action) => {
          if (action === 'on' || action === 'off') edit((list) => withPluginOn(list, plugin.id, action === 'on'));
          else if (action === 'play') playback.play();
          else playback.stop();
        }}
      >
        <Button title="Remove" kind="danger" onPress={() => edit((list) => withPluginRemoved(list, plugin.id))} />
      </PluginControls>
    </View>
  );
  return (
    <CardFrame title={plugin.name} detail={plugin.maker ? `Plugin by ${plugin.maker}` : 'Plugin'} on={plugin.on} onToggle={(on) => edit((list) => withPluginOn(list, plugin.id, on))} {...place} summary={plugin.on ? settingOf(plugin) : 'Off'}>
      {!place.open ? (
        <View style={{ flex: 1, gap: space.sm, justifyContent: 'flex-end' }}>
          <CardNote text={notice ?? settingOf(plugin)} />
          {place.onOpen ? (
            <View style={{ alignSelf: 'flex-start' }}>
              <CardPill title="Settings" label={`${plugin.name} settings`} onPress={place.onOpen} />
            </View>
          ) : null}
        </View>
      ) : place.shape === 'strip' ? (
        <>
          <ScrollView style={{ flex: 1, borderRadius: radius.md }}>{settings}</ScrollView>
          {place.onOpen ? (
            <View style={{ alignSelf: 'flex-start' }}>
              <CardPill title="Done" onPress={place.onOpen} />
            </View>
          ) : null}
        </>
      ) : (
        settings
      )}
    </CardFrame>
  );
}
