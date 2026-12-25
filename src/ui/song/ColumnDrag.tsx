import React, { createContext, useContext, useMemo, useRef, useState } from 'react';
import { Animated, PanResponder, Platform, View, type AccessibilityActionEvent, type PanResponderCallbacks, type ViewStyle } from 'react-native';
import { draggedColumn, isColumnDrag, type TrackColumn } from '../../core/layout';
import { tap } from '../kit';
import { radius, useColors } from '../theme';
import { useHover, useResizePointer } from '../useHover';
import { useScrollHold } from './ScrollHold';

/** The strip along the column's edge that a pointer resizes from. Inside the column, so a clip at the song's start keeps its own touches. */
const EDGE_W = 6;
/** The grip on a row, and the line in its place under a pointer and while dragging. */
const LINE = 3;
const GRIP_H = 24;

const SHOWN: Record<TrackColumn, string> = { tiles: 'Pictures only', narrow: 'Names, mute, solo and record', wide: 'All the controls' };

/** Whether the last touch landed on a control that keeps it (`KeepsColumn`): the column clears it as a touch lands, before the control hears it. */
const KeptTouch = createContext<{ current: boolean }>({ current: false });

/**
 * The column of track names and controls beside the timeline, dragged sideways from anywhere on it to show more or less
 * of them. It takes whichever of `columns` is nearest to where the finger has its edge (`draggedColumn`,
 * src/core/layout.ts), with a tick at each, and a line follows the finger. A fader and a knob keep their own drag
 * (useFaderTouch.ts never gives the touch up, and `KeepsColumn` is for one that's locked), and a drag up or down still scrolls the page.
 *
 * A touch belongs to the view it landed on, and a drag stops being heard when that view goes, as a track's tile does
 * when its name and buttons take its place. So what was there when the drag started stays, unseen, until it ends.
 */
export function ColumnDrag({
  column,
  columns,
  widths,
  enabled,
  onColumn,
  children,
}: {
  column: TrackColumn;
  /** What this window has, smallest first. */
  columns: readonly TrackColumn[];
  widths: Record<TrackColumn, number>;
  /** False while a track is lifted by its name, which follows the finger any way it goes. Asked as the finger moves. */
  enabled: () => boolean;
  onColumn: (column: TrackColumn) => void;
  children: React.ReactNode;
}) {
  const c = useColors();
  const hold = useScrollHold('down');
  const hover = useHover();
  useResizePointer(hover.props.ref);
  // The web's pointer is heard by the mouse events below, the Mac's and an iPad's through the strip's own view.
  const [webHovered, setWebHovered] = useState(false);
  const line = useRef(new Animated.Value(0)).current;
  const latest = useRef({ column, columns, widths, enabled, onColumn, children });
  latest.current = { column, columns, widths, enabled, onColumn, children };
  const kept = useRef(false);
  // The column and what it held as the drag started.
  const [held, setHeld] = useState<{ column: TrackColumn; children: React.ReactNode } | null>(null);
  const dragging = held !== null;

  const [drag, webEdge] = useMemo(() => {
    let before = 0;
    let from = 0;
    // The one last asked for: a move can come before the column it asked for is drawn.
    let asked: TrackColumn = 'wide';
    const follow = (dx: number) => {
      const { columns: all, widths: w } = latest.current;
      line.setValue(Math.min(w[all[all.length - 1]], Math.max(w[all[0]], from + dx)));
      const to = draggedColumn(all, w, from, dx);
      if (to === asked) return;
      asked = to;
      tap();
      latest.current.onColumn(to);
    };
    const end = () => {
      hold(false);
      setHeld(null);
    };
    const config: PanResponderCallbacks = {
      onMoveShouldSetPanResponder: (_e, g) => {
        // How far the finger went before the drag was its own: `dx` starts again from 0 there.
        before = g.dx;
        return g.numberActiveTouches === 1 && !kept.current && isColumnDrag(g.dx, g.dy) && latest.current.enabled();
      },
      // The page's scroll must not take the drag over once it has started.
      onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: () => {
        hold(true);
        asked = latest.current.column;
        from = latest.current.widths[asked] + before;
        setHeld({ column: asked, children: latest.current.children });
        follow(0);
      },
      onPanResponderMove: (_e, g) => {
        // On the web a drag also selects the text it passes over.
        if (Platform.OS === 'web') window.getSelection?.()?.removeAllRanges();
        follow(g.dx);
      },
      onPanResponderRelease: end,
      onPanResponderTerminate: end,
    };
    // A browser gives a mouse's moves to what's under it, so one dragged out from the edge has left the column before it
    // counts as a drag: there the edge takes it as the button goes down. A finger, and the Mac's pointer, stay with it.
    const atOnce: PanResponderCallbacks = {
      ...config,
      onStartShouldSetPanResponder: () => {
        before = 0;
        return true;
      },
    };
    return [PanResponder.create(config), PanResponder.create(atOnce)];
  }, [hold, line]);

  const at = columns.indexOf(column);
  const onAction = (e: AccessibilityActionEvent) => {
    const to = columns[at + (e.nativeEvent.actionName === 'increment' ? 1 : -1)];
    if (to) onColumn(to);
  };
  const changed = held !== null && held.column !== column;
  const lit = !dragging && (webHovered || hover.hovered);
  return (
    <KeptTouch.Provider value={kept}>
    {/* Over the timeline while dragging, where the line goes ahead of the column. */}
    <View {...drag.panHandlers} onTouchStartCapture={() => (kept.current = false)} style={{ width: widths[column], borderRightWidth: 1, borderRightColor: c.border, backgroundColor: c.surface, zIndex: dragging ? 2 : undefined }}>
      {/* Always the same view (`collapsable`: never folded into the one around it while it has no style), so the touch in it outlives the change of column. */}
      <View collapsable={false} pointerEvents={changed ? 'none' : 'auto'} accessibilityElementsHidden={changed} style={changed ? { position: 'absolute', left: 0, top: 0, width: widths[held.column], opacity: 0 } : undefined}>
        {changed ? held.children : children}
      </View>
      {changed ? children : null}
      <View
        {...(Platform.OS === 'web' ? webEdge.panHandlers : null)}
        ref={hover.props.ref}
        collapsable={false}
        onMouseEnter={() => setWebHovered(true)}
        onMouseLeave={() => setWebHovered(false)}
        accessible
        accessibilityRole="adjustable"
        accessibilityLabel="Size of the track controls"
        accessibilityHint="Swipe up to show more of them, or down to give the timeline more room."
        accessibilityValue={{ text: SHOWN[column] }}
        accessibilityActions={[{ name: 'increment', label: 'Show more track controls' }, { name: 'decrement', label: 'Show fewer track controls' }]}
        onAccessibilityAction={onAction}
        style={{ position: 'absolute', right: 0, top: 0, bottom: 0, width: EDGE_W, alignItems: 'flex-end', cursor: 'col-resize' } as object}
      >
        <View style={{ flex: 1, width: LINE, backgroundColor: lit ? c.accent : 'transparent' }} />
      </View>
      {dragging ? <Animated.View pointerEvents="none" style={{ position: 'absolute', left: -LINE, top: 0, bottom: 0, width: LINE, backgroundColor: c.accent, transform: [{ translateX: line }] }} /> : null}
    </View>
    </KeptTouch.Provider>
  );
}

/**
 * Around a fader or a knob in the column. One that a line over the song sets doesn't move and so doesn't take the touch;
 * without this, dragging it would resize the column instead. The row around it already has the touch by then, so it can't
 * claim the drag itself: it marks the touch as its own, and the column leaves that one alone.
 */
export function KeepsColumn({ style, children }: { style?: ViewStyle; children: React.ReactNode }) {
  const kept = useContext(KeptTouch);
  return (
    <View onTouchStart={() => (kept.current = true)} style={style}>
      {children}
    </View>
  );
}

/** On a track's row, at the column's edge: says it can be dragged. */
export function ColumnGrip() {
  const c = useColors();
  return (
    <View pointerEvents="none" style={{ position: 'absolute', right: 1, top: 0, bottom: 0, justifyContent: 'center' }}>
      <View style={{ width: LINE, height: GRIP_H, borderRadius: radius.pill, backgroundColor: c.controlEdge }} />
    </View>
  );
}
