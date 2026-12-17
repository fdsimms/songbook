import React from 'react';
import { Text, View } from 'react-native';
import { editSong } from '../../core/song';
import { feltName, isCompound, unitName, beatUnitOf } from '../../core/timeSignature';
import type { Song } from '../../core/types';
import type { Change } from '../../state/useSong';
import { Segmented } from '../kit';
import { size, space, useColors, weight } from '../theme';

/**
 * Song details' click in 6/8, 9/8 and 12/8 (src/core/timeSignature.ts `isCompound`): every beat, or only the
 * dotted quarters the song is felt in (`Song.dottedClick`, src/core/grid.ts `clickGridOf`). Bars and groups
 * are accented as before. Not shown in any other meter, where it would do nothing.
 */
export function DottedClickRow({ song, change }: { song: Song; change: Change }) {
  const c = useColors();
  const felt = feltName(song);
  if (!isCompound(song) || !felt) return null;
  return (
    <View style={{ gap: space.xs }}>
      <Text style={{ color: c.inkSoft, fontSize: size.small, fontWeight: weight.medium }}>Click on</Text>
      <Segmented
        options={[
          { value: 'every', label: `Every ${unitName(beatUnitOf(song))}` },
          { value: 'dotted', label: `${felt[0].toUpperCase()}${felt.slice(1)}s` },
        ]}
        value={song.dottedClick ? 'dotted' : 'every'}
        onChange={(v) => change((s) => editSong(s, { dottedClick: v === 'dotted' ? true : undefined }, new Date()))}
      />
    </View>
  );
}
