import React, { useContext, useEffect, useMemo, useRef, useState } from 'react';
import { Animated, PanResponder, Pressable, ScrollView, Text, View } from 'react-native';
import { Icon } from '../kit';
import { radius, size, space, useColors, weight } from '../theme';
import { dockDrop, type SheetEdge } from '../../core/layout';
import { ScrollHoldContext, type ScrollHolds } from './ScrollHold';

/** How long the panel takes to settle where a drag lets go, in milliseconds. */
const SETTLE_MS = 180;

/**
 * Where a track's, clip's or mix row's panel sits on the Tracks tab: under the timeline, or beside it on
 * a phone turned sideways (`sheetPlacement`, src/core/layout.ts), so the timeline stays in view while
 * the panel changes it. It is part of the page, not a modal, so the transport under it stays reachable.
 * The panel scrolls inside itself. Under the timeline its handle makes it taller (`tall`, dragged up or
 * tapped) and back (dragged down or tapped), and dragged down from its usual height puts it away; beside
 * the timeline, dragging the handle to the right puts it away (`dockDrop` decides which). The panel
 * follows the finger while the handle is held, which is what shows the handle can be dragged, and
 * settles where it lets go. Each panel has its own close button.
 * `fixed` is the inspector of a roomy window, which stays put: no handle.
 */
export function PanelDock({
  edge,
  extent,
  usual,
  most,
  fixed,
  tall,
  onTall,
  onClose,
  children,
}: {
  edge: SheetEdge;
  /** Its height at the bottom, its width at the right. */
  extent: number;
  /** Its height at the bottom when it isn't tall, which a tall panel dragged down settles at. */
  usual: number;
  /** Its height at the bottom when it is tall, which a panel dragged up settles at. */
  most: number;
  fixed?: boolean;
  /** Whether a panel at the bottom is dragged up tall (`Settings.tallPanel`). */
  tall: boolean;
  onTall: (tall: boolean) => void;
  onClose: () => void;
  children: React.ReactNode;
}) {
  const c = useColors();
  // Something dragged up and down inside the panel (an EQ dot, an effect's row) holds the panel's own
  // scroll still, not the page behind it.
  const outer = useContext(ScrollHoldContext);
  const [held, setHeld] = useState(false);
  const holds = useMemo<ScrollHolds>(() => ({ down: setHeld, across: outer.across }), [outer]);

  // What the panel is drawn at right now: its height at the bottom, how far it is pushed off at the right.
  // They follow the finger (layout can't use the native driver) and
  // go back to the props' size once the parent has applied the result.
  const height = useRef(new Animated.Value(extent)).current;
  const slide = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    height.setValue(extent);
    slide.setValue(0);
  }, [extent, height, slide]);
  const live = useRef({ edge, extent, usual, most, tall, onTall, onClose });
  live.current = { edge, extent, usual, most, tall, onTall, onClose };

  const drag = useMemo(() => {
    const settle = (value: Animated.Value, to: number, then?: () => void) =>
      Animated.timing(value, { toValue: to, duration: SETTLE_MS, useNativeDriver: false }).start(({ finished }) => {
        if (finished) then?.();
      });
    return PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      // The page's scroll must not take the drag over once it has started.
      onPanResponderTerminationRequest: () => false,
      onPanResponderMove: (_e, g) => {
        const l = live.current;
        if (l.edge === 'right') slide.setValue(Math.min(l.extent, Math.max(0, g.dx)));
        else height.setValue(Math.min(l.most, Math.max(l.tall ? l.usual : 0, l.extent - g.dy)));
      },
      onPanResponderRelease: (_e, g) => {
        const l = live.current;
        const drop = dockDrop(l.edge, l.tall, g.dx, g.dy);
        if (l.edge === 'right') {
          if (drop === 'close') settle(slide, l.extent, l.onClose);
          else settle(slide, 0);
        } else if (drop === 'tall') settle(height, l.most, () => l.onTall(true));
        else if (drop === 'usual') settle(height, l.usual, () => l.onTall(false));
        else if (drop === 'close') settle(height, 0, l.onClose);
        else settle(height, l.extent);
      },
      onPanResponderTerminate: () => {
        settle(height, live.current.extent);
        settle(slide, 0);
      },
    });
  }, [height, slide]);

  const actions = edge === 'bottom' ? [{ name: tall ? 'shorter' : 'taller', label: tall ? 'Make the panel shorter' : 'Make the panel taller' }, { name: 'close', label: 'Put the panel away' }] : [{ name: 'close', label: 'Put the panel away' }];
  return (
    <Animated.View
      style={{
        ...(edge === 'bottom' ? { height } : { width: extent, height: '100%', transform: [{ translateX: slide }] }),
        overflow: 'hidden',
        backgroundColor: c.bg,
        borderTopWidth: edge === 'bottom' ? 1 : 0,
        borderLeftWidth: edge === 'right' ? 1 : 0,
        borderColor: c.border,
      }}
    >
      {fixed ? null : <View
        {...drag.panHandlers}
        accessibilityRole="adjustable"
        accessibilityLabel={edge === 'bottom' ? (tall ? 'Panel handle. Drag down to make it shorter.' : 'Panel handle. Drag up to make it taller, or down to put it away.') : 'Panel handle. Drag to the right to put it away.'}
        accessibilityActions={actions}
        onAccessibilityAction={(e) => (e.nativeEvent.actionName === 'close' ? onClose() : onTall(e.nativeEvent.actionName === 'taller'))}
        style={edge === 'bottom' ? { alignItems: 'center', justifyContent: 'center', height: 32 } : { position: 'absolute', left: 0, top: 0, bottom: 0, width: 28, justifyContent: 'center', alignItems: 'center', zIndex: 1 }}
      >
        <View style={edge === 'bottom' ? { width: 44, height: 5, borderRadius: radius.pill, backgroundColor: c.inkFaint } : { width: 5, height: 44, borderRadius: radius.pill, backgroundColor: c.inkFaint }} />
      </View>}
      <ScrollHoldContext.Provider value={holds}>
      <ScrollView scrollEnabled={!held} automaticallyAdjustKeyboardInsets keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: space.lg, paddingTop: edge === 'bottom' ? space.xs : space.lg, paddingLeft: edge === 'right' && !fixed ? space.lg + 12 : space.lg, paddingBottom: space.xl }}>
        {children}
      </ScrollView>
      </ScrollHoldContext.Provider>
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
        style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm, minHeight: 36 }}
      >
        <Icon name={open ? 'chevron.down' : 'chevron.right'} size={14} color={c.inkSoft} fallback={open ? 'v' : '>'} />
        <Text style={{ color: c.ink, fontSize: size.body, fontWeight: weight.medium }}>{title}</Text>
      </Pressable>
      {open ? children : null}
    </View>
  );
}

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
