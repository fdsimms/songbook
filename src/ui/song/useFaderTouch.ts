import { useEffect, useMemo, useRef, useState } from 'react';
import type { AccessibilityActionEvent, GestureResponderEvent, ViewProps } from 'react-native';
import { crossedDetent } from '../../core/detents';
import { fingerLanded, fingerLifted, isFaderDrag, mayTick } from '../../core/faderTouch';
import { tap } from '../kit';
import { useScrollHold } from './ScrollHold';

/** Two taps this close together put a control back to its `rest`. */
export const DOUBLE_TAP_MS = 300;

/** When a control last ticked, shared by all of them so fingers crossing 0 dB together give one tick, not a buzz. */
let lastTickAt = 0;

/**
 * The touch of a fader, standing or lying, and of a knob: a drag sets it, a double tap puts it back to `rest` (0 dB,
 * the center, off), and it ticks as it crosses there. Each follows the finger that landed on it, so fingers on
 * several move them all at once. While a finger is on it, it holds the page and the timeline or mixer still
 * (ScrollHold.tsx), whichever way they scroll, so neither takes the drag over.
 *
 * `value` is 0 to 1. `landed` is where a finger at `x`, `y` in the control puts it, for a fader, whose cap comes to
 * the finger; a knob leaves it out and turns from where it is. `moved` is where a drag from there has it.
 */
export function useFaderTouch({
  label,
  value,
  rest,
  follows,
  shown,
  landed,
  moved,
  onMove,
  onCancel,
  onReset,
  onDone,
}: {
  label: string;
  value: number;
  rest: number;
  /** Something else (a line over the song) sets it for now, so it doesn't move. */
  follows: boolean;
  /** What it's set to, in words. */
  shown: (value: number) => string;
  landed?: (x: number, y: number) => number;
  moved: (start: number, dx: number, dy: number) => number;
  /** As the finger moves it, for a picture beside it to follow, and once the touch is taken away instead of let go. */
  onMove?: (value: number) => void;
  onCancel?: () => void;
  /** What a double tap does when that isn't `rest`: a knob whose arc grows from its least, put back to what it started at. */
  onReset?: () => void;
  onDone: (value: number) => void;
}): { value: number; dragging: boolean; props: ViewProps } {
  const holdDown = useScrollHold('down');
  const holdAcross = useScrollHold('across');
  const [live, setLive] = useState(value);
  useEffect(() => setLive(value), [value]);
  const [dragging, setDragging] = useState(false);
  const latest = useRef({ live, value, rest, follows, landed, moved, onMove, onCancel, onReset, onDone });
  latest.current = { live, value, rest, follows, landed, moved, onMove, onCancel, onReset, onDone };
  // The finger it follows (the first to land on it) and where that landed. Raw touches, not a PanResponder: the
  // responder system gives one view the touch at a time, so a second finger on another fader was ignored.
  const finger = useRef<number | null>(null);
  const from = useRef({ x: 0, y: 0, value: 0 });
  const dragged = useRef(false);
  const lastTap = useRef(0);
  const touch = useMemo(() => {
    const hold = (held: boolean) => {
      holdDown(held);
      holdAcross(held);
    };
    // The web preview's touches come as a list with no `find`, and with no place in the view.
    const mine = (e: GestureResponderEvent) => Array.from(e.nativeEvent.changedTouches).find((t) => t.identifier === finger.current);
    const at = (t: { pageX: number; pageY: number }) => latest.current.moved(from.current.value, t.pageX - from.current.x, t.pageY - from.current.y);
    return {
      // Claims the touch from a Pressable around it, so a drag isn't also a tap on that.
      onStartShouldSetResponder: () => !latest.current.follows,
      onResponderTerminationRequest: () => false,
      onTouchStart: (e: GestureResponderEvent) => {
        if (latest.current.follows || finger.current !== null) return;
        const t = e.nativeEvent.changedTouches[0];
        if (!t) return;
        finger.current = t.identifier;
        hold(true);
        fingerLanded();
        dragged.current = false;
        const landing = latest.current.landed?.(t.locationX, t.locationY) ?? latest.current.live;
        from.current = { x: t.pageX, y: t.pageY, value: Number.isFinite(landing) ? Math.min(1, Math.max(0, landing)) : latest.current.live };
      },
      onTouchMove: (e: GestureResponderEvent) => {
        const t = mine(e);
        if (!t) return;
        if (!dragged.current && !isFaderDrag(from.current.x, t.pageX) && !isFaderDrag(from.current.y, t.pageY)) return;
        dragged.current = true;
        setDragging(true);
        const v = at(t);
        const now = Date.now();
        if (crossedDetent(latest.current.live, v, [latest.current.rest]) && mayTick(lastTickAt, now)) {
          lastTickAt = now;
          tap();
        }
        setLive(v);
        latest.current.onMove?.(v);
      },
      onTouchEnd: (e: GestureResponderEvent) => {
        const t = mine(e);
        if (!t) return;
        finger.current = null;
        hold(false);
        setDragging(false);
        const now = Date.now();
        if (dragged.current) {
          const v = at(t);
          setLive(v);
          latest.current.onDone(v);
        } else if (now - lastTap.current < DOUBLE_TAP_MS) {
          lastTap.current = 0;
          tap();
          if (latest.current.onReset) latest.current.onReset();
          else {
            setLive(latest.current.rest);
            latest.current.onDone(latest.current.rest);
          }
        } else lastTap.current = now;
        fingerLifted();
      },
      onTouchCancel: (e: GestureResponderEvent) => {
        if (!mine(e)) return;
        finger.current = null;
        hold(false);
        fingerLifted();
        setDragging(false);
        setLive(latest.current.value);
        latest.current.onCancel?.();
      },
    };
  }, [holdDown, holdAcross]);
  return {
    value: live,
    dragging,
    props: {
      accessible: true,
      accessibilityRole: 'adjustable',
      accessibilityLabel: label,
      accessibilityValue: { text: follows ? 'Follows the line' : shown(live) },
      accessibilityActions: follows ? [] : [{ name: 'increment' }, { name: 'decrement' }],
      onAccessibilityAction: (e: AccessibilityActionEvent) => {
        if (follows) return;
        const v = Math.min(1, Math.max(0, live + (e.nativeEvent.actionName === 'increment' ? 0.05 : -0.05)));
        setLive(v);
        onDone(v);
      },
      ...touch,
    },
  };
}
