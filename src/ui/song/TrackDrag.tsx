import React, { useMemo, useRef, useSyncExternalStore } from 'react';
import { Text, View, type GestureResponderEvent, type LayoutChangeEvent } from 'react-native';
import { groupOf } from '../../core/groups';
import { trackDrop, type OverRow, type TrackDrop } from '../../core/trackOrder';
import type { Track } from '../../core/types';
import { radius, shadow, size, space, stroke, useColors, weight } from '../theme';

/**
 * Touch and hold a track's or a group's name in Layers and drag it: between two rows to put it there, or a
 * track onto the middle of a group (or of one of its tracks) to put it in that group. What a drop does is
 * `trackDrop` (src/core/trackOrder.ts), which the line or the outline drawn on the way reads too. Move up, Move
 * down and the Group chips in a track's panel do the same without dragging.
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
  /** The row under the middle of the lifted track; undefined past either end. */
  over: OverRow | undefined;
}

export interface TrackDragHandlers {
  onTouchStart: (e: GestureResponderEvent) => void;
  onTouchMove: (e: GestureResponderEvent) => void;
  onTouchEnd: () => void;
  onTouchCancel: () => void;
}

export interface TrackDrag {
  /** For a row's `onLayout`: where it is in the header column, and how tall. */
  onBox: (id: string) => (e: LayoutChangeEvent) => void;
  /** The touch handlers for the name of track `id`; none while a recording is going. */
  handlers: (id: string) => TrackDragHandlers | undefined;
  /** Whether a drag ended a moment ago, so the tap that follows it isn't a tap. */
  justDropped: () => boolean;
  subscribe: (listener: () => void) => () => void;
  get: () => Drag | null;
  /** Where each row shown is now, in order. */
  boxes: () => Map<string, Box>;
  /** The groups whose tracks aren't shown. */
  folded: () => readonly string[];
  rowH: () => number;
}

export function useTrackDrag(props: {
  tracks: readonly Track[];
  /** The ids of the rows shown, in order, New track's (`NEW_ROW`) last. */
  shown: readonly string[];
  /** The groups folded shut. */
  folded: readonly string[];
  /** How tall a track's own row is, without what's shown under it: what's lifted. */
  rowH: number;
  enabled: boolean;
  hold: (held: boolean) => void;
  onDrop: (trackId: string, drop: TrackDrop) => void;
}): TrackDrag {
  // Read at the time of the touch, so a hold started before the song changed still decides by what is there now.
  const latest = useRef(props);
  latest.current = props;
  return useMemo(() => {
    const measured: Record<string, Box> = {};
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
    // Stacked from their heights, since a row that only moved isn't measured again everywhere (the web preview).
    const boxes = (): Map<string, Box> => {
      const rows = latest.current.shown.filter((id) => measured[id]);
      let y = Math.min(...rows.map((id) => measured[id].y));
      return new Map(
        rows.map((id) => {
          const box = { y, h: measured[id].h };
          y += box.h;
          return [id, box];
        }),
      );
    };
    const rowUnder = (id: string, dy: number): OverRow | undefined => {
      const rows = boxes();
      const from = rows.get(id);
      if (!from) return undefined;
      const middle = from.y + latest.current.rowH / 2 + dy;
      for (const [row, box] of rows) if (middle >= box.y && middle < box.y + box.h) return { id: row === NEW_ROW ? null : row, at: (middle - box.y) / box.h };
      return undefined;
    };
    const finish = (drop: boolean) => {
      cancelPending();
      if (!drag) return;
      const { id, over } = drag;
      set(null);
      latest.current.hold(false);
      endedAt = Date.now();
      if (!drop || over === undefined) return;
      const result = trackDrop(latest.current.tracks, id, over, latest.current.folded);
      if (result) latest.current.onDrop(id, result);
    };
    const handlers = (id: string): TrackDragHandlers | undefined => {
      const track = latest.current.tracks.find((t) => t.id === id);
      if (!latest.current.enabled || !track) return undefined;
      return {
        onTouchStart: (e) => {
          cancelPending();
          if (e.nativeEvent.touches.length !== 1) return;
          const { pageX, pageY } = e.nativeEvent.touches[0] ?? e.nativeEvent;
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
          const { pageX, pageY } = e.nativeEvent.touches[0] ?? e.nativeEvent;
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
        measured[id] = { y, h: height };
      },
      handlers,
      justDropped: () => Date.now() - endedAt < 300,
      subscribe: (listener) => {
        listeners.add(listener);
        return () => void listeners.delete(listener);
      },
      get: () => drag,
      boxes,
      folded: () => latest.current.folded,
      rowH: () => latest.current.rowH,
    };
  }, []);
}

/** What dropping would change about the track's group, or null when it stays in the one it's in. */
function dropLabel(drop: TrackDrop, own: Track | null): string | null {
  if (drop.kind === 'join' || (drop.group && drop.group.id !== own?.id)) return `Add to ${drop.group!.name}`;
  return drop.from ? `Take out of ${drop.from.name}` : null;
}

/** How thick the line is that shows where a track goes between two rows. It goes through the middle of the lifted track, so the name is at the top of that. */
const LINE = 3;

/**
 * Over the header column while a track is lifted: the track following the finger, and what letting go does, a line
 * between the two rows it goes between (starting further in when that's inside a group) or an outline on the group
 * it joins, with a label when its group changes. Drawn from the same boxes the drop reads.
 */
export function TrackDragLayer({ drag, tracks, colorOf }: { drag: TrackDrag; tracks: readonly Track[]; colorOf: (track: Track) => string }) {
  const c = useColors();
  const now = useSyncExternalStore(drag.subscribe, drag.get);
  if (!now) return null;
  const track = tracks.find((t) => t.id === now.id);
  const rows = drag.boxes();
  const from = rows.get(now.id);
  if (!track || !from) return null;
  const drop = now.over ? trackDrop(tracks, now.id, now.over, drag.folded()) : null;
  const text = drop && dropLabel(drop, groupOf(tracks, track));
  const label = text ? (
    <Text numberOfLines={2} style={{ color: c.onAccent, backgroundColor: c.accent, fontSize: size.tiny, fontWeight: weight.bold, textAlign: 'center', borderRadius: radius.sm, paddingHorizontal: space.xs, paddingVertical: space.xxs, overflow: 'hidden', maxWidth: '96%' }}>
      {text}
    </Text>
  ) : null;
  const joins = drop?.kind === 'join' && now.over?.id ? rows.get(now.over.id) : undefined;
  const beside = drop?.kind === 'place' ? rows.get(drop.beside ?? NEW_ROW) : undefined;
  const lineY = drop?.kind === 'place' && beside ? (drop.edge === 'above' ? beside.y : beside.y + beside.h) : null;
  return (
    <View pointerEvents="none" style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 }}>
      {joins ? (
        <View style={{ position: 'absolute', left: 0, right: 0, top: joins.y, height: joins.h, borderWidth: stroke.ring, borderStyle: 'dashed', borderColor: c.accent, backgroundColor: c.accentSoft, justifyContent: 'flex-end', alignItems: 'center', paddingBottom: space.xsm }}>{label}</View>
      ) : null}
      <View
        style={{
          position: 'absolute',
          left: 0,
          right: 0,
          top: from.y + now.dy,
          height: drag.rowH(),
          flexDirection: 'row',
          backgroundColor: c.fill,
          borderWidth: stroke.ring,
          borderColor: c.accent,
          ...shadow.lift,
        }}
      >
        <View style={{ width: 4, backgroundColor: colorOf(track) }} />
        <Text numberOfLines={1} style={{ flex: 1, paddingTop: space.xs, paddingHorizontal: space.sm, color: c.ink, fontSize: size.small, fontWeight: weight.semibold }}>
          {track.name}
        </Text>
      </View>
      {lineY !== null && drop?.kind === 'place' ? (
        <View style={{ position: 'absolute', left: drop.group ? space.lg : 0, right: 0, top: lineY - LINE / 2, alignItems: 'center' }}>
          <View style={{ alignSelf: 'stretch', height: LINE, borderRadius: LINE / 2, backgroundColor: c.accent }} />
          {label ? <View style={{ position: 'absolute', top: LINE + space.xxs, maxWidth: '96%' }}>{label}</View> : null}
        </View>
      ) : null}
    </View>
  );
}
