import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Reanimated from 'react-native-reanimated';
import { Animated, PanResponder, Platform, Text, View, useWindowDimensions, type HostInstance } from 'react-native';
import { inPaintGutter, rowAtY, rowsBetween, swipeSelects, toggled, withSelected, type RowBand } from '../core/selection';
import { Button, Icon, tap } from './kit';
import { size, space, stroke, useColors, weight } from './theme';
import { rise, sink } from './motion';

/**
 * Picking several rows to delete at once, for a list of takes, scraps or songs. Swipe a row left to start,
 * with that row picked (the same gesture as dundundun's lists); tap rows to pick or drop them, or drag
 * down the column of dots at the right edge to paint a run of them. The bar at the bottom says how many
 * and deletes them.
 */

/** The state of a selection: whether it is on, and which ids are picked. */
export function useRowSelection() {
  const [selecting, setSelecting] = useState(false);
  const [ids, setIds] = useState<ReadonlySet<string>>(new Set());
  // True while a finger is painting, so the list under it doesn't scroll.
  const [painting, setPainting] = useState(false);
  const start = useCallback((id: string) => {
    setSelecting(true);
    setIds(new Set([id]));
  }, []);
  const toggle = useCallback((id: string) => setIds((prev) => toggled(prev, id)), []);
  // A value, not a flip: a paint gesture sets a whole run to one state faster than React renders.
  const set = useCallback((id: string, picked: boolean) => setIds((prev) => (prev.has(id) === picked ? prev : withSelected(prev, id, picked))), []);
  const stop = useCallback(() => {
    setSelecting(false);
    setIds(new Set());
    setPainting(false);
  }, []);
  const all = useCallback((every: string[]) => setIds(new Set(every)), []);
  const none = useCallback(() => setIds(new Set()), []);
  return { selecting, ids, painting, setPainting, start, toggle, set, stop, all, none };
}

/** How far the row's panel shows. Every swipe stops here. */
const PANEL = 80;
/** The row moves this many times slower than the finger, so the panel grows in rather than appearing. */
const FRICTION = 2;
/** Finger travel at which letting go starts selecting: half the panel, as `FRICTION` counts it. */
const ARM_AT = (PANEL / 2) * FRICTION;

/**
 * A row that selects on a swipe left. The row springs straight back and selecting starts a frame later,
 * so the spring isn't held up by the render that selecting causes. Stays mounted when `enabled` is
 * false: swapping it for a bare View would remount the row.
 */
export function SwipeToSelect({
  enabled,
  onSelect,
  background,
  radius,
  children,
}: {
  enabled: boolean;
  onSelect: () => void;
  /** What the row slides over the panel in: the color of what is behind the list. The card color by default. */
  background?: string;
  /**
   * For a row that is a rounded card of its own: the card's corner radius. The panel takes the same radius on
   * its outer corners and runs in under the card, so it reads as the card's other half, with no gap at the
   * card's rounded edge. The row is then not opaque, so `background` is ignored.
   */
  radius?: number;
  children: React.ReactNode;
}) {
  const c = useColors();
  const x = useRef(new Animated.Value(0)).current;
  const armed = useRef(false);
  const latest = useRef({ enabled, onSelect });
  latest.current = { enabled, onSelect };
  const pan = useMemo(() => {
    const back = () => Animated.spring(x, { toValue: 0, useNativeDriver: true, bounciness: 0, speed: 20 }).start();
    return PanResponder.create({
      // Mostly sideways, so a vertical scroll that wanders a little still scrolls.
      onMoveShouldSetPanResponder: (_e, g) => latest.current.enabled && g.dx < -10 && Math.abs(g.dx) > Math.abs(g.dy) * 2,
      onPanResponderTerminationRequest: () => false,
      onPanResponderMove: (_e, g) => {
        x.setValue(Math.max(-PANEL, g.dx / FRICTION));
        // One tick when the swipe crosses the line where letting go selects, and one if it comes back.
        const now = swipeSelects(g.dx, ARM_AT);
        if (now !== armed.current) {
          armed.current = now;
          tap();
        }
      },
      onPanResponderRelease: (_e, g) => {
        const go = swipeSelects(g.dx, ARM_AT);
        armed.current = false;
        back();
        if (go) requestAnimationFrame(() => latest.current.onSelect());
      },
      onPanResponderTerminate: () => {
        armed.current = false;
        back();
      },
    });
  }, [x]);
  return (
    <View>
      <Animated.View
        pointerEvents="none"
        style={[
          { position: 'absolute', top: 0, bottom: 0, right: 0, width: PANEL, backgroundColor: c.accent, alignItems: 'center', justifyContent: 'center' },
          // Under a rounded card the panel would show in the card's corners at rest, so it only appears once the card moves.
          radius !== undefined && {
            width: PANEL + radius,
            paddingLeft: radius,
            borderTopRightRadius: radius,
            borderBottomRightRadius: radius,
            opacity: x.interpolate({ inputRange: [-2, 0], outputRange: [1, 0], extrapolate: 'clamp' }),
          },
        ]}
      >
        <Icon name="checkmark.circle" color={c.onAccent} size={24} fallback="✓" />
      </Animated.View>
      {/* Opaque, since it slides over the panel, unless the row is a rounded card that shows the panel in its corners. */}
      <Animated.View style={{ backgroundColor: radius !== undefined ? undefined : background ?? c.surface, transform: [{ translateX: x }] }} {...pan.panHandlers}>
        {children}
      </Animated.View>
    </View>
  );
}

const DOT = 22;

/** The circle at a row's right edge: an empty ring while the row isn't picked, a filled one when it is. */
export function SelectionDot({ picked, onColor }: { picked: boolean; /** On a song's own color, where the accent would not show. */ onColor?: boolean }) {
  const c = useColors();
  const ring = onColor ? c.onColor : c.accent;
  // Picked is the filled check every list that picks several uses (kit's `Mark`); its check is cut out, so on a song's color the color shows through.
  return (
    <View
      accessible={false}
      importantForAccessibility="no-hide-descendants"
      style={{ width: DOT, height: DOT, borderRadius: DOT / 2, borderWidth: picked ? 0 : stroke.ring, borderColor: onColor ? 'rgba(255, 255, 255, 0.75)' : c.inkFaint, alignItems: 'center', justifyContent: 'center' }}
    >
      {picked ? <Icon name="checkmark.circle.fill" color={ring} size={DOT} fallback="\u2611" /> : null}
    </View>
  );
}

/**
 * Wraps the card of rows so that, while selecting, a drag down the dots paints a run of rows. The
 * first row the finger lands on decides whether the run picks or drops, and every row after it is set to
 * match. A touch in the dot column is claimed on touch-down: a native scroll can't be taken back once it
 * starts, so deciding later would let the list scroll out from under the paint. That also makes a tap on
 * a dot a one-row paint. Everywhere else the list scrolls as it always does.
 *
 * Rows say where they are with `rowLayout(id)` on their own wrapper (their top and height inside the
 * card, which this wraps and which sits at its top), and the card's place in the window is measured
 * when a touch starts, so the scroll position never has to be reconciled.
 */
export function PaintList({
  enabled,
  picked,
  setPicked,
  onPainting,
  offset,
  style,
  children,
}: {
  enabled: boolean;
  picked: ReadonlySet<string>;
  setPicked: (id: string, picked: boolean) => void;
  onPainting: (painting: boolean) => void;
  /**
   * For a list that scrolls inside this wrapper rather than being wrapped by it (a FlatList): how far it is
   * scrolled, read when a touch starts. Rows then say where they are in the list's content, and the scroll
   * is taken off. A list that scrolls this wrapper's own parent (a card in a ScrollView) leaves it out.
   */
  offset?: () => number;
  style?: object;
  children: (rowLayout: (id: string) => (e: { nativeEvent: { layout: { y: number; height: number } } }) => void) => React.ReactNode;
}) {
  const box = useRef<HostInstance>(null);
  const edge = useRef({ x: 0, width: 0 });
  const rows = useRef(new Map<string, { y: number; height: number }>());
  const layouts = useRef(new Map<string, (e: { nativeEvent: { layout: { y: number; height: number } } }) => void>());
  const rowLayout = useCallback((id: string) => {
    let fn = layouts.current.get(id);
    if (!fn) {
      fn = (e) => rows.current.set(id, { y: e.nativeEvent.layout.y, height: e.nativeEvent.layout.height });
      layouts.current.set(id, fn);
    }
    return fn;
  }, []);

  const measure = useCallback(() => {
    box.current?.measureInWindow((x, _y, width) => {
      if (Number.isFinite(x) && Number.isFinite(width)) edge.current = { x, width };
    });
  }, []);
  const { width: windowWidth, height: windowHeight } = useWindowDimensions();
  useEffect(() => {
    const frame = requestAnimationFrame(measure);
    return () => cancelAnimationFrame(frame);
  }, [windowWidth, windowHeight, enabled, measure]);

  const latest = useRef({ enabled, picked, setPicked, onPainting, offset });
  latest.current = { enabled, picked, setPicked, onPainting, offset };

  const pan = useMemo(() => {
    let painting = false;
    let value: boolean | null = null;
    let last: string | null = null;
    let done = new Set<string>();
    let bands: RowBand[] = [];
    let pendingY: number | null = null;
    let gesture = 0;

    const paintAt = (pageY: number) => {
      const id = rowAtY(bands, pageY);
      if (id === null) {
        // Not measured yet, or off the ends of the list: held so a measurement landing late can still use it.
        pendingY = pageY;
        return;
      }
      pendingY = null;
      if (id === last) return;
      const run = rowsBetween(bands, last, id);
      last = id;
      for (const row of run) {
        if (done.has(row)) continue;
        done.add(row);
        if (value === null) value = !latest.current.picked.has(row);
        // Weighed once per gesture, against the selection as it was before the finger reached it.
        const changed = latest.current.picked.has(row) !== value;
        latest.current.setPicked(row, value);
        if (changed) tap();
      }
    };

    const end = () => {
      if (!painting) return;
      painting = false;
      latest.current.onPainting(false);
    };

    return PanResponder.create({
      onStartShouldSetPanResponderCapture: (e) => latest.current.enabled && inPaintGutter(e.nativeEvent.pageX - edge.current.x, edge.current.width),
      onMoveShouldSetPanResponderCapture: () => painting,
      onPanResponderTerminationRequest: () => false,
      onShouldBlockNativeResponder: () => true,
      onPanResponderGrant: (e) => {
        gesture += 1;
        const mine = gesture;
        painting = true;
        value = null;
        last = null;
        done = new Set();
        bands = [];
        pendingY = e.nativeEvent.pageY;
        latest.current.onPainting(true);
        box.current?.measureInWindow((_x, top) => {
          if (mine !== gesture || !Number.isFinite(top)) return;
          const scrolled = latest.current.offset?.() ?? 0;
          bands = [...rows.current]
            .map(([id, r]) => ({ id, top: top + r.y - scrolled, bottom: top + r.y + r.height - scrolled }))
            .sort((a, b) => a.top - b.top);
          if (pendingY !== null) paintAt(pendingY);
        });
      },
      onPanResponderMove: (e) => {
        if (!painting) return;
        // Selecting can end mid-gesture (Delete or Cancel): stop painting into a selection on its way out.
        if (!latest.current.enabled) return end();
        paintAt(e.nativeEvent.pageY);
      },
      onPanResponderRelease: end,
      onPanResponderTerminate: end,
    });
  }, []);

  return (
    // No text selection while selecting: on the web a drag down the dots would highlight the rows' text.
    <View ref={box} onLayout={measure} style={[style, enabled && Platform.OS === 'web' ? ({ userSelect: 'none' } as object) : null]} {...pan.panHandlers}>
      {children(rowLayout)}
    </View>
  );
}

/** The bar under the list while selecting: how many are picked, Select all, Cancel and Delete. */
export function SelectBar({
  noun,
  count,
  total,
  bottom,
  onAll,
  onNone,
  onCancel,
  onDelete,
}: {
  /** What is picked, plural: "takes". */
  noun: string;
  count: number;
  total: number;
  bottom: number;
  onAll: () => void;
  onNone: () => void;
  onCancel: () => void;
  onDelete: () => void;
}) {
  const c = useColors();
  return (
    <Reanimated.View entering={rise} exiting={sink}
      style={{
        gap: space.sm,
        paddingTop: space.md,
        paddingHorizontal: space.lg,
        paddingBottom: Math.max(bottom, space.md),
        borderTopWidth: 1,
        borderTopColor: c.border,
        backgroundColor: c.surface,
      }}
    >
      <View style={{ flexDirection: 'row', alignItems: 'center' }}>
        <Text style={{ flex: 1, color: c.ink, fontSize: size.body, fontWeight: weight.semibold }}>{count === 0 ? `Pick ${noun}` : `${count} selected`}</Text>
        {count === total ? <Button title="Select none" kind="ghost" small onPress={onNone} /> : <Button title="Select all" kind="ghost" small onPress={onAll} />}
      </View>
      <View style={{ flexDirection: 'row', gap: space.sm }}>
        <Button title="Cancel" onPress={onCancel} style={{ flex: 1 }} />
        <Button title="Delete" icon="trash" kind="danger" disabled={count === 0} onPress={onDelete} style={{ flex: 1 }} />
      </View>
    </Reanimated.View>
  );
}
