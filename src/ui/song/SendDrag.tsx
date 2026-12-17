import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Animated, PanResponder, Pressable, Text, View, type HostInstance, type NativeScrollEvent, type NativeSyntheticEvent, type ScrollViewInstance } from 'react-native';
import { applySendDrop, edgeScrollStep, sendBusAt, type SendBus } from '../../core/sendDrop';
import type { Song } from '../../core/types';
import { useApp } from '../../state/AppState';
import type { Change } from '../../state/useSong';
import { radius, size, space, trackColors, useColors, weight } from '../theme';
import { useScrollHold } from './ScrollHold';

/**
 * Dragging a track onto the song reverb or song echo on the mixer's strips: hold the track's name, drag it
 * onto the strip and let go, and the track sends `DROP_SEND` of itself there (src/core/sendDrop.ts decides
 * that, and what each strip says while a track is over it). A tap on the name still opens the track, and a
 * swipe still scrolls the strips: the track is only lifted by a finger held still on its name for `LIFT_MS`.
 *
 * `useSendDrag` is the one drag the mixer has at a time, `LiftName` is a track's name taking part in it,
 * and `DropOutline` is what a strip draws while one is going. The strips scroll by themselves when the
 * finger nears an edge, so the song reverb and song echo can be reached on a narrow phone.
 */

/** How long a finger rests on a name before the track lifts, and how far it may move meanwhile (a longer move is a scroll). */
const LIFT_MS = 250;
const MOVE_SLOP = 10;
const GHOST_W = 128;
/** The lifted name rides this far above the finger, so the finger doesn't hide it. */
const GHOST_ABOVE = 64;
/** How far above or below the strips the finger may be and still count as over one. */
const REACH = 30;

export interface SendDragApi {
  lift(id: string, x: number, y: number): void;
  move(x: number, y: number): void;
  drop(): void;
  cancel(): void;
  /** What the accessibility actions on a name do: the drop without the drag. */
  sendTo(id: string, bus: SendBus): void;
}

export interface SendDrag {
  api: SendDragApi;
  /** The strips' scroll view, which scrolls under a lifted track near its edges, and where it has got to. */
  scrollRef: React.RefObject<ScrollViewInstance | null>;
  onScroll: (e: NativeSyntheticEvent<NativeScrollEvent>) => void;
  /** The view the strips are in, measured for where the finger is over them. */
  frameRef: React.RefObject<HostInstance | null>;
  /** The id of the track lifted, and the strip it is over. */
  lifted: string | null;
  over: SendBus | null;
  /** The lifted name following the finger: drawn over the strips by the mixer. */
  ghost: React.ReactNode;
}

export function useSendDrag({ song, change, kinds, width, onSent }: { song: Song; change: Change; kinds: readonly string[]; width: number; onSent: () => void }): SendDrag {
  const c = useColors();
  const scrollRef = useRef<ScrollViewInstance>(null);
  const frameRef = useRef<HostInstance>(null);
  const scrollX = useRef(0);
  const frame = useRef({ x: 0, y: 0, w: 0, h: 0 });
  const finger = useRef({ x: 0, y: 0 });
  const [state, setState] = useState<{ id: string; over: SendBus | null } | null>(null);
  const current = useRef(state);
  // The lifted name moves with the finger without drawing the mixer again for every move.
  const pos = useRef(new Animated.ValueXY()).current;
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);
  const latest = useRef({ song, change, kinds, width, onSent });
  latest.current = { song, change, kinds, width, onSent };

  const api = useMemo<SendDragApi>(() => {
    const show = (next: { id: string; over: SendBus | null } | null) => {
      current.current = next;
      setState(next);
    };
    const near = () => {
      const f = frame.current;
      return f.w > 0 && finger.current.y >= f.y - REACH && finger.current.y <= f.y + f.h + REACH;
    };
    const refresh = () => {
      const f = frame.current;
      const rel = finger.current.x - f.x;
      const over = near() && rel >= 0 && rel <= f.w ? sendBusAt(latest.current.kinds, rel + scrollX.current, latest.current.width) : null;
      const now = current.current;
      if (now && now.over !== over) show({ id: now.id, over });
      pos.setValue({ x: Math.max(0, Math.min(Math.max(0, f.w - GHOST_W), rel - GHOST_W / 2)), y: finger.current.y - f.y - GHOST_ABOVE });
    };
    const tick = () => {
      const f = frame.current;
      if (near()) {
        const max = Math.max(0, latest.current.kinds.length * latest.current.width - f.w);
        const step = edgeScrollStep(finger.current.x - f.x, f.w, scrollX.current, max);
        if (step !== 0) {
          scrollX.current += step;
          scrollRef.current?.scrollTo({ x: scrollX.current, animated: false });
        }
      }
      refresh();
    };
    const stop = () => {
      if (timer.current) clearInterval(timer.current);
      timer.current = null;
    };
    return {
      lift(id, x, y) {
        finger.current = { x, y };
        show({ id, over: null });
        frameRef.current?.measureInWindow((fx, fy, fw, fh) => {
          frame.current = { x: fx, y: fy, w: fw, h: fh };
          refresh();
        });
        stop();
        timer.current = setInterval(tick, 16);
      },
      move(x, y) {
        finger.current = { x, y };
        refresh();
      },
      drop() {
        const now = current.current;
        stop();
        show(null);
        if (!now?.over) return;
        const bus = now.over;
        latest.current.change((s) => applySendDrop(s, now.id, bus, new Date()));
        latest.current.onSent();
      },
      cancel() {
        stop();
        show(null);
      },
      sendTo(id, bus) {
        latest.current.change((s) => applySendDrop(s, id, bus, new Date()));
        latest.current.onSent();
      },
    };
  }, [pos]);
  useEffect(() => () => api.cancel(), [api]);

  const track = state ? song.tracks.find((t) => t.id === state.id) : undefined;
  const ghost =
    state && track ? (
      <Animated.View
        pointerEvents="none"
        style={{
          position: 'absolute',
          left: 0,
          top: 0,
          width: GHOST_W,
          zIndex: 10,
          transform: pos.getTranslateTransform(),
          flexDirection: 'row',
          alignItems: 'center',
          gap: space.sm,
          paddingVertical: space.sm,
          paddingLeft: space.sm,
          paddingRight: space.md,
          borderRadius: radius.md,
          backgroundColor: c.raised,
          borderWidth: 1,
          borderColor: c.border,
          shadowColor: '#000',
          shadowOpacity: 0.3,
          shadowRadius: 12,
          shadowOffset: { width: 0, height: 6 },
          elevation: 8,
        }}
      >
        <View style={{ width: 4, height: 18, borderRadius: radius.pill, backgroundColor: track.isGroup ? c.inkSoft : trackColors[song.tracks.indexOf(track) % trackColors.length] }} />
        <Text numberOfLines={1} style={{ flexShrink: 1, color: c.ink, fontSize: size.small, fontWeight: weight.semibold }}>
          {track.name}
        </Text>
      </Animated.View>
    ) : null;
  return {
    api,
    scrollRef,
    frameRef,
    onScroll: (e) => {
      scrollX.current = e.nativeEvent.contentOffset.x;
    },
    lifted: state?.id ?? null,
    over: state?.over ?? null,
    ghost,
  };
}

/** An extra thing a screen reader can do on a track's name: send it without dragging. */
export interface LiftAction {
  name: string;
  label: string;
  run: () => void;
}

/**
 * A track's name on its strip: a tap opens the track, and a finger held on it lifts the track to drag
 * (`useSendDrag`). Lifting holds the strips and the page still (ScrollHold.tsx), so the drag isn't
 * taken over as a scroll; a finger that moves before then is a scroll, and is let go.
 */
export function LiftName({
  drag,
  id,
  label,
  selected,
  dimmed,
  lifted,
  height,
  actions,
  onTap,
  children,
}: {
  drag: SendDragApi;
  id: string;
  label: string;
  selected: boolean;
  dimmed?: boolean;
  lifted: boolean;
  height: number;
  actions: LiftAction[];
  onTap: () => void;
  children: React.ReactNode;
}) {
  const holdDown = useScrollHold('down');
  const holdAcross = useScrollHold('across');
  const [pressed, setPressed] = useState(false);
  const latest = useRef({ drag, id, onTap });
  latest.current = { drag, id, onTap };
  const gesture = useRef({ timer: null as ReturnType<typeof setTimeout> | null, lifted: false, last: { x: 0, y: 0 } });
  const responder = useMemo(() => {
    const g = gesture.current;
    const clear = () => {
      if (g.timer) clearTimeout(g.timer);
      g.timer = null;
    };
    const end = () => {
      clear();
      g.lifted = false;
      holdDown(false);
      holdAcross(false);
      setPressed(false);
    };
    return PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onPanResponderTerminationRequest: () => !g.lifted,
      onPanResponderGrant: (e) => {
        g.lifted = false;
        g.last = { x: e.nativeEvent.pageX, y: e.nativeEvent.pageY };
        setPressed(true);
        clear();
        g.timer = setTimeout(() => {
          g.timer = null;
          g.lifted = true;
          holdDown(true);
          holdAcross(true);
          latest.current.drag.lift(latest.current.id, g.last.x, g.last.y);
        }, LIFT_MS);
      },
      onPanResponderMove: (_e, s) => {
        g.last = { x: s.moveX, y: s.moveY };
        if (g.lifted) latest.current.drag.move(s.moveX, s.moveY);
        else if (Math.hypot(s.dx, s.dy) > MOVE_SLOP) clear();
      },
      onPanResponderRelease: (_e, s) => {
        const wasLifted = g.lifted;
        end();
        if (wasLifted) latest.current.drag.drop();
        else if (Math.hypot(s.dx, s.dy) <= MOVE_SLOP) latest.current.onTap();
      },
      onPanResponderTerminate: () => {
        const wasLifted = g.lifted;
        end();
        if (wasLifted) latest.current.drag.cancel();
      },
    });
  }, [holdDown, holdAcross]);
  useEffect(
    () => () => {
      if (gesture.current.timer) clearTimeout(gesture.current.timer);
      if (gesture.current.lifted) latest.current.drag.cancel();
    },
    [],
  );
  return (
    <View
      accessible
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ selected }}
      accessibilityActions={[{ name: 'activate' }, ...actions.map((a) => ({ name: a.name, label: a.label }))]}
      onAccessibilityAction={(e) => {
        const name = e.nativeEvent.actionName;
        if (name === 'activate') onTap();
        else actions.find((a) => a.name === name)?.run();
      }}
      style={{ height, opacity: lifted ? 0.35 : pressed ? 0.6 : dimmed ? 0.55 : 1 }}
      {...responder.panHandlers}
    >
      {children}
    </View>
  );
}

/**
 * What a song reverb or song echo strip draws while a track is dragged: a dashed outline marking it as
 * a place to drop, and a wash and solid outline while the track is over it. Laid over the strip, so
 * nothing in it moves.
 */
export function DropOutline({ dragging, over }: { dragging: boolean; over: boolean }) {
  const c = useColors();
  if (!dragging) return null;
  return (
    <>
      {over ? <View pointerEvents="none" style={{ position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, backgroundColor: c.accentSoft, opacity: 0.3 }} /> : null}
      <View
        pointerEvents="none"
        style={{ position: 'absolute', left: 2, right: 2, top: 2, bottom: 2, borderRadius: radius.sm, borderWidth: over ? 2 : 1.5, borderStyle: over ? 'solid' : 'dashed', borderColor: c.accent }}
      />
    </>
  );
}

/** Whether the hint shows, and putting it away: dismissed by the person, or once a track has been dropped. */
export function useSendDragHint(canDrag: boolean): { show: boolean; dismiss: () => void } {
  const { settings, updateSettings } = useApp();
  const seen = settings.sendDragHintSeen;
  const dismiss = useCallback(() => {
    if (!seen) void updateSettings({ sendDragHintSeen: true });
  }, [seen, updateSettings]);
  return { show: canDrag && !seen, dismiss };
}

/** The one line above the strips that says the drag is there. */
export function SendDragHint({ onDismiss }: { onDismiss: () => void }) {
  const c = useColors();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: space.sm, paddingHorizontal: space.lg }}>
      <Text style={{ flex: 1, color: c.inkSoft, fontSize: size.tiny, lineHeight: 16 }}>Hold a track's name, then drag it to Song reverb or Song echo.</Text>
      <Pressable accessibilityRole="button" accessibilityLabel="Got it, hide this hint" hitSlop={8} onPress={onDismiss} style={({ pressed }) => ({ opacity: pressed ? 0.6 : 1 })}>
        <Text style={{ color: c.accent, fontSize: size.tiny, fontWeight: weight.semibold }}>Got it</Text>
      </Pressable>
    </View>
  );
}
