import React, { useState } from 'react';
import { Text, View } from 'react-native';
import { barOneOf } from '../../core/grid';
import { editSong, gridRefusal } from '../../core/song';
import { formatTenths } from '../../core/timeline';
import type { Song } from '../../core/types';
import type { Change } from '../../state/useSong';
import { NudgeRow } from '../kit';
import { size, space, useColors } from '../theme';

/**
 * Song details' "Bar 1 starts at" (src/core/grid.ts): where the song's bars start, so a take sung in free time
 * gets bars that line up with it and a pickup can come before bar 1. Set to the playhead, or back to the
 * song's start. Only with a tempo, since without one there are no bars.
 */
export function BarOneRow({ song, change, playhead, disabled }: { song: Song; change: Change; playhead: number; disabled: boolean }) {
  const c = useColors();
  // Why the last tap didn't move bar 1 (a pickup note would go before the song's start), until the next one does.
  const [refused, setRefused] = useState<string | null>(null);
  if (!song.bpm) return null;
  const at = barOneOf(song);
  const set = (barOne: number) => {
    const why = gridRefusal(song, { barOne });
    setRefused(why);
    if (!why) change((s) => editSong(s, { barOne }, new Date()));
  };
  return (
    <View style={{ gap: space.xs }}>
      <NudgeRow
        label="Bar 1 starts at"
        value={formatTenths(at)}
        disabled={disabled}
        buttons={[
          { title: 'Set to playhead', label: `Start bar 1 at the playhead, ${formatTenths(playhead)}`, onPress: () => set(playhead) },
          { title: 'Song start', label: 'Start bar 1 at the start of the song', onPress: () => set(0) },
        ]}
      />
      {refused ? <Text style={{ color: c.danger, fontSize: size.small }}>{refused}</Text> : null}
      <Text style={{ color: c.inkFaint, fontSize: size.small }}>
        {at > 0 ? 'Anything before it is a pickup. Recordings stay where they are; the bars, click, drums, Keys notes and tab move with bar 1.' : 'Recordings stay where they are; the bars, click, drums, Keys notes and tab move with bar 1.'}
      </Text>
    </View>
  );
}
