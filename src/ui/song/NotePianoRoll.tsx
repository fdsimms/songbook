import React, { useEffect, useMemo, useRef, useState } from 'react';
import { PanResponder, Pressable, Text, View, useWindowDimensions, type ScrollViewInstance } from 'react-native';
import { barSeconds } from '../../core/drums';
import { barOneOf } from '../../core/grid';
import { gridLines } from '../../core/timeline';
import { applyDrag, bubbleSpot, draggedNote, DRAG_SLOP, hitTest, isBlackKey, noteRect, pitchToY, rollGeometry, rollLow, rollPps, type Drag, type RollGeometry } from '../../core/noteEntry';
import type { Note, Song } from '../../core/types';
import { pressDim, pressPosition, tap } from '../kit';
import { NoteBubble } from './NoteBubble';
import { radius, selectionWash, size, space, stroke, useColors, weight } from '../theme';
import { HeldScrollView, useHoldFlag, useScrollHold } from './ScrollHold';

/**
 * The piano roll (src/core/noteEntry.ts): a keyboard down the left and the notes as bars across it, two bars
 * wide and scrolled sideways for the rest. Tap an empty square to add a note (Draw), drag a note to move it,
 * drag its right end to change its length, and in Erase tap a note to delete it. A picked note has a bubble over it
 * (NoteBubble). Where a touch lands is `hitTest` and what a drag does is
 * `draggedNote` and `applyDrag`; this only draws and passes the finger's position on.
 *
 * Drags are a PanResponder that takes a touch only when it starts on a note (as EqGraph's dots do), and holds
 * the sideways scroll still while one is held, since iOS hands a touch along the scroll's direction to the
 * scroll view whatever is under the finger. A touch on empty space is the Pressable's tap, or scrolls.
 */

const KEYS_W = 44;
/** Where the playhead sits from the left edge of the roll when it is brought back into view. */
const FOLLOW_LEAD = 40;
/** How long after a note was touched a tap on empty space is ignored, in milliseconds. */
const TAP_AFTER_DRAG = 300;

export function NotePianoRoll({
  song,
  notes,
  bottom,
  rowH,
  bars,
  snap,
  mode,
  selected,
  position,
  running,
  nameOf,
  onSelect,
  onTap,
  onErase,
  onDuplicate,
  onDelete,
  onDragEnd,
  onKey,
  onScroll,
  loop,
}: {
  song: Song;
  notes: readonly Note[];
  /** The octave shown: the roll draws two octaves from the one this pitch is in. */
  bottom: number;
  rowH: number;
  bars: number;
  snap: number;
  mode: 'draw' | 'select' | 'erase';
  selected: string | null;
  position: number;
  running: boolean;
  nameOf: (pitch: number) => string;
  onSelect: (id: string | null) => void;
  /** A tap on empty space in Draw, where the roll was touched and how the roll is drawn. */
  onTap: (x: number, y: number, g: RollGeometry) => void;
  /** A tap on a note in Erase. */
  onErase: (id: string) => void;
  /** Duplicate or Delete in the bubble over the picked note. */
  onDuplicate: () => void;
  onDelete: () => void;
  /** A drag let go: the notes after it, and the pitch the note ended on (to hear it). */
  onDragEnd: (apply: (notes: readonly Note[]) => Note[], pitch: number) => void;
  /** A key was tapped: it is heard. */
  onKey: (pitch: number) => void;
  /** The roll was scrolled to this many seconds. */
  onScroll: (seconds: number) => void;
  /** The stretch the song is looping (the Loop button), shaded and edged in the accent; null when none is. */
  loop: { start: number; end: number } | null;
}) {
  const c = useColors();
  const win = useWindowDimensions();
  const [viewW, setViewW] = useState(Math.max(0, win.width - KEYS_W));
  const g = rollGeometry(bottom, rollPps(song, viewW), rowH);
  const bar = barSeconds(song);
  const width = Math.max(viewW, (barOneOf(song) + bars * bar) * g.pps);
  const height = g.rows * g.rowH;
  const [drag, setDrag] = useState<Drag | null>(null);
  // The page and the roll's own sideways scroll are both held from the moment a note is touched, outside React state, so a quick drag isn't scrolled away first (ScrollHold.tsx).
  const holdPage = useScrollHold('down');
  const sideways = useHoldFlag();
  const hold = (held: boolean) => {
    holdPage(held);
    sideways.set(held);
  };
  const holdRef = useRef(hold);
  holdRef.current = hold;
  const scroller = useRef<ScrollViewInstance>(null);
  const scrollX = useRef(0);
  // Moves the bubble over the picked note as the roll is scrolled: only its render reads the position.
  const [, setScrolled] = useState(0);

  const latest = useRef({ notes, g, song, snap, mode, onSelect, onDragEnd });
  latest.current = { notes, g, song, snap, mode, onSelect, onDragEnd };
  const held = useRef<{ kind: 'move' | 'resize'; id: string; moved: boolean; last?: string } | null>(null);
  // When a touch the roll took last ended. The web sends a click after the mouse is let go, and that tap on empty space must not add a note under a note that was just picked or dragged.
  const tookAt = useRef(0);

  const responder = useMemo(
    () =>
      PanResponder.create({
        // Only a touch that starts on a note is the roll's; anything else is the Pressable's tap or scrolls.
        onStartShouldSetPanResponderCapture: (e) => {
          const { notes: ns, g: geo, mode: now } = latest.current;
          // Erase takes no drags: a tap on a note is the Pressable's.
          if (now === 'erase') return false;
          const hit = hitTest(ns, geo, e.nativeEvent.locationX, e.nativeEvent.locationY);
          held.current = hit.kind === 'empty' ? null : { kind: hit.kind, id: hit.id, moved: false };
          if (hit.kind !== 'empty') holdRef.current(true);
          return hit.kind !== 'empty';
        },
        onPanResponderTerminationRequest: () => false,
        onPanResponderGrant: () => {
          if (held.current) latest.current.onSelect(held.current.id);
        },
        onPanResponderMove: (_e, s) => {
          const h = held.current;
          if (!h) return;
          if (!h.moved && Math.hypot(s.dx, s.dy) < DRAG_SLOP) return;
          h.moved = true;
          // A tick each time the note lands on another pitch or step.
          const { notes: ns, g: geo, song: sg, snap: sn } = latest.current;
          const to = draggedNote(ns, { kind: h.kind, id: h.id, dx: s.dx, dy: s.dy }, geo, sg, sn);
          const key = to ? `${to.pitch}:${to.start}:${to.length}` : '';
          if (h.last !== undefined && h.last !== key) tap();
          h.last = key;
          setDrag({ kind: h.kind, id: h.id, dx: s.dx, dy: s.dy });
        },
        onPanResponderRelease: (_e, s) => {
          const h = held.current;
          held.current = null;
          tookAt.current = Date.now();
          holdRef.current(false);
          setDrag(null);
          if (!h || !h.moved) return;
          const { notes: ns, g: geo, song: sg, snap: sn, onDragEnd: done } = latest.current;
          const d: Drag = { kind: h.kind, id: h.id, dx: s.dx, dy: s.dy };
          const to = draggedNote(ns, d, geo, sg, sn);
          if (to) done((current) => applyDrag(current, d, geo, sg, sn), to.pitch);
        },
        onPanResponderTerminate: () => {
          held.current = null;
          tookAt.current = Date.now();
          holdRef.current(false);
          setDrag(null);
        },
      }),
    [],
  );

  // The playhead is brought back into view while the song plays, from where it was left.
  useEffect(() => {
    if (!running) return;
    const x = position * g.pps;
    if (x < scrollX.current || x > scrollX.current + viewW - FOLLOW_LEAD) scroller.current?.scrollTo({ x: Math.max(0, x - FOLLOW_LEAD), animated: false });
  }, [running, position, g.pps, viewW]);

  const low = rollLow(g);
  const shown = (n: Note): Note => (drag && drag.id === n.id ? draggedNote(notes, drag, g, song, snap) ?? n : n);
  // Every beat, lined up with bar 1 (src/core/grid.ts), a stronger line on each bar.
  const lines = gridLines(g.pps, song, width, 0);
  const picked = notes.find((n) => n.id === selected);
  const spot = picked && !drag ? bubbleSpot(g, picked, scrollX.current, viewW) : null;

  return (
    <View style={{ flexDirection: 'row', height, borderRadius: radius.sm, overflow: 'hidden', borderWidth: 1, borderColor: c.border, backgroundColor: c.bg }}>
      <View style={{ width: KEYS_W, height, borderRightWidth: 1, borderRightColor: c.border }}>
        {Array.from({ length: g.rows }, (_, i) => g.top - i).map((pitch) => (
          <Pressable
            key={pitch}
            accessibilityRole="button"
            accessibilityLabel={`Hear ${nameOf(pitch)}`}
            onPress={() => onKey(pitch)}
            style={pressDim({
              position: 'absolute',
              top: pitchToY(g, pitch),
              height: g.rowH,
              left: 0,
              width: isBlackKey(pitch) ? KEYS_W * 0.62 : KEYS_W,
              backgroundColor: isBlackKey(pitch) ? c.keyBlack : c.keyWhite,
              borderBottomWidth: 1,
              borderBottomColor: c.border,
              justifyContent: 'center',
              alignItems: 'flex-end',
              paddingRight: space.xs,
              zIndex: isBlackKey(pitch) ? 1 : 0,
            })}
          >
            {pitch % 12 === 0 ? <Text style={{ color: c.keyLabel, fontSize: size.micro, fontWeight: weight.semibold }}>{nameOf(pitch)}</Text> : null}
          </Pressable>
        ))}
      </View>
      <HeldScrollView
        ref={scroller}
        flag={sideways}
        horizontal
        showsHorizontalScrollIndicator
        scrollEventThrottle={32}
        onScroll={(e) => {
          scrollX.current = e.nativeEvent.contentOffset.x;
          if (selected) setScrolled(scrollX.current);
          onScroll(scrollX.current / g.pps);
        }}
        onLayout={(e) => setViewW(e.nativeEvent.layout.width)}
        style={{ flex: 1 }}
      >
        <View {...responder.panHandlers} style={{ width, height }}>
          <Pressable
            accessibilityLabel={mode === 'draw' ? 'Piano roll. Tap an empty square to add a note.' : mode === 'erase' ? 'Piano roll. Tap a note to delete it.' : 'Piano roll. Tap a note to pick it.'}
            onPress={(e) => {
              if (held.current || Date.now() - tookAt.current < TAP_AFTER_DRAG) return;
              const p = pressPosition(e);
              if (!Number.isFinite(p.x) || !Number.isFinite(p.y)) return;
              if (mode === 'select') return onSelect(null);
              if (mode === 'erase') {
                const hit = hitTest(notes, g, p.x, p.y);
                if (hit.kind !== 'empty') onErase(hit.id);
                return;
              }
              onTap(p.x, p.y, g);
            }}
            style={{ width, height }}
          >
            {Array.from({ length: g.rows }, (_, i) => g.top - i).map((pitch) => (
              <View key={pitch} pointerEvents="none" style={{ position: 'absolute', left: 0, width, top: pitchToY(g, pitch), height: g.rowH, backgroundColor: isBlackKey(pitch) ? c.surface : c.bg, borderBottomWidth: 1, borderBottomColor: c.border }} />
            ))}
            {lines.map((l) => (
              <View key={l.at} pointerEvents="none" style={{ position: 'absolute', left: l.at * g.pps, top: 0, width: 1, height, backgroundColor: l.bar ? c.inkFaint : c.border }} />
            ))}
            {loop ? (
              <View pointerEvents="none" style={{ position: 'absolute', left: loop.start * g.pps, width: (loop.end - loop.start) * g.pps, top: 0, height, backgroundColor: selectionWash(c), borderLeftWidth: stroke.ring, borderRightWidth: stroke.ring, borderColor: c.accent }} />
            ) : null}
            {notes.map((n0) => {
              const n = shown(n0);
              const r = noteRect(g, n);
              if (n.pitch < low || n.pitch > g.top) return null;
              const on = n0.id === selected;
              return (
                <View
                  key={n0.id}
                  pointerEvents="none"
                  accessibilityLabel={`${nameOf(n.pitch)} note${on ? ', picked' : ''}`}
                  style={{
                    position: 'absolute',
                    left: r.x,
                    top: r.y + 1,
                    width: r.w,
                    height: r.h - 2,
                    borderRadius: radius.xs,
                    backgroundColor: c.accent,
                    opacity: 0.45 + 0.55 * (n.velocity / 127),
                    borderWidth: on ? stroke.ring : 0,
                    borderColor: c.ink,
                  }}
                >
                  <View style={{ position: 'absolute', right: 1, top: 2, bottom: 2, width: 3, borderRadius: radius.xxs, backgroundColor: c.onAccent, opacity: 0.6 }} />
                </View>
              );
            })}
            {position * g.pps <= width ? <View pointerEvents="none" style={{ position: 'absolute', left: position * g.pps - 1, top: 0, width: 2, height, backgroundColor: c.playhead }} /> : null}
          </Pressable>
        </View>
      </HeldScrollView>
      {spot ? <NoteBubble left={KEYS_W + 1 + spot.left} top={spot.top} onDuplicate={onDuplicate} onDelete={onDelete} /> : null}
    </View>
  );
}
