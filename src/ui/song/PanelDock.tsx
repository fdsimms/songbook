import React, { useContext, useEffect, useMemo, useRef, useState } from 'react';
import { Animated, Easing, PanResponder, Pressable, Text, View } from 'react-native';
import Reanimated, { useReducedMotion } from 'react-native-reanimated';
import { appear, duration } from '../motion';
import { Icon, pressDim } from '../kit';
import { SettledScrollView } from '../SettledScrollView';
import { PaneContext, radius, size, space, useColors, weight } from '../theme';
import { clampDock, DOCK_STEP, dockDrag, dockDrop, type DockRange, type SheetEdge } from '../../core/layout';
import { PanelViewProvider, usePanelScroll } from './PanelView';
import { ScrollHoldContext, type ScrollHolds } from './ScrollHold';

/** How long the panel takes to settle where a drag lets go, in milliseconds. */
const SETTLE_MS = 180;

/**
 * Where a track's, clip's or mixer strip's panel sits on the Tracks tab: under the timeline, or beside it on
 * a phone turned sideways (`sheetPlacement`, src/core/layout.ts), so the timeline stays in view while
 * the panel changes it. It is part of the page, not a modal, so the transport under it stays reachable.
 * The panel scrolls inside itself. Its handle resizes it: the panel follows the finger and stays where
 * it lets go, between its least and most size, and dragged well past its least it is put away (`dockDrop`
 * decides which). A tap on the handle under the timeline makes it as tall as it goes, and back. `onResize`
 * gets the size it stayed at, to keep for next time. Each panel has its own close button.
 * `fixed` is the inspector of a roomy window, which stays put: no handle. `fill` hands the whole panel to what's in it,
 * for an editor that scrolls inside itself and runs to the panel's edges (NoteEntryPanel.tsx).
 */
export function PanelDock({
  edge,
  extent,
  range,
  fixed,
  fill,
  rise,
  onResize,
  onClose,
  children,
}: {
  edge: SheetEdge;
  /** Its height at the bottom, its width at the right. */
  extent: number;
  /** The sizes its handle moves it between. */
  range: DockRange;
  fixed?: boolean;
  fill?: boolean;
  /** It is coming into view (nothing was docked a moment ago), so it grows from nothing instead of appearing at full size. A panel that only changes what it shows stays put. */
  rise?: boolean;
  /** The size its handle left it at. */
  onResize: (size: number) => void;
  onClose: () => void;
  children: React.ReactNode;
}) {
  const c = useColors();
  // Something dragged up and down inside the panel (an EQ dot, an effect's row) holds the panel's own
  // scroll still, not the page behind it.
  const outer = useContext(ScrollHoldContext);
  const [held, setHeld] = useState(false);
  const holds = useMemo<ScrollHolds>(() => ({ down: setHeld, across: outer.across }), [outer]);

  const view = usePanelScroll();

  // What the panel is drawn at right now: its height at the bottom, its width at the right. It follows
  // the finger (layout can't use the native driver) and goes back to the props' size once the parent
  // has applied the result.
  const reduceMotion = useReducedMotion();
  const growing = !!rise && !fixed && !reduceMotion;
  const drawn = useRef(new Animated.Value(growing ? 0 : extent)).current;
  const grown = useRef(!growing);
  useEffect(() => {
    if (grown.current) drawn.setValue(extent);
    else {
      grown.current = true;
      Animated.timing(drawn, { toValue: extent, duration: duration.standard, easing: Easing.out(Easing.cubic), useNativeDriver: false }).start();
    }
  }, [extent, drawn]);
  const live = useRef({ edge, extent, range, onResize, onClose });
  live.current = { edge, extent, range, onResize, onClose };

  const drag = useMemo(() => {
    const settle = (to: number, then?: () => void) =>
      Animated.timing(drawn, { toValue: to, duration: SETTLE_MS, useNativeDriver: false }).start(({ finished }) => {
        if (finished) then?.();
      });
    return PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      // The page's scroll must not take the drag over once it has started.
      onPanResponderTerminationRequest: () => false,
      onPanResponderMove: (_e, g) => {
        const l = live.current;
        drawn.setValue(dockDrag(l.edge, l.extent, g.dx, g.dy, l.range));
      },
      onPanResponderRelease: (_e, g) => {
        const l = live.current;
        const drop = dockDrop(l.edge, l.extent, g.dx, g.dy, l.range);
        if (drop.kind === 'close') settle(0, l.onClose);
        else settle(drop.size, () => l.onResize(drop.size));
      },
      onPanResponderTerminate: () => settle(live.current.extent),
    });
  }, [drawn]);

  const bigger = edge === 'bottom' ? 'taller' : 'wider';
  const smaller = edge === 'bottom' ? 'shorter' : 'narrower';
  const actions = [
    { name: 'increment', label: `Make the panel ${bigger}` },
    { name: 'decrement', label: `Make the panel ${smaller}` },
    { name: 'close', label: 'Put the panel away' },
  ];
  const onAction = (name: string) => {
    if (name === 'close') return onClose();
    const size = clampDock(extent + (name === 'increment' ? DOCK_STEP : -DOCK_STEP), range);
    drawn.setValue(size);
    onResize(size);
  };
  return (
    <Animated.View
      style={{
        ...(edge === 'bottom' ? { height: drawn } : { width: drawn, height: '100%' }),
        overflow: 'hidden',
        backgroundColor: c.pane,
        borderTopWidth: edge === 'bottom' ? 1 : 0,
        borderLeftWidth: edge === 'right' ? 1 : 0,
        borderColor: c.border,
      }}
    >
      {fixed ? null : <View
        {...drag.panHandlers}
        accessible
        accessibilityRole="adjustable"
        accessibilityLabel={edge === 'bottom' ? 'Panel handle. Drag up or down to change its height, or all the way down to put it away.' : 'Panel handle. Drag left or right to change its width, or all the way right to put it away.'}
        accessibilityActions={actions}
        onAccessibilityAction={(e) => onAction(e.nativeEvent.actionName)}
        style={edge === 'bottom' ? { alignItems: 'center', justifyContent: 'center', height: 32 } : { position: 'absolute', left: 0, top: 0, bottom: 0, width: 28, justifyContent: 'center', alignItems: 'center', zIndex: 1 }}
      >
        <View style={edge === 'bottom' ? { width: 44, height: 5, borderRadius: radius.pill, backgroundColor: c.inkFaint } : { width: 5, height: 44, borderRadius: radius.pill, backgroundColor: c.inkFaint }} />
      </View>}
      <PaneContext.Provider value>
      <ScrollHoldContext.Provider value={holds}>
      {fill ? <View style={{ flex: 1 }}>{children}</View> : (
      <PanelViewProvider value={view.show}>
      <View ref={view.frame} style={{ flex: 1 }}>
      <SettledScrollView ref={view.scroll} onScroll={view.onScroll} scrollEventThrottle={32} scrollEnabled={!held} automaticallyAdjustKeyboardInsets keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: space.lg, paddingTop: edge === 'bottom' ? space.xs : space.lg, paddingLeft: edge === 'right' && !fixed ? space.lg + 12 : space.lg, paddingBottom: space.xl }}>
        {children}
      </SettledScrollView>
      </View>
      </PanelViewProvider>
      )}
      </ScrollHoldContext.Provider>
      </PaneContext.Provider>
    </Animated.View>
  );
}

/** A row that opens and closes what is under it, for the parts of a panel that are seldom needed (a clip's exact times). */
export function Disclosure({ title, children }: { title: string; children: React.ReactNode }) {
  const c = useColors();
  const [open, setOpen] = useState(false);
  return (
    <View style={{ gap: space.lg }}>
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        accessibilityLabel={open ? `Hide ${title.toLowerCase()}` : `Show ${title.toLowerCase()}`}
        onPress={() => setOpen((o) => !o)}
        style={pressDim({ flexDirection: 'row', alignItems: 'center', gap: space.sm, minHeight: 36 })}
      >
        <Icon name={open ? 'chevron.down' : 'chevron.right'} size={14} color={c.inkSoft} fallback={open ? 'v' : '>'} />
        <Text style={{ color: c.ink, fontSize: size.body, fontWeight: weight.medium }}>{title}</Text>
      </Pressable>
      {open ? <Reanimated.View entering={appear}>{children}</Reanimated.View> : null}
    </View>
  );
}

/** What the empty inspector on Tracks says to tap. */
export const INSPECTOR_SAYS = {
  noTracks: 'Record a track, and its settings show here when you tap its name.',
  mixer: "Tap a strip's name or an effect, and its settings show here.",
  timeline: "Tap a track's name, or a clip to trim, fade, split or copy it. Its settings show here.",
} as const;

/** The inspector in a roomy window with nothing selected: what to tap to fill it. Tracks and Takes alike. */
export function EmptyInspector({ width, text }: { width: number; text: string }) {
  const c = useColors();
  return (
    <View style={{ width, borderLeftWidth: 1, borderLeftColor: c.border, padding: space.xl, alignItems: 'center', justifyContent: 'center', gap: space.sm }}>
      <Icon name="slider.horizontal.3" color={c.inkFaint} size={22} fallback="≡" />
      <Text style={{ color: c.inkSoft, fontSize: size.small, textAlign: 'center' }}>{text}</Text>
    </View>
  );
}
