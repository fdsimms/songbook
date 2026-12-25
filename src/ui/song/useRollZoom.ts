import { useCallback, useEffect, useLayoutEffect, useRef, type RefObject } from 'react';
import type { GestureResponderEvent, HostInstance } from 'react-native';
import type { RollGeometry } from '../../core/noteEntry';
import { pinchBy, scrollKeeping, zoomAcross, zoomTall, type RollZoom } from '../../core/noteZoom';
import { pinchIsUpDown } from '../../core/trackHeight';
import type { Song } from '../../core/types';
import { setRollZoom, useRollLook } from '../../state/rollView';

/**
 * Zooming the piano roll (src/core/noteZoom.ts): two fingers sideways for more or fewer bars and up and down for taller or
 * shorter rows, as they do on the timeline, and the buttons and keys. What's between the fingers stays there, and a button or a key
 * keeps the playhead still, or the middle while it's out of view. Rows added above the notes (another track's, higher
 * than these) don't move what's in view either.
 *
 * The touches are the raw ones of a View round the roll, since a scroll view's own drag takes one finger. A second finger
 * is never a note's: `onPinch` puts back whatever the first one had started.
 */
export function useRollZoom({ song, bars, opensAt, g, view, size, left, playhead, scrolled, scrollTo, onPinch }: {
  song: Song;
  bars: number;
  /** How tall a row is with no zoom. */
  opensAt: number;
  g: RollGeometry;
  /** The room the notes have, how large they all are, and how far in from the box's left edge they start (the keyboard). */
  view: { w: number; h: number };
  size: { width: number; height: number };
  left: number;
  /** Where the playhead is, in seconds. */
  playhead: number;
  scrolled: RefObject<{ x: number; y: number }>;
  scrollTo: (to: { x: number; y: number }) => void;
  /** Two fingers are on the roll, or no longer are. */
  onPinch: (on: boolean) => void;
}) {
  const { zoom } = useRollLook();
  const latest = useRef({ song, bars, opensAt, g, view, size, left, playhead, zoom, onPinch, scrollTo });
  latest.current = { song, bars, opensAt, g, view, size, left, playhead, zoom, onPinch, scrollTo };

  // How the roll was drawn last, and what's to stay where it is on the glass when it's next drawn at another size.
  const drawn = useRef(g);
  const still = useRef({ x: 0, y: 0 });
  useLayoutEffect(() => {
    const was = drawn.current;
    drawn.current = g;
    if (was.pps === g.pps && was.rowH === g.rowH && was.top === g.top) return;
    const { x, y } = scrolled.current;
    latest.current.scrollTo({
      x: scrollKeeping(x, still.current.x, g.pps / was.pps, size.width - view.w),
      y: scrollKeeping(y + (g.top - was.top) * was.rowH, still.current.y, g.rowH / was.rowH, size.height - view.h),
    });
    still.current = { x: 0, y: 0 };
    // Only when its scale or its top row changes, not as it's scrolled or resized.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [g.pps, g.rowH, g.top]);

  /** Zooms `by` from `from`, keeping `at` (points into the notes' room) where it is. */
  const zoomFrom = useCallback((from: RollZoom, by: RollZoom, at: { x: number; y: number }) => {
    const { song: s, bars: n, opensAt: rowH, view: v, zoom: now } = latest.current;
    const next = { across: zoomAcross(s, v.w, n, from.across, by.across), tall: zoomTall(rowH, from.tall, by.tall) };
    if (next.across === now.across && next.tall === now.tall) return;
    still.current = at;
    setRollZoom(next);
  }, []);
  const zoomBy = useCallback(
    (by: RollZoom) => {
      const { g: geo, view: v, playhead: t, zoom: now } = latest.current;
      const head = t * geo.pps - scrolled.current.x;
      zoomFrom(now, by, { x: head >= 0 && head <= v.w ? head : v.w / 2, y: v.h / 2 });
    },
    [scrolled, zoomFrom],
  );

  // ==== Two fingers ====
  const box = useRef<HostInstance>(null);
  const corner = useRef({ x: 0, y: 0 });
  const measure = useCallback(() => box.current?.measureInWindow((x, y) => (corner.current = { x, y })), []);
  const pinch = useRef<{ gap: number; upDown: boolean; zoom: RollZoom; middle: { x: number; y: number } } | null>(null);
  type Touches = GestureResponderEvent['nativeEvent']['touches'];
  const start = (t: Touches) => {
    if (t.length === 1) measure();
    if (t.length !== 2) return;
    const [a, b] = [t[0]!, t[1]!];
    const upDown = pinchIsUpDown({ x: a.pageX, y: a.pageY }, { x: b.pageX, y: b.pageY });
    pinch.current = { gap: gapOf(t, upDown), upDown, zoom: latest.current.zoom, middle: middleOf(t) };
    latest.current.onPinch(true);
  };
  const move = (t: Touches) => {
    const p = pinch.current;
    if (!p || t.length !== 2) return;
    const by = pinchBy(p.gap, gapOf(t, p.upDown));
    const middle = middleOf(t);
    // Two fingers moving together move the roll with them.
    const { view: v, size: s, left: keys } = latest.current;
    const held = { x: Math.max(0, Math.min(s.width - v.w, scrolled.current.x - (middle.x - p.middle.x))), y: Math.max(0, Math.min(s.height - v.h, scrolled.current.y - (middle.y - p.middle.y))) };
    if (held.x !== scrolled.current.x || held.y !== scrolled.current.y) latest.current.scrollTo(held);
    p.middle = middle;
    zoomFrom(p.zoom, p.upDown ? { across: 1, tall: by } : { across: by, tall: 1 }, { x: middle.x - corner.current.x - keys, y: middle.y - corner.current.y });
  };
  const end = (t: Touches) => {
    if (t.length >= 2 || !pinch.current) return;
    pinch.current = null;
    latest.current.onPinch(false);
  };
  // Closed with two fingers still down, nothing is left held.
  useEffect(() => () => void (pinch.current && latest.current.onPinch(false)), []);
  return {
    zoomBy,
    box,
    onLayout: measure,
    touches: {
      onTouchStart: (e: GestureResponderEvent) => start(e.nativeEvent.touches),
      onTouchMove: (e: GestureResponderEvent) => move(e.nativeEvent.touches),
      onTouchEnd: (e: GestureResponderEvent) => end(e.nativeEvent.touches),
      onTouchCancel: (e: GestureResponderEvent) => end(e.nativeEvent.touches),
    },
  };
}

type Fingers = readonly { pageX: number; pageY: number }[];
const middleOf = (t: Fingers) => ({ x: (t[0]!.pageX + t[1]!.pageX) / 2, y: (t[0]!.pageY + t[1]!.pageY) / 2 });
const gapOf = (t: Fingers, upDown: boolean) => (upDown ? Math.abs(t[0]!.pageY - t[1]!.pageY) : Math.hypot(t[0]!.pageX - t[1]!.pageX, t[0]!.pageY - t[1]!.pageY));
