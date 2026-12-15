import React, { useContext, useMemo, useState } from 'react';
import { PanResponder, Pressable, ScrollView, Text, View } from 'react-native';
import { Icon } from '../kit';
import { radius, size, space, useColors, weight } from '../theme';
import type { SheetEdge } from '../../core/layout';
import { ScrollHoldContext, type ScrollHolds } from './ScrollHold';

/** How far the handle is dragged before the panel grows, shrinks or is put away. */
const DRAG_BY = 60;
/** Less than this and a drag is a tap. */
const TAP_WITHIN = 8;

/**
 * Where a track's, clip's or mix row's panel sits on the Tracks tab: under the timeline, or beside it on
 * a phone turned sideways (`sheetPlacement`, src/core/layout.ts), so the timeline stays in view while
 * the panel changes it. It is part of the page, not a modal, so the transport under it stays reachable.
 * The panel scrolls inside itself. Under the timeline its handle makes it taller (`tall`, dragged up or
 * tapped) and back (dragged down or tapped), and dragged down from its usual height puts it away; beside
 * the timeline, dragging the handle to the right puts it away. Each panel has its own close button.
 * `fixed` is the inspector of a roomy window, which stays put: no handle.
 */
export function PanelDock({
  edge,
  extent,
  fixed,
  tall,
  onTall,
  onClose,
  children,
}: {
  edge: SheetEdge;
  /** Its height at the bottom, its width at the right. */
  extent: number;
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
  const drag = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onPanResponderRelease: (_e, g) => {
          if (edge === 'right') {
            if (g.dx > DRAG_BY) onClose();
            return;
          }
          if (Math.abs(g.dy) < TAP_WITHIN && Math.abs(g.dx) < TAP_WITHIN) onTall(!tall);
          else if (g.dy < -DRAG_BY) onTall(true);
          else if (g.dy > DRAG_BY) tall ? onTall(false) : onClose();
        },
      }),
    [edge, tall, onTall, onClose],
  );
  const actions = edge === 'bottom' ? [{ name: tall ? 'shorter' : 'taller', label: tall ? 'Make the panel shorter' : 'Make the panel taller' }, { name: 'close', label: 'Put the panel away' }] : [{ name: 'close', label: 'Put the panel away' }];
  return (
    <View
      style={{
        ...(edge === 'bottom' ? { height: extent } : { width: extent, height: '100%' }),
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
        style={edge === 'bottom' ? { alignItems: 'center', paddingVertical: space.sm } : { position: 'absolute', left: 0, top: 0, bottom: 0, width: 20, justifyContent: 'center', alignItems: 'center', zIndex: 1 }}
      >
        <View style={edge === 'bottom' ? { width: 40, height: 4, borderRadius: radius.pill, backgroundColor: c.border } : { width: 4, height: 40, borderRadius: radius.pill, backgroundColor: c.border }} />
      </View>}
      <ScrollHoldContext.Provider value={holds}>
      <ScrollView scrollEnabled={!held} automaticallyAdjustKeyboardInsets keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: space.lg, paddingTop: edge === 'bottom' ? space.xs : space.lg, paddingLeft: edge === 'right' && !fixed ? space.lg + 12 : space.lg, paddingBottom: space.xl }}>
        {children}
      </ScrollView>
      </ScrollHoldContext.Provider>
    </View>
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
