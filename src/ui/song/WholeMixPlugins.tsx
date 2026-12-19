import React, { useState } from 'react';
import { View } from 'react-native';
import { pluginsOf } from '../../core/plugins';
import { WHOLE_MIX_ID } from '../../core/plugins';
import type { Song } from '../../core/types';
import { wholeMixOf } from '../../core/wholeMix';
import { useInstalledPlugins } from '../../state/plugins';
import type { Storage } from '../../state/storage';
import type { Change } from '../../state/useSong';
import { Body, Button } from '../kit';
import { space, useColors } from '../theme';
import { SubLabel } from './EffectParts';
import { FindPlugins } from './FindPlugins';
import { addPlugin, PluginChoices, PluginRow, useWholeMixPluginEdit, type PluginPlayback } from './Plugins';

/**
 * The whole mix's plugins (src/core/wholeMix.ts), at the bottom of its panel: effect plugins from other
 * apps that every track goes through, after the effects above them, in the order they were added. A
 * plugin's own row is the track's (`PluginRow`); only where they're added from differs.
 */
export function WholeMixPlugins({ song, storage, change, playback }: { song: Song; storage: Storage | null; change: Change; playback: PluginPlayback }) {
  const c = useColors();
  const installed = useInstalledPlugins();
  const edit = useWholeMixPluginEdit(change);
  const [adding, setAdding] = useState(false);
  const [finding, setFinding] = useState(false);
  const [open, setOpen] = useState<string | null>(null);
  const plugins = pluginsOf(wholeMixOf(song));
  const home = { id: WHOLE_MIX_ID, name: 'the whole mix', edit };
  return (
    <View style={{ gap: space.md, paddingTop: space.sm, borderTopWidth: 1, borderTopColor: c.border }}>
      <SubLabel>Plugins</SubLabel>
      <Body soft>Effects from other apps. They play after the effects above, in the order they were added. Share mix sets the loudness after them, and stems leave them out.</Body>
      {plugins.map((p) => (
        <PluginRow
          key={p.id}
          song={song}
          home={home}
          plugin={p}
          installed={installed}
          storage={storage}
          row={{ summary: !p.on ? 'Off' : p.preset ? `${p.preset} preset` : 'Its own settings', open: open === p.id, onOpen: (o) => setOpen(o ? p.id : null) }}
          playback={playback}
        />
      ))}
      {finding ? (
        <FindPlugins installed={installed} onDone={() => setFinding(false)} />
      ) : adding ? (
        <View style={{ gap: space.sm }}>
          <PluginChoices
            installed={installed}
            onFind={() => setFinding(true)}
            onPick={(info) => {
              setOpen(addPlugin(edit, info));
              setAdding(false);
            }}
          />
          <Button title="Cancel" kind="ghost" onPress={() => setAdding(false)} style={{ alignSelf: 'flex-start' }} />
        </View>
      ) : (
        <Button title="Add a plugin" icon="plus" small onPress={() => setAdding(true)} style={{ alignSelf: 'flex-start' }} />
      )}
    </View>
  );
}
