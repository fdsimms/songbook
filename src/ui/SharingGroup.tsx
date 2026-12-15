import React from 'react';
import { Text, View } from 'react-native';
import { useApp } from '../state/AppState';
import { Group, Row, Segmented, Switch } from './kit';
import { FORMAT_OPTIONS, LOUDNESS_HINT, LOUDNESS_OPTIONS, SOUND_HINT, STEM_SOUND_OPTIONS } from './song/ShareChoices';
import { size, space, useColors } from './theme';

/**
 * Settings' Sharing group: the choices Share keeps per device (src/ui/song/ShareChoices.tsx), and Match
 * loudness from the whole mix's panel, so they can be found and set without opening a song.
 */
export function SharingGroup({ onLayout }: { onLayout?: React.ComponentProps<typeof Group>['onLayout'] }) {
  const c = useColors();
  const { settings, updateSettings } = useApp();
  const inset = { paddingHorizontal: space.lg, paddingVertical: space.md, gap: space.sm };
  const hint = { color: c.inkSoft, fontSize: size.small, lineHeight: size.small * 1.4 };

  return (
    <Group title="Sharing" onLayout={onLayout} footer="The same choices as Share in a song. Changing one here changes it there.">
      <View style={inset}>
        <Text style={{ color: c.ink, fontSize: size.body }}>Mix loudness</Text>
        <Segmented options={LOUDNESS_OPTIONS} value={settings.mixLoudness} onChange={(mixLoudness) => void updateSettings({ mixLoudness })} />
        <Text style={hint}>{LOUDNESS_HINT[settings.mixLoudness]}</Text>
      </View>
      <View style={inset}>
        <Text style={{ color: c.ink, fontSize: size.body }}>Mix file</Text>
        <Segmented options={FORMAT_OPTIONS} value={settings.mixFormat} onChange={(mixFormat) => void updateSettings({ mixFormat })} />
      </View>
      <View style={inset}>
        <Text style={{ color: c.ink, fontSize: size.body }}>Track files</Text>
        <Segmented options={STEM_SOUND_OPTIONS} value={settings.stemSound} onChange={(stemSound) => void updateSettings({ stemSound })} />
        <Text style={hint}>{SOUND_HINT[settings.stemSound]}</Text>
      </View>
      <Row title="Match loudness" subtitle="Plays the Tracks tab at about the volume streaming services play at.">
        <Switch value={settings.matchLoudness} onValueChange={(matchLoudness) => void updateSettings({ matchLoudness })} accessibilityLabel="Match loudness" />
      </Row>
    </Group>
  );
}
