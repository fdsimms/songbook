import React, { useMemo, useRef } from 'react';
import { PanResponder, View } from 'react-native';
import { drawnLoudness, loudnessAt, loudnessBarAt, loudnessBars, turnedLoudness } from '../../core/noteView';
import type { Note } from '../../core/types';
import { radius, useColors } from '../theme';
import { turnedWith, type NoteEntry } from './useNoteEntry';

/** How far sideways a finger goes, in points, before it's drawing across the notes and not turning the one it landed on. */
const DRAW_FROM = 10;

/** A finger on the row: where it landed, the note it landed on, the notes as they were then, and once it's drawing, where it was last. */
interface Held {
  x: number;
  y: number;
  id: string | null;
  notes: readonly Note[];
  drawnTo: { x: number; y: number } | null;
  to: Map<string, number>;
}

/**
 * Each note's loudness as a bar under the piano roll (NotePianoRoll.tsx). Drag one up or down, and the other picked notes
 * go with it when it's one of them. Drag across them to draw a line, which each note it goes over is as loud as: only
 * the picked ones, while some are picked in Select. The notes themselves pale and darken as it's drawn, and it's all one
 * edit when the finger lifts. The same as the picked note's number, so VoiceOver passes it by.
 */
export function LoudnessRow({ entry: e, pps, height, from, to, picked }: { entry: NoteEntry; pps: number; height: number; /** What's drawn of it, in points across. */ from: number; to: number; picked: ReadonlySet<string> }) {
  const c = useColors();
  const { notes, color } = e;
  const bars = useMemo(() => loudnessBars(notes, pps), [notes, pps]);
  const latest = useRef({ entry: e, bars, height });
  latest.current = { entry: e, bars, height };
  const held = useRef<Held | null>(null);
  const responder = useMemo(() => {
    const show = (h: Held, to: Map<string, number>) => {
      h.to = to;
      latest.current.entry.drawLoudness(to);
    };
    const turn = (h: Held, id: string, y: number) => show(h, turnedLoudness(h.notes, turnedWith(latest.current.entry.picked, id), id, loudnessAt(y, latest.current.height)));
    const letGo = () => {
      held.current = null;
      latest.current.entry.drawLoudness(null);
    };
    return PanResponder.create({
      onStartShouldSetPanResponder: (ev) => {
        const { entry: now, bars: b } = latest.current;
        if (now.gridMove.open) return false;
        const { locationX: x, locationY: y } = ev.nativeEvent;
        held.current = { x, y, id: loudnessBarAt(b, x), notes: now.notes, drawnTo: null, to: new Map() };
        return true;
      },
      onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: () => {
        const h = held.current;
        if (!h?.id) return;
        latest.current.entry.pickToTurn(h.id);
        turn(h, h.id, h.y);
      },
      onPanResponderMove: (_ev, s) => {
        const h = held.current;
        if (!h) return;
        const at = { x: h.x + s.dx, y: h.y + s.dy };
        const { entry: now, bars: b, height: tall } = latest.current;
        if (!h.drawnTo) {
          if (Math.abs(s.dx) < DRAW_FROM) return void (h.id && turn(h, h.id, at.y));
          // What it did to the one note is taken back: the line starts over from where the finger landed.
          h.to = new Map();
          h.drawnTo = { x: h.x, y: h.y };
          now.pickToDraw();
        }
        const only = now.mode === 'select' && now.picked.length > 0 ? new Set(now.picked) : null;
        show(h, new Map([...h.to, ...drawnLoudness(b, h.drawnTo, at, tall, only)]));
        h.drawnTo = at;
      },
      onPanResponderRelease: () => {
        const h = held.current;
        letGo();
        if (h && h.to.size > 0) latest.current.entry.setLoudness(h.to, h.drawnTo ? null : h.id);
      },
      onPanResponderTerminate: letGo,
    });
  }, []);
  return (
    <View {...responder.panHandlers} accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={{ flex: 1, cursor: 'ns-resize' as never }}>
      {bars.map((b) =>
        b.x + b.w < from || b.x > to ? null : (
          <View key={b.id} pointerEvents="none" style={{ position: 'absolute', left: b.x + 2, bottom: 0, width: b.w, height: Math.max(3, (b.velocity / 127) * height), borderTopLeftRadius: radius.xxs, borderTopRightRadius: radius.xxs, backgroundColor: picked.has(b.id) ? c.ink : color }} />
        ),
      )}
    </View>
  );
}
