import React from 'react';
import { Pressable, Text, View } from 'react-native';
import { HIGHEST_BASS, LOWEST_BASS, bassNoteName, bassOf } from '../../core/drums';
import { tap } from '../kit';
import { radius, size, useColors, weight } from '../theme';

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
 * The 808 as a small piano roll under the Drums grid: a row for each note from `HIGHEST_BASS` down to
 * `LOWEST_BASS` half steps from the song's key, a column for each step. Tapping a cell puts the 808 there at
 * that pitch (one note a step) and plays that note while the song is stopped; tapping a note again makes it slide into the next note (marked ~), and once
 * more takes it off. The sound is made by `renderBass` (src/core/drums.ts).
 */
export function BassLane({ row, songKey, layout, color, marker, disabled, onSet, onHear }: { row: number[]; songKey: string; layout: GridLayout; color: string; marker: number | null; disabled: boolean; onSet: (step: number, note: { note: number; slide: boolean } | null) => void; onHear: (note: number) => void }) {
  const c = useColors();
  const rows: number[] = [];
  for (let n = HIGHEST_BASS; n >= LOWEST_BASS; n--) rows.push(n);
  return (
    <View accessibilityLabel="808" style={{ gap: 1 }}>
      <Text style={{ color: c.inkSoft, fontSize: size.small, fontWeight: weight.medium }}>808</Text>
      {rows.map((n) => (
        <View key={n} style={{ flexDirection: 'row', alignItems: 'center' }}>
          <Text style={{ width: layout.labelW, color: n === 0 ? c.ink : c.inkSoft, fontSize: size.tiny, fontWeight: n === 0 ? weight.semibold : weight.regular }}>{bassNoteName(songKey, n)}</Text>
          {Array.from({ length: layout.shown }, (_, i) => {
            const s = layout.from + i;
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
                  marginLeft: i === 0 ? 0 : layout.starts.includes(s) ? layout.beatGap : layout.gap,
                  borderRadius: radius.xxs,
                  backgroundColor: on ? color : s === marker ? c.border : c.fill,
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                {on && here!.slide ? <Text style={{ color: '#FFFFFF', fontSize: size.tiny, lineHeight: ROW_H, fontWeight: weight.bold }}>~</Text> : null}
              </Pressable>
            );
          })}
        </View>
      ))}
    </View>
  );
}
