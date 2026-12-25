import React, { useEffect, useMemo, useRef, type RefObject } from 'react';
import { PanResponder, Pressable, Text, View } from 'react-native';
import { edgeScrollStep } from '../../core/edgeScroll';
import { barStart } from '../../core/grid';
import { barsBetween } from '../../core/notePicking';
import { barStrip, stripTapped } from '../../core/noteView';
import { useTextScale } from '../AppFont';
import { pressPosition, tap } from '../kit';
import { radius, selectionWash, size, useColors, weight } from '../theme';
import { useSongAccent } from './TrackAccent';
import type { NoteEntry } from './useNoteEntry';

/** How tall the strip is, before larger text. */
const STRIP_H = 22;
/** About how wide a letter of it is, as a share of its text's size. */
const LETTER = 0.64;
/** How far a finger goes along it, in points, before it's picking bars and not tapping. */
const PICK_FROM = 8;
/** How near the edge a drag scrolls the roll, how often, and how far each time at the edge itself. */
const EDGE = 26;
const EDGE_MS = 16;
const EDGE_STEP = 7;
/** The web sends a click after a drag, which mustn't move the playhead as a tap does. */
const TAP_AFTER_DRAG = 300;

/**
 * The bars' numbers and the song's chords over the piano roll (NotePianoRoll.tsx), moved sideways with it. A tap moves the
 * playhead to the bar whose number it's on, or to the nearest beat. A drag along it picks whole bars, whose notes can then
 * be copied, moved or turned as any picked ones, and stay marked for as long as those are what's picked.
 */
export function RollStrip({ entry: e, pps, width, viewW, scrolled, scrollX }: { entry: NoteEntry; pps: number; width: number; viewW: number; /** Where the roll is scrolled to. */ scrolled: RefObject<{ x: number; y: number }>; scrollX: (x: number) => void }) {
  const c = useColors();
  const songAccent = useSongAccent();
  const scale = useTextScale();
  const { gridSong: song, chords, first, bars, pickedBars } = e;
  const widthOf = (t: string) => t.length * size.caption * LETTER * scale;
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const strip = useMemo(() => barStrip(song, first, bars - first, chords, pps, widthOf), [song, first, bars, chords, pps, scale]);

  const latest = useRef({ entry: e, pps, width, viewW, scrollX });
  latest.current = { entry: e, pps, width, viewW, scrollX };
  // Where the finger landed on the strip, where the roll was scrolled to then, how far it had gone when it began to pick and how far it has now, and the bars it has picked.
  const held = useRef<{ x: number; from: number; began: number; dx: number; bars: string; scroll: ReturnType<typeof setInterval> | null } | null>(null);
  const draggedAt = useRef(0);
  const letGo = () => {
    const h = held.current;
    if (h?.scroll) {
      clearInterval(h.scroll);
      draggedAt.current = Date.now();
    }
    held.current = null;
  };
  const responder = useMemo(() => {
    const pick = () => {
      const h = held.current;
      if (!h) return;
      const { entry: now, pps: p } = latest.current;
      const over = barsBetween(now.gridSong, h.x / p, (h.x + h.dx + scrolled.current.x - h.from) / p, now.first, now.bars - now.first);
      const key = `${over.first}:${over.count}`;
      if (key === h.bars) return;
      // A tick for each bar more, or fewer.
      if (h.bars) tap();
      h.bars = key;
      now.pickBars(over);
    };
    const scrollAtEdge = () => {
      const h = held.current;
      if (!h) return;
      const { viewW: w, width: all } = latest.current;
      const at = scrolled.current.x;
      const x = Math.max(0, Math.min(all - w, at + edgeScrollStep(h.x - h.from + h.dx, 0, w, EDGE, EDGE_STEP)));
      if (x === at) return;
      latest.current.scrollX(x);
      pick();
    };
    return PanResponder.create({
      onStartShouldSetPanResponderCapture: (ev) => {
        held.current = { x: ev.nativeEvent.locationX, from: scrolled.current.x, began: 0, dx: 0, bars: '', scroll: null };
        return false;
      },
      // While notes are being moved onto the grid, which notes those are is settled.
      onMoveShouldSetPanResponderCapture: (_ev, s) => {
        if (!held.current || latest.current.entry.gridMove.open || Math.abs(s.dx) < PICK_FROM || Math.abs(s.dx) < Math.abs(s.dy)) return false;
        // What's gone so far starts over at 0 once it's taken.
        held.current.began = held.current.dx = s.dx;
        return true;
      },
      onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: () => {
        const h = held.current;
        if (!h) return;
        h.scroll = setInterval(scrollAtEdge, EDGE_MS);
        pick();
      },
      onPanResponderMove: (_ev, s) => {
        if (!held.current) return;
        held.current.dx = held.current.began + s.dx;
        pick();
      },
      onPanResponderRelease: letGo,
      onPanResponderTerminate: letGo,
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => () => letGo(), []);

  const text = { position: 'absolute', top: 2, fontSize: size.caption } as const;
  const from = pickedBars ? Math.max(0, barStart(song, pickedBars.first)) * pps : 0;
  return (
    <View {...responder.panHandlers}>
      <Pressable
        accessibilityLabel="Bars and chords. Tap to move the playhead, or drag to pick whole bars."
        onPress={(ev) => {
          const { x } = pressPosition(ev);
          if (Date.now() - draggedAt.current < TAP_AFTER_DRAG || !Number.isFinite(x)) return;
          e.onSeek(stripTapped(song, strip, x, pps, widthOf));
        }}
        style={{ width, height: Math.round(STRIP_H * scale), cursor: 'pointer' }}
      >
        {/* A touch on a number has to be the strip's, or where it landed would be counted from the number. */}
        <View pointerEvents="none" style={{ position: 'absolute', left: 0, right: 0, top: 0, bottom: 0 }}>
          {pickedBars ? <View style={{ position: 'absolute', left: from, width: barStart(song, pickedBars.first + pickedBars.count) * pps - from, top: 0, bottom: 0, borderRadius: radius.xs, backgroundColor: selectionWash(c) }} /> : null}
          {strip.bars.map((b) => (
            <Text key={b.text} selectable={false} style={[text, { left: b.x + 2, color: c.inkSoft, fontWeight: weight.semibold }]}>{b.text}</Text>
          ))}
          {strip.chords.map((ch, i) => (
            <Text key={i} selectable={false} numberOfLines={1} style={[text, { left: ch.x + 2, color: songAccent, fontWeight: weight.bold }]}>{ch.text}</Text>
          ))}
        </View>
      </Pressable>
    </View>
  );
}
