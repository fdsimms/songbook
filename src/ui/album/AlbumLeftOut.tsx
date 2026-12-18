import React from 'react';
import { Text, View } from 'react-native';
import { albumLeftOut } from '../../core/muteSolo';
import type { Song } from '../../core/types';
import { Body } from '../kit';
import { size, space, useColors, weight } from '../theme';

/**
 * On Share album: the songs whose files mute or solo leave a track out of, each named with what's left
 * out (src/core/muteSolo.ts `albumLeftOut`), since every song is mixed as it plays now. Nothing when none is.
 */
export function AlbumLeftOut({ songs }: { songs: Song[] }) {
  const c = useColors();
  const out = albumLeftOut(songs);
  if (out.length === 0) return null;
  return (
    <View style={{ gap: space.sm }}>
      <Body soft style={{ fontSize: size.small }}>
        Each song is mixed as it plays now, with its mute and solo.
      </Body>
      {out.map((s) => (
        <View key={s.id} style={{ gap: space.xxs }}>
          <Text style={{ color: c.ink, fontSize: size.small, fontWeight: weight.medium }}>{s.title}</Text>
          <Body soft style={{ fontSize: size.small }}>
            {s.notice}
          </Body>
        </View>
      ))}
    </View>
  );
}
