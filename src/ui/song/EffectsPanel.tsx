import React from 'react';
import { Text, View } from 'react-native';
import { effectsOnText } from '../../core/trackPanel';
import type { Song, Track } from '../../core/types';
import type { Storage } from '../../state/storage';
import type { Change } from '../../state/useSong';
import { IconButton, PanelBody } from '../kit';
import { size, space, useColors, weight } from '../theme';
import { EffectGrid, useEffectChain } from './EffectChain';
import type { PluginPlayback } from './Plugins';
import { useSoundMenu } from './SoundMenu';

/**
 * A track's effects as a panel of their own, under the timeline on a phone: what's on, the Sound menu, and every
 * effect as a card with its main knob (EffectChain.tsx). Back goes to the track's other settings (TrackPanel.tsx). A
 * wide window has them in its drawer instead (EffectsTab.tsx).
 */
export function EffectsPanel({ song, track, storage, change, playing, playback, onBack, onDone, scopeSwitch }: { song: Song; track: Track; storage: Storage | null; change: Change; playing: boolean; playback: PluginPlayback; onBack: () => void; onDone: () => void; /** Set when a clip on this track is selected (ClipTrackScope.tsx). */ scopeSwitch?: React.ReactNode }) {
  const c = useColors();
  const chain = useEffectChain({ song, track, storage, change, playing, playback });
  const sound = useSoundMenu({ song, track, storage, change });
  return (
    <PanelBody>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm }}>
        <IconButton icon="chevron.left" label={`${track.name} settings`} color={c.ink} background={c.fill} diameter={36} fallback="‹" onPress={onBack} />
        <View style={{ flex: 1 }}>
          <Text numberOfLines={1} accessibilityRole="header" style={{ color: c.ink, fontSize: size.lead, fontWeight: weight.semibold }}>Effects</Text>
          <Text numberOfLines={1} style={{ color: c.inkSoft, fontSize: size.caption }}>{effectsOnText(track)}</Text>
        </View>
        {sound.menu}
        <IconButton icon="xmark" label="Close" color={c.ink} background={c.fill} diameter={36} fallback="×" onPress={onDone} />
      </View>
      {scopeSwitch}
      {sound.form}
      <EffectGrid chain={chain} />
    </PanelBody>
  );
}
