import React, { createContext, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { PanResponder, View, type ScrollViewInstance, type ScrollViewProps, type StyleProp, type ViewStyle } from 'react-native';
import { edgeScrollStep } from '../core/edgeScroll';
import { dropIndex } from '../core/order';
import { Icon, tap } from './kit';
import { HeldScrollView, ScrollHoldContext, useHoldFlag, useScrollHold } from './song/ScrollHold';
import { useColors } from './theme';

/**
 * A list put in order by dragging its rows by a handle: a track's effects, a setlist's songs and breaks, an
 * album's songs. The row follows the finger and the others move aside to show where it lands (`dropIndex`,
 * src/core/order.ts). Each row is a `DragRow` holding a `DragGrip`; a whole screen of them scrolls in a
 * `DragScrollView`, which holds still under the drag and moves on when the row is held near its top or bottom.
 */
export interface DragRows {
  /** How far a row is moved on screen while one is dragged. */
  offsetOf(id: string): number;
  isLifted(id: string): boolean;
  measured(id: string, height: number): void;
  move(id: string, dy: number): void;
  /** Where it was let go, or null when the drag was taken away. */
  drop(id: string, dy: number | null): void;
}

/** `ids` are the rows top to bottom; `onMove` gets the places a row was dragged from and to, once it's let go somewhere else. */
export function useDragRows(ids: readonly string[], onMove: (from: number, to: number) => void): DragRows {
  const [drag, setDrag] = useState<{ id: string; dy: number } | null>(null);
  const heights = useRef(new Map<string, number>());
  const list = () => ids.map((id) => heights.current.get(id) ?? 0);
  const from = drag ? ids.indexOf(drag.id) : -1;
  const to = drag ? dropIndex(list(), from, drag.dy) : -1;
  return {
    offsetOf(id) {
      const i = ids.indexOf(id);
      if (!drag || from < 0) return 0;
      if (i === from) return drag.dy;
      const room = heights.current.get(drag.id) ?? 0;
      if (from < to && i > from && i <= to) return -room;
      if (to < from && i >= to && i < from) return room;
      return 0;
    },
    isLifted: (id) => drag?.id === id,
    measured: (id, height) => void heights.current.set(id, height),
    move: (id, dy) => setDrag({ id, dy }),
    drop(id, dy) {
      setDrag(null);
      const at = ids.indexOf(id);
      if (dy === null || at < 0) return;
      const landed = dropIndex(list(), at, dy);
      if (landed !== at) onMove(at, landed);
    },
  };
}

export function DragRow({ rows, id, style, children }: { rows: DragRows; id: string; style?: StyleProp<ViewStyle>; children: ReactNode }) {
  const c = useColors();
  const lifted = rows.isLifted(id);
  return (
    <View
      onLayout={(e) => rows.measured(id, e.nativeEvent.layout.height)}
      style={[style, { transform: [{ translateY: rows.offsetOf(id) }], zIndex: lifted ? 1 : 0, backgroundColor: lifted ? c.surface : undefined, opacity: lifted ? 0.92 : 1 }]}
    >
      {children}
    </View>
  );
}

/** The handle a row is dragged by. What it's in holds still while it's held. VoiceOver moves the row a place at a time instead (`onStep`). */
export function DragGrip({ rows, id, name, hint, color, onStep }: { /** On a block in a track's color, the ink that shows on it. */ color?: string; rows: DragRows; id: string; name: string; hint: string; onStep: (by: -1 | 1) => void }) {
  const c = useColors();
  const hold = useScrollHold('down');
  const edge = useContext(EdgeContext);
  const latest = useRef({ rows, id, edge });
  latest.current = { rows, id, edge };
  const responder = useMemo(() => {
    // Where the finger is in the window, how far it has gone, and how far the list has scrolled under it since.
    let finger = 0;
    let gone = 0;
    let scrolled = 0;
    const place = () => latest.current.rows.move(latest.current.id, gone + scrolled);
    const end = (dropped: boolean) => {
      hold(false);
      latest.current.edge?.stop();
      latest.current.rows.drop(latest.current.id, dropped ? gone + scrolled : null);
    };
    return PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: () => true,
      onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: (_e, g) => {
        hold(true);
        tap();
        finger = g.y0;
        gone = 0;
        scrolled = 0;
        latest.current.edge?.start(
          () => finger,
          (by) => {
            scrolled += by;
            place();
          },
        );
        place();
      },
      onPanResponderMove: (_e, g) => {
        finger = g.moveY;
        gone = g.dy;
        place();
      },
      onPanResponderRelease: (_e, g) => {
        gone = g.dy;
        end(true);
      },
      onPanResponderTerminate: () => end(false),
    });
  }, [hold]);
  // Gone mid-drag (its row was taken out on another device): the list must not go on scrolling.
  useEffect(() => () => latest.current.edge?.stop(), []);
  return (
    <View
      {...responder.panHandlers}
      accessible
      accessibilityLabel={`Move ${name}`}
      accessibilityHint={hint}
      accessibilityActions={[
        { name: 'earlier', label: 'Move earlier' },
        { name: 'later', label: 'Move later' },
      ]}
      onAccessibilityAction={(e) => onStep(e.nativeEvent.actionName === 'earlier' ? -1 : 1)}
      style={{ width: 36, height: 44, alignItems: 'center', justifyContent: 'center' }}
    >
      <Icon name="line.3.horizontal" color={color ?? c.inkFaint} size={16} fallback="≡" />
    </View>
  );
}

/** Scrolls the list while the finger is near its top or bottom, saying how far it went each time. */
interface EdgeScroll {
  start(fingerY: () => number, onScrolled: (by: number) => void): void;
  stop(): void;
}

const EdgeContext = createContext<EdgeScroll | null>(null);

/** How near the top or bottom a row is held to scroll the list, and how far it goes each tick at the edge. */
const EDGE = 72;
const MAX_STEP = 14;

/** A screen's scroll view with rows to drag in it. */
export function DragScrollView({ onScroll, onContentSizeChange, onLayout, children, ...props }: Omit<ScrollViewProps, 'scrollEnabled'>) {
  const flag = useHoldFlag();
  const holds = useMemo(() => ({ down: flag.set, across: () => undefined }), [flag]);
  const view = useRef<ScrollViewInstance>(null);
  const at = useRef({ y: 0, view: 0, content: 0 });
  const edge = useMemo<EdgeScroll & { scrolled(y: number): void }>(() => {
    let timer: ReturnType<typeof setInterval> | null = null;
    let told: ((by: number) => void) | null = null;
    return {
      start(fingerY, onScrolled) {
        if (timer) clearInterval(timer);
        told = onScrolled;
        let box: { top: number; bottom: number } | null = null;
        view.current?.measureInWindow?.((_x, y, _w, h) => (box = { top: y, bottom: y + h }));
        timer = setInterval(() => {
          if (!box) return;
          const step = edgeScrollStep(fingerY(), box.top, box.bottom, EDGE, MAX_STEP);
          const { y, view: seen, content } = at.current;
          const to = Math.max(0, Math.min(Math.max(0, content - seen), y + step));
          if (to !== y) view.current?.scrollTo({ y: to, animated: false });
        }, 16);
      },
      stop() {
        if (timer) clearInterval(timer);
        timer = null;
        told = null;
      },
      scrolled(y) {
        const by = y - at.current.y;
        at.current.y = y;
        if (by !== 0) told?.(by);
      },
    };
  }, []);
  useEffect(() => () => edge.stop(), [edge]);
  return (
    <ScrollHoldContext.Provider value={holds}>
      <EdgeContext.Provider value={edge}>
        <HeldScrollView
          {...props}
          ref={view}
          flag={flag}
          scrollEventThrottle={16}
          onScroll={(e) => {
            edge.scrolled(e.nativeEvent.contentOffset.y);
            onScroll?.(e);
          }}
          onLayout={(e) => {
            at.current.view = e.nativeEvent.layout.height;
            onLayout?.(e);
          }}
          onContentSizeChange={(w, h) => {
            at.current.content = h;
            onContentSizeChange?.(w, h);
          }}
        >
          {children}
        </HeldScrollView>
      </EdgeContext.Provider>
    </ScrollHoldContext.Provider>
  );
}
