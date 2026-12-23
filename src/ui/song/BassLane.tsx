import React, { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { BASS_OCTAVES, bassNoteName, bassOf, outOfView, type BassOctave } from '../../core/drums';
import { useTermHelp } from '../TermHelp';
import { Label, Segmented, tap } from '../kit';
import { radius, size, space, useColors, weight } from '../theme';

const ROW_H = 14;

/** Where the grid above puts its steps, so the lane lines up under it. */
export interface GridLayout {
  labelW: number;
  cellW: number;
  from: number;
  shown: number;
  starts: number[];
  gap: number;
  beatGap: number;
}

/**
 * The 808 as a small piano roll under the Drums grid: a row for each note of the
 * octave shown (`BASS_OCTAVES`, picked above the grid), a column for each step. An arrow over a step marks a note in the other octave. Tapping a cell puts the 808 there at
 * that pitch (one note a step) and plays that note while the song is stopped; tapping a note again makes it slide into the next note (marked ~), and once
 * more takes it off. The sound is made by `renderBass` (src/core/drums.ts).
 */
export function BassLane({ row, songKey, layout, color, marker, disabled, onSet, onHear }: { row: number[]; songKey: string; layout: GridLayout; color: string; marker: number | null; disabled: boolean; onSet: (step: number, note: { note: number; slide: boolean } | null) => void; onHear: (note: number) => void }) {
  const c = useColors();
  const help = useTermHelp('bass808');
  const rows: number[] = [];
  const [octave, setOctave] = useState<BassOctave>('low');
  const [lowest, highest] = BASS_OCTAVES[octave];
  for (let n = highest; n >= lowest; n--) rows.push(n);
  const steps = Array.from({ length: layout.shown }, (_, i) => layout.from + i);
  const gapBefore = (s: number) => (s === layout.from ? 0 : layout.starts.includes(s) ? layout.beatGap : layout.gap);
  return (
    <View accessibilityLabel="808" style={{ gap: 1 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.xs }}>
        <Label>808</Label>
        {help.button}
      </View>
      {help.panel}
      <View style={{ marginTop: space.xs }}>
        <Segmented
          options={[
            { value: 'low', label: 'Low notes' },
            { value: 'high', label: 'High notes' },
          ]}
          value={octave}
          onChange={setOctave}
        />
      </View>
      {/* Always there, so the grid doesn't move as notes come and go. */}
      <View style={{ flexDirection: 'row', height: ROW_H, marginLeft: layout.labelW }}>
        {steps.map((s) => {
          const here = bassOf(row[s]);
          const way = here ? outOfView(here.note, octave) : null;
          return (
            <View key={s} style={{ width: layout.cellW, marginLeft: gapBefore(s), alignItems: 'center' }}>
              {here && way ? (
                <Text accessibilityLabel={`808 ${bassNoteName(songKey, here.note)}, step ${s + 1}, in ${way === 'above' ? 'High' : 'Low'} notes`} style={{ color, fontSize: size.tiny, lineHeight: ROW_H }}>
                  {way === 'above' ? '▲' : '▼'}
                </Text>
              ) : null}
            </View>
          );
        })}
      </View>
      {rows.map((n) => (
        <View key={n} style={{ flexDirection: 'row', alignItems: 'center' }}>
          <Text style={{ width: layout.labelW, color: n % 12 === 0 ? c.ink : c.inkSoft, fontSize: size.tiny, fontWeight: n % 12 === 0 ? weight.semibold : weight.regular }}>{bassNoteName(songKey, n)}</Text>
          {steps.map((s) => {
            const here = bassOf(row[s]);
            const on = !!here && here.note === n;
            return (
              <Pressable
                key={s}
                accessibilityRole="button"
                accessibilityLabel={`808 ${bassNoteName(songKey, n)}, step ${s + 1}`}
                accessibilityValue={{ text: on ? (here!.slide ? 'Note, slides into the next' : 'Note') : 'Off' }}
                disabled={disabled}
                onPress={() => {
                  tap();
                  onHear(n);
                  if (on) onSet(s, here!.slide ? null : { note: n, slide: true });
                  else onSet(s, { note: n, slide: false });
                }}
                style={{
                  width: layout.cellW,
                  height: ROW_H,
                  marginLeft: gapBefore(s),
                  borderRadius: radius.xxs,
                  backgroundColor: on ? color : s === marker ? c.border : c.fill,
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                {on && here!.slide ? <Text style={{ color: c.onColor, fontSize: size.tiny, lineHeight: ROW_H, fontWeight: weight.bold }}>~</Text> : null}
              </Pressable>
            );
          })}
        </View>
      ))}
    </View>
  );
}
