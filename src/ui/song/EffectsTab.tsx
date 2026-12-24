import React from 'react';
import { Text, View } from 'react-native';
import type { Song, Track } from '../../core/types';
import type { Storage } from '../../state/storage';
import type { Change } from '../../state/useSong';
import { Button } from '../kit';
import { MoreMenu } from '../MoreMenu';
import { size, space, useColors } from '../theme';
import { DrawerBar } from './DeskDrawer';
import { EffectRow, useEffectChain } from './EffectChain';
import type { PluginPlayback } from './Plugins';
import { useSoundMenu } from './SoundMenu';

/** A track's effects in the drawer of a wide window (DeskDrawer.tsx): the Sound menu and All off in its top row, and every effect's card side by side under it (EffectChain.tsx). A phone has them in EffectsPanel.tsx. */
export function EffectsTab({ song, track, storage, change, playing, playback, head }: { song: Song; track: Track; storage: Storage | null; change: Change; playing: boolean; playback: PluginPlayback; head: React.ReactNode }) {
  const c = useColors();
  const chain = useEffectChain({ song, track, storage, change, playing, playback });
  const sound = useSoundMenu({ song, track, storage, change });
  return (
    <>
      <DrawerBar
        head={head}
        middle={
          <>
            {sound.menu}
            {chain.steps.length > 1 ? <Text style={{ color: c.inkSoft, fontSize: size.small }}>Played left to right</Text> : null}
          </>
        }
      >
        {chain.allOff ? <Button title={chain.allOff.title} small onPress={chain.allOff.run} /> : null}
        {chain.actions.length > 0 ? <MoreMenu items={chain.actions} label="More for these effects" icon="ellipsis" fallback="⋯" diameter={32} color={c.ink} background={c.fill} /> : null}
      </DrawerBar>
      {sound.form ? <View style={{ paddingHorizontal: space.lg, paddingBottom: space.md }}>{sound.form}</View> : null}
      <EffectRow chain={chain} />
    </>
  );
}
