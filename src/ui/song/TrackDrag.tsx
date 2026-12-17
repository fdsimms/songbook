import React, { useMemo, useRef, useSyncExternalStore } from 'react';
import { Text, View, type GestureResponderEvent, type LayoutChangeEvent } from 'react-native';
import { groupDrop, type GroupDrop } from '../../core/groups';
import type { Track } from '../../core/types';
import { radius, size, useColors, weight } from '../theme';

/**
 * Touch and hold a track's name in Layers and drag it onto a group's row (or one of its tracks') to put it
 * in that group, or onto a track in no group (or New track) to take it out. What a drop does is
 * `groupDrop` (src/core/groups.ts), which the label on the row under the finger reads too. The Group
 * chips in a track's panel do the same without dragging.
 *
 * The raw touch events carry it, not a responder: the name, the buttons and the sliders keep their own
 * touches, and a hold is only a finger that stayed put. The page is held still (ScrollHold.tsx) once the
 * track is lifted, so the drag doesn't scroll it.
 */

/** How long a finger stays put on a name before the track lifts. */
const HOLD_MS = 350;
/** How far a finger can wander during the hold before it is a scroll instead. */
const WANDER = 8;
/** The row id for New track, which has no track. */
export const NEW_ROW = 'new';

interface Box {
  y: number;
  h: number;
}
interface Drag {
  id: string;
  dy: number;
  /** The row under the middle of the lifted track: a track's id or `NEW_ROW`; undefined past either end. */
  over: string | undefined;
}

export interface TrackDragHandlers {
  onTouchStart: (e: GestureResponderEvent) => void;
  onTouchMove: (e: GestureResponderEvent) => void;
  onTouchEnd: () => void;
  onTouchCancel: () => void;
}

export interface TrackDrag {
  /** For a row's `onLayout`: where it is in the header column. */
  onBox: (id: string) => (e: LayoutChangeEvent) => void;
  /** The touch handlers for the name of track `id`; none while a recording is going or for a track that can't be grouped. */
  handlers: (id: string) => TrackDragHandlers | undefined;
  /** Whether a drag ended a moment ago, so the tap that follows it isn't a tap. */
  justDropped: () => boolean;
  subscribe: (listener: () => void) => () => void;
  get: () => Drag | null;
  boxes: React.RefObject<Record<string, Box>>;
}

export function useTrackDrag({ tracks, enabled, hold, onDrop }: { tracks: readonly Track[]; enabled: boolean; hold: (held: boolean) => void; onDrop: (trackId: string, drop: GroupDrop) => void }): TrackDrag {
  // Read at the time of the touch, so a hold started before the song changed still decides by what is there now.
  const latest = useRef({ tracks, enabled, hold, onDrop });
  latest.current = { tracks, enabled, hold, onDrop };
  return useMemo(() => {
    const boxes: { current: Record<string, Box> } = { current: {} };
    const listeners = new Set<() => void>();
    let drag: Drag | null = null;
    let pending: { id: string; x: number; y: number; timer: ReturnType<typeof setTimeout> } | null = null;
    let startY = 0;
    let endedAt = 0;
    const set = (next: Drag | null) => {
      drag = next;
      for (const l of listeners) l();
    };
    const cancelPending = () => {
      if (pending) clearTimeout(pending.timer);
      pending = null;
    };
    const rowUnder = (id: string, dy: number): string | undefined => {
      const from = boxes.current[id];
      if (!from) return undefined;
      const middle = from.y + from.h / 2 + dy;
      return Object.keys(boxes.current).find((k) => middle >= boxes.current[k].y && middle < boxes.current[k].y + boxes.current[k].h);
    };
    const finish = (drop: boolean) => {
      cancelPending();
      if (!drag) return;
      const { id, over } = drag;
      set(null);
      latest.current.hold(false);
      endedAt = Date.now();
      if (!drop || over === undefined) return;
      const result = groupDrop(latest.current.tracks, id, over === NEW_ROW ? null : over);
      if (result) latest.current.onDrop(id, result);
    };
    const handlers = (id: string): TrackDragHandlers | undefined => {
      const track = latest.current.tracks.find((t) => t.id === id);
      if (!latest.current.enabled || !track || track.isGroup || track.reference) return undefined;
      return {
        onTouchStart: (e) => {
          cancelPending();
          if (e.nativeEvent.touches.length !== 1) return;
          const { pageX, pageY } = e.nativeEvent;
          startY = pageY;
          pending = {
            id,
            x: pageX,
            y: pageY,
            timer: setTimeout(() => {
              pending = null;
              latest.current.hold(true);
              set({ id, dy: 0, over: rowUnder(id, 0) });
            }, HOLD_MS),
          };
        },
        onTouchMove: (e) => {
          const { pageX, pageY } = e.nativeEvent;
          if (pending && (Math.abs(pageX - pending.x) > WANDER || Math.abs(pageY - pending.y) > WANDER)) cancelPending();
          if (drag) set({ ...drag, dy: pageY - startY, over: rowUnder(drag.id, pageY - startY) });
        },
        onTouchEnd: () => finish(true),
        onTouchCancel: () => finish(false),
      };
    };
    return {
      onBox: (id) => (e) => {
        const { y, height } = e.nativeEvent.layout;
        boxes.current[id] = { y, h: height };
      },
      handlers,
      justDropped: () => Date.now() - endedAt < 300,
      subscribe: (listener) => {
        listeners.add(listener);
        return () => void listeners.delete(listener);
      },
      get: () => drag,
      boxes,
    };
  }, []);
}

/** What dropping would do, as the row under the finger says it. */
function dropLabel(drop: GroupDrop): string {
  return drop.kind === 'join' ? `Add to ${drop.group.name}` : `Take out of ${drop.from.name}`;
}

/**
 * Over the header column while a track is lifted: the track following the finger, and an outline and a
 * label on the row under it that say what letting go does. Drawn from the same boxes the drop reads.
 */
export function TrackDragLayer({ drag, tracks, colorOf }: { drag: TrackDrag; tracks: readonly Track[]; colorOf: (track: Track) => string }) {
  const c = useColors();
  const now = useSyncExternalStore(drag.subscribe, drag.get);
  if (!now) return null;
  const track = tracks.find((t) => t.id === now.id);
  const from = drag.boxes.current[now.id];
  if (!track || !from) return null;
  const over = now.over === undefined ? undefined : drag.boxes.current[now.over];
  const drop = now.over === undefined ? null : groupDrop(tracks, now.id, now.over === NEW_ROW ? null : now.over);
  return (
    <View pointerEvents="none" style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 }}>
      {over && drop ? (
        <View style={{ position: 'absolute', left: 0, right: 0, top: over.y, height: over.h, borderWidth: 2, borderStyle: 'dashed', borderColor: c.accent, backgroundColor: c.accentSoft, justifyContent: 'flex-end', alignItems: 'center', paddingBottom: 6 }}>
          <Text numberOfLines={1} style={{ color: c.onAccent, backgroundColor: c.accent, fontSize: size.tiny, fontWeight: weight.bold, borderRadius: radius.pill, paddingHorizontal: 8, paddingVertical: 3, overflow: 'hidden', maxWidth: '96%' }}>
            {dropLabel(drop)}
          </Text>
        </View>
      ) : null}
      <View
        style={{
          position: 'absolute',
          left: 0,
          right: 0,
          top: from.y + now.dy,
          height: from.h,
          flexDirection: 'row',
          backgroundColor: c.fill,
          borderWidth: 2,
          borderColor: c.accent,
          shadowColor: '#000',
          shadowOpacity: 0.5,
          shadowRadius: 10,
          shadowOffset: { width: 0, height: 6 },
          elevation: 8,
        }}
      >
        <View style={{ width: 4, backgroundColor: colorOf(track) }} />
        <Text numberOfLines={1} style={{ flex: 1, alignSelf: 'center', paddingHorizontal: 8, color: c.ink, fontSize: size.small, fontWeight: weight.semibold }}>
          {track.name}
        </Text>
      </View>
    </View>
  );
}
