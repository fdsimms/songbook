import React, { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { barSeconds } from '../../core/drums';
import { barStart } from '../../core/grid';
import { STRINGS, cellOf, noteLabel, noteText, showsTab, slotSeconds, stringAtRow, stringLetters, tuningOf } from '../../core/tab';
import type { Song, Track } from '../../core/types';
import type { Storage } from '../../state/storage';
import type { Change } from '../../state/useSong';
import { NoTextScale } from '../AppFont';
import { pressPosition } from '../kit';
import { radius, size, space, useColors, weight } from '../theme';
import { TabEditor } from './TabEditor';
import { TrackAccent } from './TrackAccent';

/**
 * A track's tab as a row under it on the Tracks tab, in time with the other tracks, while "Show tab on
 * the Tracks tab" is on (TabSection.tsx): six string lines with a fret number where each note falls, and a
 * line at each bar. Tapping the row opens the Tab editor at the bar there. The same row the Notes row is
 * (NotesLane.tsx), so the two stack under a track the same way.
 */

export { showsTab };
export const TAB_H = 78;
const GAP = 12;
const TOP = 9;
/** A note's widest: wide enough to cover the line behind its number, narrower when the slots are close. */
const NOTE_W = 18;

const lineY = (row: number): number => TOP + row * GAP;

/** The tab row's side of the header: the track's color down its edge and the string letters. */
export function TabLaneHeader({ song, color, bare }: { song: Song; color: string; /** Beside a column of tiles, which stays as narrow at any text size. */ bare: boolean }) {
  const c = useColors();
  const name = <Text style={{ position: 'absolute', left: 48, top: TAB_H / 2 - 8, color: c.inkSoft, fontSize: size.tiny, fontWeight: weight.bold }}>Tab</Text>;
  const letters = stringLetters(tuningOf(song));
  return (
    <View style={{ height: TAB_H, borderBottomWidth: 1, borderBottomColor: c.border, flexDirection: 'row' }}>
      <View style={{ width: 4, marginLeft: space.xs, marginVertical: space.xs, borderRadius: radius.pill, backgroundColor: color }} />
      <View style={{ paddingLeft: space.sm, paddingTop: TOP - 6 }} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
        {/* A string's row is 12 points at any text size, so its letter and numbers keep theirs: larger, they cover each other. */}
        <NoTextScale>
          {Array.from({ length: STRINGS }, (_, row) => (
            <Text key={row} style={{ height: GAP, lineHeight: GAP, width: 14, color: c.inkSoft, fontSize: size.micro, fontWeight: weight.semibold }}>
              {letters[stringAtRow(row)]}
            </Text>
          ))}
        </NoTextScale>
      </View>
      {bare ? <NoTextScale>{name}</NoTextScale> : name}
    </View>
  );
}

export function TabLaneRow({ song, track, color, pps, width, storage, change }: { song: Song; track: Track; color: string; pps: number; width: number; storage: Storage | null; change: Change }) {
  const c = useColors();
  const [at, setAt] = useState<number | null>(null);
  const tab = track.tab;
  const tuning = tuningOf(song);
  const bar = barSeconds(song);
  const slot = slotSeconds(song);
  const bars = bar > 0 ? Math.ceil(width / (bar * pps)) : 0;
  // Close together, a fret number would cover its neighbors: a dot says there's a note.
  const dense = slot * pps < 6;
  const noteW = Math.max(8, Math.min(NOTE_W, slot * pps));
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${track.name} tab`}
      accessibilityHint="Opens the Tab editor at the bar here"
      onPress={(e) => {
        const x = pressPosition(e).x;
        setAt(Number.isFinite(x) ? cellOf(song, x / pps).bar : 0);
      }}
      style={{ width, height: TAB_H, borderBottomWidth: 1, borderBottomColor: c.border, backgroundColor: c.surface }}
    >
      {Array.from({ length: STRINGS }, (_, row) => (
        <View key={row} pointerEvents="none" style={{ position: 'absolute', left: 0, right: 0, top: lineY(row), height: 1, backgroundColor: c.tabLine }} />
      ))}
      {Array.from({ length: bars }, (_, i) => (
        <View key={i} pointerEvents="none" style={{ position: 'absolute', left: barStart(song, i) * pps, top: TOP - 3, height: (STRINGS - 1) * GAP + 7, width: 1, backgroundColor: c.tabLine }} />
      ))}
      {(tab?.notes ?? []).map((n) => {
        const y = lineY(stringAtRow(n.string));
        const left = n.start * pps;
        return dense ? (
          <View key={n.id} pointerEvents="none" style={{ position: 'absolute', left: left - 1.5, top: y - 1.5, width: 3, height: 3, borderRadius: radius.pill, backgroundColor: color }} />
        ) : (
          <View
            key={n.id}
            pointerEvents="none"
            accessible
            accessibilityLabel={noteLabel(tuning, n)}
            style={{ position: 'absolute', left: left - noteW / 2, top: y - GAP / 2, width: noteW, height: GAP, alignItems: 'center', justifyContent: 'center', backgroundColor: c.surface }}
          >
            <NoTextScale>
              <Text numberOfLines={1} style={{ color: c.ink, fontSize: size.micro, lineHeight: GAP, fontWeight: weight.bold }}>
                {noteText(n)}
              </Text>
            </NoTextScale>
          </View>
        );
      })}
      <TrackAccent song={song} track={track}>
        <TabEditor open={at !== null} onClose={() => setAt(null)} song={song} track={track} storage={storage} change={change} startBar={at ?? 0} />
      </TrackAccent>
    </Pressable>
  );
}
