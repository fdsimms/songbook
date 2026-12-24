import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Animated, findNodeHandle, PanResponder, Platform, View } from 'react-native';
import { Hover } from '../../../modules/hover';
import { clampDock, DOCK_STEP, DOCK_TAP_WITHIN, deskDrag, type DockRange } from '../../core/layout';
import { radius, useColors } from '../theme';
import { useHover } from '../useHover';

/** Two taps on the divider within this many milliseconds put its pane back to its usual width. */
const DOUBLE_TAP_MS = 350;
/** The strip of the window the divider takes touches in, centered on the pane's edge. */
const GRIP_W = 14;
/** The height of the short grip drawn on the edge at rest. */
const GRIP_MARK = 40;

/**
 * The divider between the lyrics sidebar or the inspector and the middle of a roomy song window (src/core/layout.ts,
 * `deskPanes`). Drag it to change the pane's width: a line follows the finger and the pane takes the width where it lets
 * go, between the range's least and most (`deskDrag`), kept in `Settings.deskWidths` for next time. Two quick taps put
 * the pane back to its usual width. Place it in a row that holds the panes, `position: 'relative'`; it sits over
 * the pane's inner edge. At rest it shows a short grip; a pointer over it shows the line: the web through mouse events, the Mac and an iPad through `useHover`, which watches the line's own view and needs no Pressable, so the drag stays with this view.
 */
export function DeskDivider({
  pane,
  width,
  bottom = 0,
  range,
  onResize,
  onReset,
}: {
  pane: 'lyrics' | 'inspector';
  /** The pane's width now. */
  width: number;
  /** Where it stops: the drawer goes under the inspector. */
  bottom?: number;
  range: DockRange;
  /** The width the drag left it at. */
  onResize: (width: number) => void;
  onReset: () => void;
}) {
  const c = useColors();
  // The web's pointer is heard by the mouse events below, the Mac's and an iPad's through the line's own view (`useHover`).
  const [webHovered, setHovered] = useState(false);
  const hover = useHover();
  const hovered = webHovered || hover.hovered;
  const [dragging, setDragging] = useState(false);
  // How far the line has moved from the edge while the finger is down.
  const shift = useRef(new Animated.Value(0)).current;
  const live = useRef({ pane, width, range, onResize, onReset });
  live.current = { pane, width, range, onResize, onReset };
  const lastTap = useRef(0);

  useEffect(() => shift.setValue(0), [width, shift]);

  // The Mac's and an iPad's pointer becomes the resize pointer over the strip (React Native's `cursor` only reaches the web).
  useEffect(() => {
    // Checked before findNodeHandle, which throws on the web, where there's no Hover module.
    if (!Hover?.resizeCursor) return;
    const tag = hover.props.ref.current ? findNodeHandle(hover.props.ref.current) : null;
    if (tag == null) return;
    Hover.resizeCursor(tag);
    return () => Hover?.removeResizeCursor?.(tag);
  }, [hover.props.ref]);

  const drag = useMemo(() => {
    const moved = (dx: number) => {
      const l = live.current;
      const to = deskDrag(l.pane, l.width, dx, l.range);
      return l.pane === 'lyrics' ? to - l.width : l.width - to;
    };
    return PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      // The page's scroll must not take the drag over once it has started.
      onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: () => setDragging(true),
      onPanResponderMove: (_e, g) => {
        // On the web a drag also selects the text it passes over.
        if (Platform.OS === 'web') window.getSelection?.()?.removeAllRanges();
        shift.setValue(moved(g.dx));
      },
      onPanResponderRelease: (_e, g) => {
        setDragging(false);
        const l = live.current;
        if (Math.abs(g.dx) < DOCK_TAP_WITHIN && Math.abs(g.dy) < DOCK_TAP_WITHIN) {
          const now = Date.now();
          if (now - lastTap.current < DOUBLE_TAP_MS) l.onReset();
          lastTap.current = now;
          return;
        }
        const to = deskDrag(l.pane, l.width, g.dx, l.range);
        if (to === l.width) shift.setValue(0);
        else l.onResize(to);
      },
      onPanResponderTerminate: () => {
        setDragging(false);
        shift.setValue(0);
      },
    });
  }, [shift]);

  const name = pane === 'lyrics' ? 'lyrics' : 'inspector';
  const onAction = (action: string) => {
    if (action === 'activate') return onReset();
    const to = clampDock(width + (action === 'increment' ? DOCK_STEP : -DOCK_STEP), range);
    if (to !== width) onResize(to);
  };
  const edge = pane === 'lyrics' ? { left: width - GRIP_W / 2 } : { right: width - GRIP_W / 2 };
  return (
    <Animated.View
      {...drag.panHandlers}
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      accessible
      accessibilityRole="adjustable"
      accessibilityLabel={`Change the width of the ${name}. Swipe up or down to change it, or double tap to put it back.`}
      accessibilityActions={[{ name: 'increment', label: `Make the ${name} wider` }, { name: 'decrement', label: `Make the ${name} narrower` }, { name: 'activate', label: `Put the ${name} back to its usual width` }]}
      onAccessibilityAction={(e) => onAction(e.nativeEvent.actionName)}
      style={[{ position: 'absolute', top: 0, bottom, width: GRIP_W, alignItems: 'center', zIndex: 2, cursor: 'col-resize' } as object, edge, { transform: [{ translateX: pane === 'lyrics' ? shift : Animated.multiply(shift, -1) }] }]}
    >
      {/* The whole strip is watched for the pointer, not only the 3 point line, which a pointer rarely lands on. */}
      <View ref={hover.props.ref} collapsable={false} style={{ flex: 1, alignSelf: 'stretch', alignItems: 'center', justifyContent: 'center' }}>
        <View style={{ position: 'absolute', top: 0, bottom: 0, width: 3, backgroundColor: dragging || hovered ? c.accent : 'transparent' }} />
        {/* At rest a short grip says the edge moves; the line takes its place under a pointer and while dragging. */}
        {dragging || hovered ? null : <View style={{ width: 3, height: GRIP_MARK, borderRadius: radius.pill, backgroundColor: c.hover }} />}
      </View>
    </Animated.View>
  );
}
