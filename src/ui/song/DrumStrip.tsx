import React, { useEffect, useRef, useState } from 'react';
import { Pressable, ScrollView, Text, View, type ScrollViewInstance } from 'react-native';
import { soundsOfSteps } from '../../core/drumRows';
import { drumBars, stepGroups, stepsOfBar } from '../../core/drums';
import type { DrumPlayhead } from '../../core/drums';
import type { Drums, Song } from '../../core/types';
import { pressDim, tap } from '../kit';
import { radius, size, space, stroke, useColors, weight } from '../theme';

/**
 * Every bar of the song's drums in one row, so what plays before and after the part on screen is
 * visible: bars grouped by the beat they play, a dot for each beat of the bar that has a hit, the last
 * bar of a stretch outlined when it plays a fill, and the playhead drawn across whichever bar the song
 * is in. A tap on a bar (or a part's name) opens that bar in the grid below. The row scrolls sideways
 * for a long song and keeps the playhead in view while the song plays.
 */

const CELL = 22;
const GAP = 2;
const RUN_GAP = 8;
const CELL_H = 40;

export function DrumStrip({
  song,
  drums,
  color,
  selectedKey,
  head,
  nameOf,
  onOpen,
}: {
  song: Song;
  drums: Drums;
  color: string;
  /** The beat the grid below is showing: its bars are lit. */
  selectedKey: string;
  /** The playhead, or null when nothing plays. */
  head: DrumPlayhead | null;
  /** A beat's name for its part label: a section's name, or a short word for the other bars. */
  nameOf: (key: string) => string;
  /** A bar (its place in the song) was tapped. */
  onOpen: (bar: number) => void;
}) {
  const c = useColors();
  const scroll = useRef<ScrollViewInstance>(null);
  const [viewW, setViewW] = useState(0);
  const bars = drumBars(song);
  const groups = stepGroups(song);
  const starts = groups.reduce((a, g) => [...a, a[a.length - 1] + g], [0]);
  const dotW = Math.max(1, Math.min(4, Math.floor((CELL - 4 - (groups.length - 1)) / groups.length)));

  // Stretches of bars that play the same beat, and where each bar sits along the row.
  const runs: { key: string; from: number; to: number; x: number }[] = [];
  const xs: number[] = [];
  let x = 0;
  bars.forEach((b, i) => {
    const last = runs[runs.length - 1];
    if (!last || last.key !== b.beat) {
      if (last) x += RUN_GAP - GAP;
      runs.push({ key: b.beat, from: i, to: i, x });
    } else last.to = i;
    xs.push(x);
    x += CELL + GAP;
  });
  const total = Math.max(0, x - GAP);

  // The row follows the playhead, a page at a time, so it stays on screen.
  const headBar = head ? head.bar : null;
  useEffect(() => {
    if (headBar === null || viewW <= 0) return;
    scroll.current?.scrollTo({ x: Math.max(0, Math.min(total - viewW, xs[headBar] - viewW / 2)), animated: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [headBar, viewW]);

  return (
    <ScrollView ref={scroll} horizontal showsHorizontalScrollIndicator={false} onLayout={(e) => setViewW(e.nativeEvent.layout.width)} contentContainerStyle={{ paddingBottom: space.xxs }}>
      <View style={{ width: total, flexDirection: 'row' }}>
        {runs.map((r) => {
          const on = r.key === selectedKey;
          const name = nameOf(r.key);
          const width = (r.to - r.from + 1) * (CELL + GAP) - GAP;
          return (
            <View key={r.from} style={{ width, marginLeft: r.from === 0 ? 0 : RUN_GAP, gap: space.xs }}>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`Open ${name}`}
                onPress={() => {
                  tap();
                  onOpen(r.from);
                }}
                style={pressDim({ borderRadius: radius.xs, paddingVertical: space.xxs, backgroundColor: on ? c.raised : 'transparent' })}
              >
                <Text numberOfLines={1} style={{ color: on ? c.ink : c.inkSoft, fontSize: size.tiny, fontWeight: weight.semibold, textAlign: 'center' }}>
                  {name}
                </Text>
              </Pressable>
              <View style={{ flexDirection: 'row', gap: GAP }}>
                {bars.slice(r.from, r.to + 1).map((b, k) => {
                  const i = r.from + k;
                  const steps = stepsOfBar(drums, b);
                  const fill = b.last && !!drums.beats[b.beat]?.fill;
                  const here = head?.bar === i;
                  return (
                    <Pressable
                      key={i}
                      accessibilityRole="button"
                      accessibilityLabel={`Bar ${i + 1}, ${name}${fill ? ', fill' : ''}`}
                      accessibilityState={{ selected: here }}
                      onPress={() => {
                        tap();
                        onOpen(i);
                      }}
                      style={{
                        width: CELL,
                        height: CELL_H,
                        borderRadius: radius.xs,
                        backgroundColor: here ? c.raised : c.fill,
                        borderWidth: fill ? stroke.line : 0,
                        borderColor: color,
                        flexDirection: 'row',
                        alignItems: 'flex-end',
                        justifyContent: 'center',
                        gap: 1,
                        paddingBottom: space.xs,
                      }}
                    >
                      {groups.map((_, g) => {
                        const hit = soundsOfSteps(steps).some((sound) => (steps[sound] ?? []).slice(starts[g], starts[g + 1]).some((v) => v > 0));
                        return <View key={g} style={{ width: dotW, height: 9, borderRadius: radius.xxs, backgroundColor: hit ? color : c.border }} />;
                      })}
                    </Pressable>
                  );
                })}
              </View>
            </View>
          );
        })}
        {head ? <View pointerEvents="none" style={{ position: 'absolute', top: 24, height: CELL_H, width: 2, borderRadius: radius.pill, backgroundColor: c.playhead, left: xs[head.bar] + head.fraction * CELL - 1 }} /> : null}
      </View>
    </ScrollView>
  );
}
