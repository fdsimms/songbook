import React from 'react';
import { Text, View } from 'react-native';
import { editSong } from '../../core/song';
import { beatUnitOf, groupingLabel, groupingOptions, groupsOf, signatureLabel, steppedBeats, steppedUnit, unitName } from '../../core/timeSignature';
import type { Song } from '../../core/types';
import type { Change } from '../../state/useSong';
import { NudgeRow, Segmented } from '../kit';
import { size, space, useColors, weight } from '../theme';

/** The Song details' time signature: beats in a bar and the note a beat is, the result written large, and how the beats group when that isn't obvious. */
export function TimeSignature({ song, change }: { song: Song; change: Change }) {
  const c = useColors();
  const unit = beatUnitOf(song);
  const edit = (changes: Parameters<typeof editSong>[1]) => change((s) => editSong(s, changes, new Date()));
  const options = groupingOptions(song);
  const groups = groupsOf(song);
  return (
    <View style={{ gap: space.sm }}>
      <View style={{ flexDirection: 'row', gap: space.md }}>
        <View style={{ flex: 1 }}>
          <NudgeRow
            label="Beats in a bar"
            value={String(song.beatsPerBar)}
            buttons={[
              { title: 'Fewer', label: 'One beat fewer in a bar', onPress: () => edit({ beatsPerBar: steppedBeats(song.beatsPerBar, -1), beatUnit: unit }) },
              { title: 'More', label: 'One beat more in a bar', onPress: () => edit({ beatsPerBar: steppedBeats(song.beatsPerBar, 1), beatUnit: unit }) },
            ]}
          />
        </View>
        <View style={{ flex: 1 }}>
          <NudgeRow
            label="Beat is a"
            value={unitName(unit)}
            buttons={[
              { title: 'Longer', label: 'A longer note for each beat', onPress: () => edit({ beatUnit: steppedUnit(unit, -1) }) },
              { title: 'Shorter', label: 'A shorter note for each beat', onPress: () => edit({ beatUnit: steppedUnit(unit, 1) }) },
            ]}
          />
        </View>
      </View>
      <Text accessibilityLabel={`Time signature ${song.beatsPerBar} over ${unit}`} style={{ color: c.ink, fontSize: size.title, fontWeight: weight.bold, textAlign: 'center' }}>
        {signatureLabel(song)}
      </Text>
      <Text style={{ color: c.inkFaint, fontSize: size.small, textAlign: 'center' }}>{`The tempo counts ${unitName(unit, true)}.`}</Text>
      {options.length > 0 ? (
        <View style={{ gap: space.xs }}>
          <Text style={{ color: c.inkSoft, fontSize: size.small, fontWeight: weight.medium }}>Grouping</Text>
          <Segmented options={options.map((o) => ({ value: groupingLabel(o), label: groupingLabel(o) }))} value={groupingLabel(groups)} onChange={(v) => edit({ grouping: v.split('+').map(Number) })} />
          <Text style={{ color: c.inkFaint, fontSize: size.small }}>The metronome clicks the first beat of each group a little louder.</Text>
        </View>
      ) : null}
    </View>
  );
}
