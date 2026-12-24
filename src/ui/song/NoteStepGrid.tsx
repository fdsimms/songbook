import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, ScrollView, Text, View, type ScrollViewInstance } from 'react-native';
import { stepGroups, stepsPerBar } from '../../core/drums';
import { cellState, gridRows, playheadStep, stepBlocks, stepColumns, stepInSong, stepRowsIn } from '../../core/noteEntry';
import { chordsOfBar, noteOpacity } from '../../core/noteView';
import { useTextScale } from '../AppFont';
import { pressDim, tap } from '../kit';
import { radius, size, space, stroke, useColors, weight } from '../theme';
import { useStepShades } from './stepShades';
import type { NoteEntry } from './useNoteEntry';

/**
 * The step grid (src/core/noteEntry.ts): one row for each note of the song's scale, a square for each
 * sixteenth note of the bar shown, shaded by the song's beats as the Drums grid is. Tapping a square turns a note on or
 * off, and a note longer than a square is one block over the squares it covers. The column the song is on is lit. The
 * squares are only drawn here; which are on, and what a tap does, are `cellState`, `stepBlocks` and `toggleCell`.
 */

/** The names' column at the default text size; it grows with the text (`useTextScale`). */
const LABEL_W = 38;
const GAP = 2;
const GROUP_GAP = 5;
const ROW_GAP = 3;

export function NoteStepGrid({ entry: e, least, most }: { entry: NoteEntry; /** The least and most a row is tall: as many of the least as fit the room it's given. */ least: number; most: number }) {
  const c = useColors();
  const shades = useStepShades();
  const labelW = Math.round(LABEL_W * useTextScale());
  const [room, setRoom] = useState({ w: 0, h: 0 });
  const { gridSong: song, notes, bar, bottom, color, nameOf } = e;
  const { count, rowH } = stepRowsIn(room.h, least, most);
  const rows = useMemo(() => gridRows(e.entryKey, bottom, notes, count), [e.entryKey, bottom, notes, count]);
  const blocks = useMemo(() => stepBlocks(notes, song, bar), [notes, song, bar]);
  const groups = stepGroups(song);
  const n = stepsPerBar(song);
  const columns = stepColumns(groups, Math.max(0, room.w - labelW), GAP, GROUP_GAP);
  const groupOf = groups.flatMap((g, i) => Array.from({ length: g }, () => i));
  const at = playheadStep(song, e.transport.position, bar);
  const now = at === null ? null : Math.floor(at);
  const cellH = rowH - ROW_GAP;
  return (
    <View
      onLayout={(ev) => {
        const { width: w, height: h } = ev.nativeEvent.layout;
        setRoom((r) => (r.w === w && r.h === h ? r : { w, h }));
      }}
      style={{ flex: 1 }}
    >
      {room.w > 0 && room.h > 0 ? (
        // It only scrolls where the least of its rows don't fit, or a note outside the scale has added one.
        <ScrollView showsVerticalScrollIndicator={false} style={{ flex: 1 }}>
          {rows.map((pitch) => {
            const mine = blocks.filter((b) => b.pitch === pitch);
            const name = nameOf(pitch);
            return (
              <View key={pitch} style={{ height: rowH }}>
                <Pressable accessibilityRole="button" accessibilityLabel={`Hear ${name}`} onPress={() => e.hear(pitch)} style={pressDim({ width: labelW, height: cellH, justifyContent: 'center' })}>
                  <Text numberOfLines={1} style={{ color: mine.length > 0 ? c.ink : c.inkSoft, fontSize: size.tiny, fontWeight: mine.length > 0 ? weight.bold : weight.semibold }}>{name}</Text>
                </Pressable>
                {Array.from({ length: n }, (_, step) => {
                  const state = cellState(notes, song, bar, step, pitch);
                  // A pickup bar's squares before the song's start can't have a note start in them.
                  const inSong = stepInSong(song, bar, step);
                  return (
                    <Pressable
                      key={step}
                      accessibilityRole="button"
                      accessibilityLabel={`${name}, square ${step + 1}, ${state === 'off' ? 'off' : 'on'}`}
                      accessibilityState={{ selected: state !== 'off', disabled: !inSong }}
                      disabled={!inSong}
                      hitSlop={{ top: ROW_GAP / 2, bottom: ROW_GAP / 2, left: GAP / 2, right: GAP / 2 }}
                      onPress={() => e.onSquare(pitch, step)}
                      style={{ position: 'absolute', left: labelW + columns.x[step]!, top: 0, width: columns.w, height: cellH, borderRadius: radius.xs, backgroundColor: step === now ? shades.now : shades.group(groupOf[step]!), opacity: inSong ? 1 : 0.3 }}
                    />
                  );
                })}
                {mine.map((b) => {
                  const left = columns.x[b.first]!;
                  const velocity = notes.find((x) => x.id === b.id)!.velocity;
                  const start = b.starts ? radius.xs : 0;
                  const end = b.ends ? radius.xs : 0;
                  return (
                    <View
                      key={b.id}
                      pointerEvents="none"
                      style={{ position: 'absolute', left: labelW + left, top: 0, width: columns.x[b.last]! + columns.w - left, height: cellH, borderTopLeftRadius: start, borderBottomLeftRadius: start, borderTopRightRadius: end, borderBottomRightRadius: end, backgroundColor: color, opacity: noteOpacity(velocity) }}
                    >
                      {/* The note Longer notes is waiting for the end of. */}
                      {b.id === e.waiting ? <View style={{ position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, borderRadius: radius.xs, borderWidth: stroke.ring, borderColor: c.onTrack }} /> : null}
                    </View>
                  );
                })}
              </View>
            );
          })}
        </ScrollView>
      ) : null}
    </View>
  );
}

/** A tab is about this wide where there's room for more than four. */
const TAB_W = 88;

/** The song's bars, each with the chords that play in it: the one shown is outlined in the track's color. */
export function BarTabs({ entry: e, height }: { entry: NoteEntry; height: number }) {
  const c = useColors();
  const scale = useTextScale();
  const { gridSong: song, bars, first, bar, chords, color } = e;
  const [width, setWidth] = useState(0);
  const list = useRef<ScrollViewInstance>(null);
  const shown = Math.max(4, Math.floor(width / (TAB_W * scale)));
  const tabW = (width - (shown - 1) * space.xsm) / shown;
  const step = tabW + space.xsm;
  // The bar shown is kept in view, with the one before it.
  useEffect(() => {
    if (width > 0) list.current?.scrollTo({ x: Math.max(0, (bar - first - 1) * step), animated: true });
  }, [bar, first, step, width]);
  return (
    <ScrollView ref={list} horizontal showsHorizontalScrollIndicator={false} onLayout={(ev) => setWidth(ev.nativeEvent.layout.width)} style={{ flexGrow: 0, height: Math.round(height * scale) }} contentContainerStyle={{ gap: space.xsm }}>
      {width > 0
        ? Array.from({ length: bars - first }, (_, i) => first + i).map((b) => {
            const on = b === bar;
            const over = chordsOfBar(chords, song, b).map((x) => x.text);
            return (
              <Pressable
                key={b}
                accessibilityRole="tab"
                accessibilityState={{ selected: on }}
                accessibilityLabel={`Show bar ${b + 1}${over.length > 0 ? `, ${over.join(', ')}` : ''}`}
                onPress={() => {
                  if (!on) tap();
                  e.pickBar(b);
                }}
                style={pressDim({ width: tabW, alignItems: 'center', justifyContent: 'center', paddingHorizontal: space.xs, borderRadius: radius.sm, backgroundColor: on ? c.hover : c.surface, borderWidth: stroke.line, borderColor: on ? color : 'transparent' })}
              >
                <Text numberOfLines={1} style={{ color: on ? c.ink : c.inkSoft, fontSize: size.caption, fontWeight: weight.semibold }}>{[b + 1, ...over].join('  ')}</Text>
              </Pressable>
            );
          })
        : null}
    </ScrollView>
  );
}
