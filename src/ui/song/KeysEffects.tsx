import React from 'react';
import { View } from 'react-native';
import type { Song, Track } from '../../core/types';
import type { Storage } from '../../state/storage';
import type { Change } from '../../state/useSong';
import { useTextScale } from '../AppFont';
import { WIDE_SCALE } from '../../core/layout';
import { Button } from '../kit';
import { space } from '../theme';
import { EffectGrid, EffectRow, useEffectChain } from './EffectChain';
import type { PluginPlayback } from './Plugins';
import { KnobScrollView } from './ScrollHold';

/** How tall the drawer's row of cards is over the keys, at the size a wide window draws at. It gives some up in a short window. */
const ROW_H = 210;

/** Shows and hides the cards. Without `words` it's the picture alone, for a narrow phone. */
export function EffectsButton({ on, words, onPress }: { on: boolean; words: boolean; onPress: () => void }) {
  return <Button title={words ? 'Effects' : undefined} icon="slider.horizontal.3" small on={on} accessibilityLabel="Effects" onPress={onPress} />;
}

type Props = { song: Song; track: Track; storage: Storage | null; change: Change; /** Whether the song is playing, for the EQ's spectrum. */ playing: boolean; playback: PluginPlayback };

/**
 * A Keys track's effects over its keyboard (the notes' Play view), so they're heard as they're changed: the same cards
 * as the track's effects panel (EffectChain.tsx). `row` puts them side by side, as the drawer of a wide window has them.
 */
export function KeysEffects({ row, ...props }: Props & { row?: boolean }) {
  const chain = useEffectChain(props);
  const scale = Math.max(1, useTextScale() / WIDE_SCALE);
  if (row) {
    return (
      // Where the window is too short for a whole card, the row scrolls up and down rather than cutting it off.
      <KnobScrollView alwaysBounceVertical={false} style={{ flexGrow: 0, flexShrink: 1, flexBasis: Math.round(ROW_H * scale) }}>
        <View style={{ height: Math.round(ROW_H * scale) }}>
          <EffectRow chain={chain} />
        </View>
      </KnobScrollView>
    );
  }
  return (
    // Keyed so it starts from the top again when a list closes, where the card just added is.
    <KnobScrollView key={chain.list ? 'list' : 'cards'} style={{ flex: 3 }} contentContainerStyle={{ paddingHorizontal: space.lg, paddingBottom: space.sm }}>
      <EffectGrid chain={chain} />
    </KnobScrollView>
  );
}
