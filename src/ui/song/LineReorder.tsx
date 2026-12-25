import * as Haptics from 'expo-haptics';
import React, { useEffect, useMemo, useRef, useSyncExternalStore, type ReactNode } from 'react';
import { Platform, View, type GestureResponderEvent, type HostInstance, type ViewStyle } from 'react-native';
import { lineUnder, roomFor, slotFor, unitAt, type LineUnit } from '../../core/lineMove';
import { radius, shadow, space } from '../theme';
import type { DragStore } from './ChordDrag';
import { fingerAt } from './fingerAt';

/**
 * Touch and hold a line of the lyrics, or a section's heading, then drag it to move it: the line follows the
 * finger, room for it opens where it would land (`slotFor` and `roomFor`, src/core/lineMove.ts), and the blocks it leaves
 * and enters close and open around it. A heading takes its section's whole block with it. The lyrics scroll when it is held near their top or bottom, and are
 * held still by touch until it is let go (`DragStore`, ChordDrag.tsx). The raw touch events carry it, not a
 * responder, so a tap on a line, a chord, a dot or a rhyme letter works as before; only a finger that stays put is a hold.
 */

/** How long a finger stays put before the line lifts, and how far it can wander meanwhile before it is a scroll instead. */
const HOLD_MS = 350;
const WANDER = 8;

/** What's between two lines and between two blocks (LyricBlock.tsx, ChordSheet.tsx), which goes with the lifted one. */
export const GAP: Record<Kind, number> = { line: space.xs, section: space.xsm };

interface Box {
  y: number;
  h: number;
}

/** What's carried, and what makes room for it: lines among lines, or a section's block among blocks (known by its heading's line). */
type Kind = 'line' | 'section';

interface Lift {
  kind: Kind;
  unit: LineUnit;
  dy: number;
  slot: number;
  /** What the lifted line or block took up, the gap after it included; 0 until it's measured. */
  room: number;
}

const tick = () => {
  if (Platform.OS === 'ios') void Haptics.selectionAsync();
};

export interface LineReorder {
  register(kind: Kind, line: number, node: HostInstance | null): void;
  handlers(line: number): { onTouchStart: (e: GestureResponderEvent) => void; onTouchMove: (e: GestureResponderEvent) => void; onTouchEnd: () => void; onTouchCancel: () => void } | undefined;
  /** Whether a lift ended a moment ago, so the tap that follows it isn't a tap. */
  justDropped(): boolean;
  subscribe(listener: () => void): () => void;
  /** How far the lifted line or block is moved on screen, to stay under the finger. */
  offsetOf(kind: Kind, line: number): number;
  /** The room before and after a line or block: opened where the lifted one would land, and closed where it was. */
  roomBefore(kind: Kind, line: number): number;
  roomAfter(kind: Kind, line: number): number;
  isLifted(kind: Kind, line: number): boolean;
  /** The first line of what is lifted, or -1. */
  liftedFrom(): number;
}

export function useLineReorder({ lyrics, enabled, drag, onMove }: { lyrics: string; enabled: boolean; drag: DragStore | null; onMove: (unit: LineUnit, slot: number) => void }): LineReorder {
  const latest = useRef({ lyrics, enabled, drag, onMove });
  latest.current = { lyrics, enabled, drag, onMove };
  return useMemo(() => {
    const nodes: Record<Kind, Map<number, HostInstance>> = { line: new Map(), section: new Map() };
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
    // The line or block the lifted one's room opens beside.
    const opens = () => (lift ? roomFor(total(), lift.unit, lift.slot, nodes[lift.kind].keys()) : null);
    const holds = (kind: Kind, line: number) => !!lift && lift.kind === kind && line === lift.unit.from;
    // Where the finger is over the lines that aren't lifted, and so the slot it would land in.
    const place = () => {
      if (!lift) return;
      const { unit } = lift;
      const others = new Map([...boxes].filter(([line]) => line < unit.from || line >= unit.from + unit.count));
      const over = lineUnder(others, finger);
      const after = over ? over.after : finger >= Math.min(Infinity, ...[...others.values()].map((b) => b.y));
      const slot = slotFor(latest.current.lyrics, unit, over ? over.line : null, after);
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
      nodes.line.forEach((node, l) => node.measureInWindow((_x, y, _w, h) => boxes.set(l, { y, h })));
      const kind: Kind = nodes.section.has(line) ? 'section' : 'line';
      lift = { kind, unit, dy: 0, slot: unit.from, room: 0 };
      nodes[kind].get(line)?.measureInWindow((_x, _y, _w, h) => {
        if (!lift || lift.unit.from !== unit.from) return;
        lift = { ...lift, room: h + GAP[kind] };
        emit();
      });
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
      register(kind, line, node) {
        if (node) nodes[kind].set(line, node);
        else nodes[kind].delete(line);
      },
      handlers(line) {
        const l = latest.current;
        if (!l.enabled || !l.drag || !unitAt(l.lyrics, line)) return undefined;
        return {
          onTouchStart: (e) => {
            cancelPending();
            if (e.nativeEvent.touches.length !== 1) return;
            const { x, y } = fingerAt(e);
            finger = y;
            pending = {
              x,
              y,
              timer: setTimeout(() => {
                pending = null;
                start(line);
              }, HOLD_MS),
            };
          },
          onTouchMove: (e) => {
            const { x, y } = fingerAt(e);
            finger = y;
            if (pending && (Math.abs(x - pending.x) > WANDER || Math.abs(y - pending.y) > WANDER)) cancelPending();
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
      offsetOf(kind, line) {
        if (!lift || !holds(kind, line)) return 0;
        // Room opened above it pushes it down by as much.
        const at = opens();
        return lift.dy - (at && at.line < lift.unit.from ? lift.room : 0);
      },
      roomBefore(kind, line) {
        const at = lift?.kind === kind ? opens() : null;
        return lift && at?.side === 'before' && at.line === line ? lift.room : 0;
      },
      roomAfter(kind, line) {
        const at = lift?.kind === kind ? opens() : null;
        if (!lift || !at) return 0;
        if (holds(kind, line)) return -lift.room;
        return at.side === 'after' && at.line === line ? lift.room : 0;
      },
      isLifted: holds,
      liftedFrom: () => (lift ? lift.unit.from : -1),
    };
  }, []);
}

/** What a line or a section's block takes on while something is carried: moved with the finger when it's the lifted one, and room beside it when that would land there. */
export function useReorderable(reorder: LineReorder | undefined, kind: Kind, line: number, corner: number): { ref: React.RefObject<HostInstance | null>; style: ViewStyle } {
  const ref = useRef<HostInstance>(null);
  const subscribe = reorder?.subscribe ?? noSubscribe;
  const offset = useSyncExternalStore(subscribe, () => reorder?.offsetOf(kind, line) ?? 0);
  const before = useSyncExternalStore(subscribe, () => reorder?.roomBefore(kind, line) ?? 0);
  const after = useSyncExternalStore(subscribe, () => reorder?.roomAfter(kind, line) ?? 0);
  const lifted = useSyncExternalStore(subscribe, () => reorder?.isLifted(kind, line) ?? false);
  useEffect(() => {
    if (!reorder || line < 0) return;
    reorder.register(kind, line, ref.current);
    return () => reorder.register(kind, line, null);
  }, [reorder, kind, line]);
  return {
    ref,
    style: {
      transform: offset ? [{ translateY: offset }] : undefined,
      marginTop: before,
      marginBottom: after,
      zIndex: lifted ? 10 : 0,
      ...(lifted ? { borderRadius: corner, ...shadow.lift } : null),
    },
  };
}

const noSubscribe = () => () => undefined;

/** One line of the sheet, which can be lifted. `back` is what it's on, which it keeps behind it while it's carried over the other lines. */
export function ReorderRow({ reorder, line, back, children }: { reorder: LineReorder; line: number; back: string; children: ReactNode }) {
  const { ref, style } = useReorderable(reorder, 'line', line, radius.sm);
  const lifted = useSyncExternalStore(reorder.subscribe, () => reorder.isLifted('line', line));
  return (
    <View ref={ref} collapsable={false} {...reorder.handlers(line)} style={[style, lifted ? { backgroundColor: back } : null]}>
      {children}
    </View>
  );
}
