import * as Haptics from 'expo-haptics';
import React, { useEffect, useMemo, useRef, useSyncExternalStore, type ReactNode } from 'react';
import { Platform, View, type GestureResponderEvent, type HostInstance } from 'react-native';
import { givesWay, slotFor, unitAt, type LineUnit } from '../../core/lineMove';
import { radius, space, useColors } from '../theme';
import type { DragStore } from './ChordDrag';

/**
 * Touch and hold a line of the lyrics, or a section's heading, then drag it to move it: the line follows the
 * finger, the lines it passes give way, and where it would land is src/core/lineMove.ts (`slotFor`). A
 * heading takes its section's lines with it. The lyrics scroll when it is held near their top or bottom, and are
 * held still by touch until it is let go (`DragStore`, ChordDrag.tsx). The raw touch events carry it, not a
 * responder, so a tap on a line, a chord, a dot or a rhyme letter works as before; only a finger that stays put is a hold.
 */

/** How long a finger stays put before the line lifts, and how far it can wander meanwhile before it is a scroll instead. */
const HOLD_MS = 350;
const WANDER = 8;

interface Box {
  y: number;
  h: number;
}

interface Lift {
  unit: LineUnit;
  dy: number;
  slot: number;
  /** How far a line gives way: the lifted lines' height and the gap between lines. */
  room: number;
}

const tick = () => {
  if (Platform.OS === 'ios') void Haptics.selectionAsync();
};

export interface LineReorder {
  register(line: number, node: HostInstance | null): void;
  handlers(line: number): { onTouchStart: (e: GestureResponderEvent) => void; onTouchMove: (e: GestureResponderEvent) => void; onTouchEnd: () => void; onTouchCancel: () => void } | undefined;
  /** Whether a lift ended a moment ago, so the tap that follows it isn't a tap. */
  justDropped(): boolean;
  subscribe(listener: () => void): () => void;
  /** How far line `line` is moved on screen: the lifted lines by the finger, the lines that give way by `room`. */
  offsetOf(line: number): number;
  isLifted(line: number): boolean;
  /** The first line of what is lifted, or -1. */
  liftedFrom(): number;
}

export function useLineReorder({ lyrics, enabled, drag, onMove }: { lyrics: string; enabled: boolean; drag: DragStore | null; onMove: (unit: LineUnit, slot: number) => void }): LineReorder {
  const latest = useRef({ lyrics, enabled, drag, onMove });
  latest.current = { lyrics, enabled, drag, onMove };
  return useMemo(() => {
    const nodes = new Map<number, HostInstance>();
    const boxes = new Map<number, Box>();
    const listeners = new Set<() => void>();
    let lift: Lift | null = null;
    let pending: { x: number; y: number; timer: ReturnType<typeof setTimeout> } | null = null;
    let startY = 0;
    let finger = 0;
    let scrolled = 0;
    let endedAt = 0;
    let unwatch: (() => void) | null = null;
    const emit = () => listeners.forEach((l) => l());
    const total = () => latest.current.lyrics.split('\n').length;
    const cancelPending = () => {
      if (pending) clearTimeout(pending.timer);
      pending = null;
    };
    // Where the finger is over the lines that aren't lifted, and so the slot it would land in.
    const place = () => {
      if (!lift) return;
      const { unit } = lift;
      let over: number | null = null;
      let after = false;
      let top = Infinity;
      boxes.forEach((b, line) => {
        if (line >= unit.from && line < unit.from + unit.count) return;
        top = Math.min(top, b.y);
        if (finger >= b.y && finger < b.y + b.h) {
          over = line;
          after = finger > b.y + b.h / 2;
        }
      });
      if (over === null) after = finger >= top;
      const slot = slotFor(latest.current.lyrics, unit, over, after);
      if (slot !== lift.slot) tick();
      lift = { ...lift, dy: finger - startY + scrolled, slot };
      emit();
    };
    const finish = (drop: boolean) => {
      cancelPending();
      if (!lift) return;
      const { unit, slot } = lift;
      lift = null;
      unwatch?.();
      unwatch = null;
      latest.current.drag?.stopEdgeScroll();
      latest.current.drag?.hold(false);
      endedAt = Date.now();
      emit();
      if (drop) {
        tick();
        latest.current.onMove(unit, slot);
      }
    };
    const start = (line: number) => {
      const { lyrics: text, drag: store } = latest.current;
      const unit = unitAt(text, line);
      if (!unit) return;
      boxes.clear();
      scrolled = 0;
      startY = finger;
      nodes.forEach((node, l) => node.measureInWindow((_x, y, _w, h) => boxes.set(l, { y, h })));
      lift = { unit, dy: 0, slot: unit.from, room: 0 };
      // The first line's top to the last line's bottom, once the boxes are measured, and the gap that follows it.
      setTimeout(() => {
        if (!lift) return;
        const first = boxes.get(unit.from);
        const last = boxes.get(unit.from + unit.count - 1);
        if (first && last) lift = { ...lift, room: last.y + last.h - first.y + space.xs };
        emit();
      }, 50);
      store?.hold(true);
      store?.startEdgeScroll(() => finger);
      unwatch = store?.watchScroll((by) => {
        scrolled += by;
        boxes.forEach((b, l) => boxes.set(l, { ...b, y: b.y - by }));
        place();
      }) ?? null;
      tick();
      emit();
    };
    return {
      register(line, node) {
        if (node) nodes.set(line, node);
        else nodes.delete(line);
      },
      handlers(line) {
        const l = latest.current;
        if (!l.enabled || !l.drag || !unitAt(l.lyrics, line)) return undefined;
        return {
          onTouchStart: (e) => {
            cancelPending();
            if (e.nativeEvent.touches.length !== 1) return;
            const { pageX, pageY } = e.nativeEvent;
            finger = pageY;
            pending = {
              x: pageX,
              y: pageY,
              timer: setTimeout(() => {
                pending = null;
                start(line);
              }, HOLD_MS),
            };
          },
          onTouchMove: (e) => {
            const { pageX, pageY } = e.nativeEvent;
            finger = pageY;
            if (pending && (Math.abs(pageX - pending.x) > WANDER || Math.abs(pageY - pending.y) > WANDER)) cancelPending();
            if (lift) place();
          },
          onTouchEnd: () => finish(true),
          onTouchCancel: () => finish(false),
        };
      },
      justDropped: () => Date.now() - endedAt < 300,
      subscribe: (listener) => {
        listeners.add(listener);
        return () => void listeners.delete(listener);
      },
      offsetOf(line) {
        if (!lift) return 0;
        if (line >= lift.unit.from && line < lift.unit.from + lift.unit.count) return lift.dy;
        const way = givesWay(total(), lift.unit, lift.slot, line);
        return way === 'down' ? lift.room : way === 'up' ? -lift.room : 0;
      },
      isLifted: (line) => !!lift && line >= lift.unit.from && line < lift.unit.from + lift.unit.count,
      liftedFrom: () => (lift ? lift.unit.from : -1),
    };
  }, []);
}

/** One line of the sheet, which can be lifted: it moves with the finger when it is the lifted one, and gives way when another passes. */
export function ReorderRow({ reorder, line, children }: { reorder: LineReorder; line: number; children: ReactNode }) {
  const c = useColors();
  const ref = useRef<HostInstance>(null);
  const offset = useSyncExternalStore(reorder.subscribe, () => reorder.offsetOf(line));
  const lifted = useSyncExternalStore(reorder.subscribe, () => reorder.isLifted(line));
  useEffect(() => {
    reorder.register(line, ref.current);
    return () => reorder.register(line, null);
  }, [reorder, line]);
  const handlers = reorder.handlers(line);
  return (
    <View
      ref={ref}
      collapsable={false}
      {...handlers}
      style={{
        transform: offset ? [{ translateY: offset }] : undefined,
        zIndex: lifted ? 10 : 0,
        ...(lifted ? { backgroundColor: c.bg, borderRadius: radius.sm, shadowColor: '#000', shadowOpacity: 0.3, shadowRadius: 10, shadowOffset: { width: 0, height: 5 }, elevation: 8 } : null),
      }}
    >
      {children}
    </View>
  );
}
