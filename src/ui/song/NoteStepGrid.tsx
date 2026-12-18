import React, { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { stepGroups, stepsPerBar } from '../../core/drums';
import { cellState, playheadStep, stepColumns, stepInSong, stepX, type EntryKey } from '../../core/noteEntry';
import { noteName } from '../../core/tune';
import type { Note, Song } from '../../core/types';
import { radius, size, space, useColors, weight } from '../theme';
import { pressDim } from '../kit';

/**
 * The step grid (src/core/noteEntry.ts): one row for each note of the song's scale, a square for each
 * sixteenth note of the bar shown, grouped by the song's beats like the Drums beats. Tapping a square turns
 * a note on or off. The playhead is a line across the bar while the song plays. The squares are only
 * drawn here; which are on, and what a tap does, are `cellState` and `toggleCell`.
 */

const LABEL_W = 48;
const ROW_H = 36;
const SQUARE_H = 30;
const GAP = 2;
const GROUP_GAP = 6;

export function NoteStepGrid({
  song,
  notes,
  rows,
  entryKey,
  bar,
  position,
  onCell,
  onRow,
}: {
  song: Song;
  notes: readonly Note[];
  /** Pitches, highest first (`gridRows`). */
  rows: number[];
  entryKey: EntryKey;
  /** The bar shown, counted from 0 at bar 1 (a pickup before it is -1). */
  bar: number;
  /** The playhead, in seconds. */
  position: number;
  onCell: (pitch: number, step: number) => void;
  /** A row's name was tapped: it is heard. */
  onRow: (pitch: number) => void;
}) {
  const c = useColors();
  const [width, setWidth] = useState(0);
  const groups = stepGroups(song);
  const n = stepsPerBar(song);
  const columns = stepColumns(groups, Math.max(0, width - LABEL_W), GAP, GROUP_GAP);
  const startOfGroup = groups.reduce<number[]>((a, g) => [...a, a[a.length - 1] + g], [0]);
  const playhead = playheadStep(song, position, bar);
  const height = rows.length * ROW_H;
  return (
    <View onLayout={(e) => setWidth(e.nativeEvent.layout.width)} style={{ height: height + 22 }}>
      {width > 0 ? (
        <>
          {groups.map((g, gi) => (
            <Text key={gi} pointerEvents="none" style={{ position: 'absolute', left: LABEL_W + columns.x[startOfGroup[gi]], top: 0, color: c.inkSoft, fontSize: size.tiny, fontWeight: weight.semibold }}>
              {gi + 1}
            </Text>
          ))}
          {rows.map((pitch, r) => (
            <View key={pitch} style={{ position: 'absolute', left: 0, right: 0, top: 22 + r * ROW_H, height: ROW_H, flexDirection: 'row', alignItems: 'center' }}>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`Hear ${noteName(pitch, entryKey.tonic, entryKey.scale)}`}
                onPress={() => onRow(pitch)}
                style={pressDim({ width: LABEL_W, height: ROW_H, justifyContent: 'center', alignItems: 'flex-end', paddingRight: space.sm })}
              >
                <Text style={{ color: c.inkSoft, fontSize: size.tiny, fontWeight: weight.semibold }}>{noteName(pitch, entryKey.tonic, entryKey.scale)}</Text>
              </Pressable>
              {Array.from({ length: n }, (_, step) => {
                const state = cellState(notes, song, bar, step, pitch);
                // A pickup bar's squares before the song's start can't have a note start in them.
                const inSong = stepInSong(song, bar, step);
                const groupIndex = startOfGroup.findIndex((s, i) => step >= s && step < startOfGroup[i + 1]);
                return (
                  <Pressable
                    key={step}
                    accessibilityRole="button"
                    accessibilityLabel={`${noteName(pitch, entryKey.tonic, entryKey.scale)}, square ${step + 1}, ${state === 'off' ? 'off' : 'on'}`}
                    accessibilityState={{ selected: state !== 'off', disabled: !inSong }}
                    disabled={!inSong}
                    onPress={() => onCell(pitch, step)}
                    style={{
                      position: 'absolute',
                      left: LABEL_W + columns.x[step],
                      top: (ROW_H - SQUARE_H) / 2,
                      width: columns.w,
                      height: SQUARE_H,
                      borderRadius: radius.sm / 2,
                      backgroundColor: state === 'off' ? (groupIndex % 2 === 0 ? c.fill : c.surface) : c.accent,
                      opacity: !inSong ? 0.3 : state === 'held' ? 0.5 : 1,
                    }}
                  />
                );
              })}
            </View>
          ))}
          {playhead !== null ? <View pointerEvents="none" style={{ position: 'absolute', left: LABEL_W + stepX(columns, playhead) - 1, top: 18, width: 2, height: height + 4, backgroundColor: c.playhead }} /> : null}
        </>
      ) : null}
    </View>
  );
}
