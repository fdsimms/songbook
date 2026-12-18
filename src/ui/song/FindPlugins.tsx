import React, { useState } from 'react';
import { Alert, Linking, Text, View } from 'react-native';
import { FIND_PLUGIN_KINDS, appStoreUrl, findPluginsOf, isInstalled, type FindPlugin, type FindPluginKind } from '../../core/findPlugins';
import { failureText } from '../../core/failure';
import type { PluginInfo } from '../../core/plugins';
import { useApp } from '../../state/AppState';
import { Body, Button, Chips, Notice } from '../kit';
import { radius, size, space, useColors } from '../theme';
import { SubLabel } from './EffectParts';

/**
 * Find plugins, in a track's panel under Add an effect: a short list of effect apps that work as
 * plugins (src/core/findPlugins.ts), each opening its App Store page. Opening one connects to Apple, so
 * the first View asks, and the switch in Settings turns it off again. The list itself reaches nothing.
 */
export function FindPlugins({ installed, onDone }: { installed: PluginInfo[] | null; onDone: () => void }) {
  const c = useColors();
  const { settings, updateSettings } = useApp();
  const [kind, setKind] = useState<FindPluginKind | null>(null);
  const [note, setNote] = useState<string | null>(null);

  function open(entry: FindPlugin) {
    setNote(null);
    Linking.openURL(appStoreUrl(entry)).catch((e) => setNote(failureText(`Couldn't open ${entry.name} in the App Store.`, e)));
  }

  function view(entry: FindPlugin) {
    if (settings.findPlugins) return open(entry);
    Alert.alert('Open App Store pages?', "Tapping View shows an app's page in the App Store, which connects to Apple. You can turn this off in Settings.", [
      { text: 'Not now', style: 'cancel' },
      {
        text: 'Turn on',
        onPress: () => {
          void updateSettings({ findPlugins: true });
          open(entry);
        },
      },
    ]);
  }

  const entries = findPluginsOf(kind);
  return (
    <View style={{ gap: space.sm, paddingTop: space.sm, borderTopWidth: 1, borderTopColor: c.border }}>
      <SubLabel>Find plugins</SubLabel>
      <Body soft>Effects from the App Store that also work in other apps, like GarageBand. Install one, then add it to a track here.</Body>
      <Chips
        options={[{ value: 'all' as const, title: 'All' }, ...FIND_PLUGIN_KINDS.map((k) => ({ value: k.kind, title: k.title }))]}
        value={kind ?? 'all'}
        onPick={(k) => setKind(k === 'all' ? null : k)}
        label={(title) => `Show ${title}`}
        wrap
      />
      <View style={{ borderWidth: 1, borderColor: c.border, borderRadius: radius.md, overflow: 'hidden', backgroundColor: c.bg }}>
        {entries.map((p, i) => (
          <View
            key={p.appStoreId}
            style={{ minHeight: 76, paddingVertical: space.sm, paddingHorizontal: space.md, flexDirection: 'row', alignItems: 'center', gap: space.md, borderBottomWidth: i < entries.length - 1 ? 1 : 0, borderBottomColor: c.border }}
          >
            <View style={{ flex: 1, gap: space.xxs }}>
              <Text style={{ color: c.ink, fontSize: size.body }}>{p.name}</Text>
              <Text style={{ color: c.inkSoft, fontSize: size.small }}>{p.maker}</Text>
              <Text style={{ color: c.inkSoft, fontSize: size.small }}>{p.does}</Text>
            </View>
            {isInstalled(p, installed) ? (
              <Text style={{ color: c.inkSoft, fontSize: size.small }}>Installed</Text>
            ) : (
              <Button title="View" small accessibilityLabel={`View ${p.name} in the App Store`} onPress={() => view(p)} />
            )}
          </View>
        ))}
      </View>
      {note ? <Notice text={note} /> : null}
      <Text style={{ color: c.inkSoft, fontSize: size.small }}>View opens the app's App Store page. Tinpan doesn't install anything itself.</Text>
      <Button title="Done" kind="ghost" onPress={onDone} style={{ alignSelf: 'flex-start' }} />
    </View>
  );
}
