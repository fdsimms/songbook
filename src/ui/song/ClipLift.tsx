import React, { useMemo, useRef, useSyncExternalStore } from 'react';
import { Text, View, type HostInstance } from 'react-native';
import { pickedClips } from '../../core/clipGroup';
import { clipLanding, dropRefusal, LIFT_SLACK, type ClipLanding } from '../../core/clipToTrack';
import { steppedOn } from '../../core/detents';
import { edgeScrollStep } from '../../core/edgeScroll';
import type { SnapGrid } from '../../core/grid';
import { barBeatLabel } from '../../core/timeline';
import { rowTop, type TrackRow } from '../../core/trackRows';
import type { Song, Track } from '../../core/types';
import type { Storage } from '../../state/storage';
import { useTextScale } from '../AppFont';
import { tap } from '../kit';
import { radius, shadow, size, space, stroke, tabular, useColors, weight } from '../theme';
import { CLIP_CORNER, CLIP_RING, ClipFace } from './ClipFace';
import type { TimelineScroll } from './ScrollHold';

/**
 * A clip held until it lifts, then carried along its track, to another one, or onto New track. Where it would land
 * (the dashed outline, the badge) and what letting go does are one question, `clipLanding` (src/core/clipToTrack.ts).
 *
 * As with a track lifted by its name (TrackDrag.tsx), the raw touch events carry it, not a responder: the clip's own
 * responder and the cut drawn through it (DrawCut.tsx) stand down while anything is lifted. The clip's press holds the
 * page and the timeline still, and both scroll by themselves while the finger is near one of their edges.
 *
 * The lift is kept outside React state, so a finger moving draws only `ClipLiftLayer` again and not the whole pane.
 */

type Point = { x: number; y: number };

/** The clips off their track, held by one of them, and how far they've been carried, in points on the timeline. */
interface Lift {
  ids: readonly string[];
  clipId: string;
  dx: number;
  dy: number;
}

interface LiftProps {
  song: Song;
  /** Each row's track as shown, null for New track, and its height (src/core/trackRows.ts). */
  shown: readonly (Track | null)[];
  rows: readonly TrackRow[];
  rowH: number;
  /** How far down the timeline the first row is. */
  lanesTop: number;
  pps: number;
  snap: SnapGrid | null;
  /** The timeline as seen, for its place on the screen, and its scroll. */
  timeline: React.RefObject<HostInstance | null>;
  across: TimelineScroll;
  /** The page the rows scroll up and down in, how far it's scrolled, and how far down it the timeline starts. */
  page: React.RefObject<(HostInstance & { scrollTo(to: { y: number; animated: boolean }): void }) | null>;
  pageY: React.RefObject<number>;
  rowsTop: React.RefObject<number>;
  onLift: () => void;
  /** Let go where they can land. `to` is the track they go on, null for a new one, and undefined when they only move along. */
  onDrop: (ids: readonly string[], to: string | null | undefined, by: number) => void;
}

export interface ClipLift {
  /** Lifts the clips, held by `clipId`, with the finger at `at`. */
  start: (ids: readonly string[], clipId: string, at: Point) => void;
  /** The finger holding `clipId`; with `fingers` more than one it's a pinch, and the clips go back. */
  move: (clipId: string, at: Point, fingers: number) => void;
  /** Lets go of the clips `clipId` holds: they land, or go back when `drop` is false. True when it was holding any. */
  end: (clipId: string, drop: boolean) => boolean;
  subscribe: (listener: () => void) => () => void;
  get: () => Lift | null;
  landing: () => ClipLanding | null;
  props: () => LiftProps;
}

/** How near an edge the finger has to be for the timeline or the page to scroll, and how far each tick goes at the edge itself. */
const EDGE = 36;
const MAX_STEP = 9;
const TICK_MS = 16;

export function useClipLift(props: LiftProps): ClipLift {
  const latest = useRef(props);
  latest.current = props;
  return useMemo(() => {
    const listeners = new Set<() => void>();
    let lift: Lift | null = null;
    let finger: Point = { x: 0, y: 0 };
    // The finger and the two scrolls as the clips lifted: how far they're carried is what all three have moved since.
    let from = { finger, x: 0, y: 0 };
    let y = 0;
    let across: { left: number; width: number } | null = null;
    let down: { top: number; height: number } | null = null;
    let timer: ReturnType<typeof setInterval> | null = null;
    let felt: ClipLanding | null = null;
    const landing = () => (lift ? clipLanding({ ...latest.current, ...lift }) : null);
    const show = () => {
      for (const l of listeners) l();
    };
    const carry = () => {
      if (!lift) return;
      lift = { ...lift, dx: finger.x - from.finger.x + latest.current.across.get().x - from.x, dy: finger.y - from.finger.y + y - from.y };
      const next = landing();
      // A tick as it comes over another row, and each time Snap puts it on another step.
      if (next && felt && (next.index !== felt.index || (latest.current.snap && steppedOn(felt.by, next.by)))) tap();
      felt = next;
      show();
    };
    const scroll = () => {
      if (!lift) return;
      const p = latest.current;
      const t = p.across.get();
      // Only the way the finger has gone, so a clip picked up near an edge doesn't set off by itself.
      const sideways = across && Math.abs(finger.x - from.finger.x) > LIFT_SLACK ? edgeScrollStep(finger.x, across.left, across.left + across.width, EDGE, MAX_STEP) : 0;
      const x = Math.min(t.max, Math.max(0, t.x + sideways));
      const upDown = down && Math.abs(finger.y - from.finger.y) > LIFT_SLACK ? edgeScrollStep(finger.y, down.top, down.top + down.height, EDGE, MAX_STEP) : 0;
      // No further down than New track, the last row there is to land on.
      const lowest = Math.max(y, p.rowsTop.current + p.lanesTop + rowTop(p.rows, p.rows.length) - (down?.height ?? 0));
      const nextY = Math.min(lowest, Math.max(0, y + upDown));
      if (x === t.x && nextY === y) return;
      if (x !== t.x) p.across.to(x);
      if (nextY !== y) p.page.current?.scrollTo({ y: nextY, animated: false });
      y = nextY;
      carry();
    };
    return {
      start: (ids, clipId, at) => {
        if (lift || ids.length === 0) return;
        const p = latest.current;
        y = p.pageY.current;
        finger = at;
        from = { finger: at, x: p.across.get().x, y };
        across = down = null;
        p.timeline.current?.measureInWindow((left, _top, width) => (across = { left, width }));
        p.page.current?.measureInWindow((_left, top, _width, height) => (down = { top, height }));
        lift = { ids, clipId, dx: 0, dy: 0 };
        felt = landing();
        timer = setInterval(scroll, TICK_MS);
        p.onLift();
        tap();
        show();
      },
      move: (clipId, at, fingers) => {
        if (lift?.clipId !== clipId) return;
        if (fingers > 1) {
          lift = null;
          if (timer) clearInterval(timer);
          return show();
        }
        finger = at;
        carry();
      },
      end: (clipId, drop) => {
        if (lift?.clipId !== clipId) return false;
        const { ids } = lift;
        const land = drop ? landing() : null;
        lift = null;
        if (timer) clearInterval(timer);
        show();
        if (land && !land.refusal) latest.current.onDrop(ids, land.stays ? undefined : (latest.current.shown[land.index]?.id ?? null), land.by);
        return true;
      },
      subscribe: (listener) => {
        listeners.add(listener);
        return () => void listeners.delete(listener);
      },
      get: () => lift,
      landing,
      props: () => latest.current,
    };
  }, []);
}

/** Whether any clip is lifted, or this one is. */
export function useLifted(lift: ClipLift, clipId?: string): boolean {
  return useSyncExternalStore(lift.subscribe, () => (clipId === undefined ? lift.get() !== null : !!lift.get()?.ids.includes(clipId)));
}

/** How much bigger than on its track a lifted clip is drawn, on every side, and how faint the row under it is colored. */
const GROWN = 2;
const TINT = 0.16;
/** How tall the badge is at the usual text size, and how far it is from the clip. */
const BADGE_H = 20;
const BADGE_GAP = 4;

/**
 * Over the timeline's rows while a clip is lifted: the row it's over (colored, or dimmed where it can't go), the
 * dashed outline where it would land, and the clip itself under the finger, with a badge that
 * says the bar and beat or why it can't go there. Drawn inside the timeline, so it scrolls with it.
 */
export function ClipLiftLayer({ lift, colorOf, storage }: { lift: ClipLift; colorOf: (track: Track) => string; storage: Storage | null }) {
  const c = useColors();
  const badgeH = BADGE_H * useTextScale();
  const now = useSyncExternalStore(lift.subscribe, lift.get);
  const land = lift.landing();
  if (!now || !land) return null;
  const { song, shown, rows, rowH, lanesTop, pps, across } = lift.props();
  const clips = pickedClips(song, now.ids);
  const held = clips.find((cl) => cl.id === now.clipId)!;
  const rowOf = (id: string) => shown.findIndex((t) => t?.clips.some((cl) => cl.id === id));
  const over = { top: lanesTop + rowTop(rows, land.index), height: rows[land.index].height };
  const bottom = lanesTop + rowTop(rows, rows.length);
  const tall = rowH - 9;
  const dx = Math.max(now.dx, -Math.min(...clips.map((cl) => cl.start)) * pps);
  // As far as the rows go, so it's never carried out of sight.
  const topOf = (id: string) => Math.min(bottom - tall, Math.max(lanesTop - tall / 3, lanesTop + rowTop(rows, rowOf(id)) + 4 + now.dy));
  const heldTop = topOf(now.clipId);
  const seen = across.get();
  const target = shown[land.index];
  const newRow = { top: lanesTop + rowTop(rows, rows.length - 1), height: rows[rows.length - 1].height };
  return (
    <View pointerEvents="none" style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 }}>
      {land.refusal ? <View style={{ position: 'absolute', left: 0, right: 0, ...over, backgroundColor: c.surface, opacity: 0.7 }} /> : land.stays ? null : <View style={{ position: 'absolute', left: 0, right: 0, ...over, backgroundColor: c.accent, opacity: TINT }} />}
      {target !== null && dropRefusal(song, now.ids, null) === null ? (
        <View style={{ position: 'absolute', left: seen.x + space.lg, ...newRow, justifyContent: 'center' }}>
          <Text style={{ color: c.inkSoft, fontSize: size.small }}>{`Drop ${clips.length === 1 ? 'it' : 'them'} here for a new track`}</Text>
        </View>
      ) : null}
      {land.refusal
        ? null
        : clips.map((cl) => {
            const row = land.stays ? rowOf(cl.id) : land.index;
            if (row < 0) return null;
            return (
              <View
                key={cl.id}
                style={{ position: 'absolute', left: (cl.start + land.by) * pps, width: Math.max(4, cl.length * pps), top: lanesTop + rowTop(rows, row) + 4, height: rows[row].height - 9, borderRadius: CLIP_CORNER, borderWidth: stroke.ring, borderStyle: 'dashed', borderColor: c.ink }}
              />
            );
          })}
      {clips.map((cl) => {
        const track = shown[rowOf(cl.id)];
        if (!track) return null;
        return (
          <View key={cl.id} style={{ position: 'absolute', left: cl.start * pps + dx - GROWN, width: Math.max(4, cl.length * pps) + GROWN * 2, top: topOf(cl.id) - GROWN, height: tall + GROWN * 2, borderRadius: CLIP_CORNER, backgroundColor: colorOf(track), opacity: 0.94, ...shadow.lift }}>
            <ClipFace song={song} track={track} clip={cl} pps={pps} rowH={rowH} storage={storage} />
            <View style={{ position: 'absolute', top: 0, bottom: 0, left: 0, right: 0, borderRadius: CLIP_CORNER, borderWidth: CLIP_RING, borderColor: c.ink }} />
          </View>
        );
      })}
      {/* Above the clip, or under it over the first row, where above is the sections. */}
      <View style={{ position: 'absolute', left: Math.max(seen.x + space.xs, held.start * pps + dx), top: land.index === 0 ? heldTop + tall + GROWN + BADGE_GAP : heldTop - GROWN - BADGE_GAP - badgeH, height: badgeH, justifyContent: 'center', paddingHorizontal: space.sm, borderRadius: radius.pill, backgroundColor: c.accent }}>
        <Text numberOfLines={1} style={{ color: c.onAccent, fontSize: size.tiny, fontWeight: weight.semibold, ...tabular }}>{land.refusal ?? barBeatLabel(held.start + land.by, song)}</Text>
      </View>
    </View>
  );
}

/** The same color over the header of the track a lifted clip would land on, beside `ClipLiftLayer`. */
export function ClipLiftHeader({ lift }: { lift: ClipLift }) {
  const c = useColors();
  useSyncExternalStore(lift.subscribe, lift.get);
  const land = lift.landing();
  if (!land || land.stays || land.refusal) return null;
  const { rows, lanesTop } = lift.props();
  return <View pointerEvents="none" style={{ position: 'absolute', left: 0, right: 0, top: lanesTop + rowTop(rows, land.index), height: rows[land.index].height, backgroundColor: c.accent, opacity: TINT }} />;
}
