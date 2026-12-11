import React from 'react';
import { View } from 'react-native';
import type { Album } from '../../core/types';
import { Body } from '../kit';
import { space } from '../theme';
import { CoverArt } from './CoverArt';

/** The web preview keeps songs in memory, with nowhere to put a picture: cover art is chosen on the iPhone or the Mac. */
export function CoverEditor({ album }: { album: Album; change(fn: (a: Album) => Album): void; flush(): Promise<void> }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.lg }}>
      <CoverArt file={album.cover} side={120} />
      <Body soft style={{ flex: 1 }}>
        Cover art is chosen on the iPhone or the Mac.
      </Body>
    </View>
  );
}
