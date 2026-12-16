import React from 'react';
import { Text, View } from 'react-native';
import { countInBarsOf, countInLabel, SONG_COUNT_INS, songCountIn } from '../../core/countIn';
import { editSong } from '../../core/song';
import type { Song } from '../../core/types';
import { useApp } from '../../state/AppState';
import type { Change } from '../../state/useSong';
import { Segmented } from '../kit';
import { size, space, useColors, weight } from '../theme';

const SETTINGS = 'settings';

/** The Song details' count-in: this song's own bars of click before Play and Record, or the one in Settings (the default). */
export function CountInRow({ song, change }: { song: Song; change: Change }) {
  const c = useColors();
  const { settings } = useApp();
  const own = songCountIn(song.countInBars);
  return (
    <View style={{ gap: space.xs }}>
      <Text style={{ color: c.inkSoft, fontSize: size.small, fontWeight: weight.medium }}>Count-in</Text>
      <Segmented
        options={[{ value: SETTINGS, label: 'Settings' }, ...SONG_COUNT_INS.map((bars) => ({ value: String(bars), label: countInLabel(bars) }))]}
        value={own === null ? SETTINGS : String(own)}
        onChange={(v) => change((s) => editSong(s, { countInBars: v === SETTINGS ? undefined : Number(v) }, new Date()))}
      />
      <Text style={{ color: c.inkFaint, fontSize: size.small }}>
        {own === null ? `Same as Settings (${countInLabel(countInBarsOf(song, settings)).toLowerCase()}). Pick one to change it for this song only.` : 'For this song only. Settings has the one for the others.'}
      </Text>
    </View>
  );
}
