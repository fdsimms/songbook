import React, { useEffect, useMemo, useRef, useState } from 'react';
import { PanResponder, Pressable, Text, View } from 'react-native';
import { dropTarget } from '../../core/arrange';
import { edgeTicks } from '../../core/detents';
import { dragSectionEdge } from '../../core/loop';
import { formatTenths } from '../../core/timeline';
import type { SnapGrid } from '../../core/grid';
import type { Section, Song } from '../../core/types';
import type { SFSymbol } from 'expo-symbols';
import { Icon, tap } from '../kit';
import { dim, radius, shadow, size, space, stroke, useColors, weight } from '../theme';
import { useScrollHold, useTimelineScroll } from './ScrollHold';

type Edge = 'start' | 'end';

/** How near an edge of the view (px) a lifted section starts scrolling the timeline, and the most it scrolls per 16 ms. */
const EDGE_ZONE = 56;
const EDGE_SPEED = 14;

/**
 * One block in the section lane. Selected, it grows a handle on each end: drag one to change where the
 * section starts or ends (on to the nearest beat while Snap is on). The block is drawn with the change
 * until the finger is let go, then `onEdit` gets it.
 *
 * Selected, the block itself can be dragged too, to move the section (with everything in it) before
 * another one or to the end: it is lifted, its old place is outlined and a line shows where it would
 * go, and `onMove` gets that place when the finger is let go. A tap without a drag still selects.
 */
export function SectionBlock({
  section,
  tint,
  pps,
  selected,
  looping,
  snap,
  locked,
  bpm,
  targets,
  neighbors,
  onSelect,
  onEdit,
  onMove,
  onDragging,
}: {
  section: Section;
  /** Its bar's color, the same for every section of its name (src/core/sectionColor.ts). */
  tint: string;
  pps: number;
  selected: boolean;
  looping: boolean;
  /** What an edge dragged lands on while Snap is on (`snapGridFor`); null otherwise. */
  snap: SnapGrid | null;
  locked: boolean;
  bpm: number | null;
  /** Where this section can be moved to (`moveTargets`); empty when it isn't the selected one. */
  targets: { at: number; title: string }[];
  /** Where the other sections start and end, for a tick as an edge meets one; empty when it isn't the selected one. */
  neighbors: readonly number[];
  onSelect: () => void;
  onEdit: (changes: Pick<Section, 'start' | 'end'>) => void;
  onMove: (at: number) => void;
  /** True from the moment the block is picked up to the moment it is let go. */
  onDragging: (on: boolean) => void;
}) {
  const c = useColors();
  const [drag, setDrag] = useState<{ edge: Edge; dx: number } | null>(null);
  const holdTimeline = useScrollHold('across');
  const lastEdge = useRef(0);
  const [lift, setLift] = useState<number | null>(null);
  const timeline = useTimelineScroll();
  const latest = useRef({ section, pps, snap, bpm, targets, neighbors, onEdit, onMove, onSelect, onDragging });
  latest.current = { section, pps, snap, bpm, targets, neighbors, onEdit, onMove, onSelect, onDragging };
  const dragged = (edge: Edge, dx: number): Section => {
    const l = latest.current;
    return dragSectionEdge(l.section, edge, dx / l.pps, l.bpm, l.snap);
  };
  const responder = (edge: Edge) =>
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: () => true,
      onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: () => {
        holdTimeline(true);
        lastEdge.current = latest.current.section[edge];
        setDrag({ edge, dx: 0 });
      },
      onPanResponderMove: (_e, g) => {
        const at = dragged(edge, g.dx)[edge];
        if (edgeTicks(lastEdge.current, at, !!latest.current.snap, latest.current.neighbors)) tap();
        lastEdge.current = at;
        setDrag({ edge, dx: g.dx });
      },
      onPanResponderRelease: (_e, g) => {
        holdTimeline(false);
        setDrag(null);
        const next = dragged(edge, g.dx);
        if (next.start !== latest.current.section.start || next.end !== latest.current.section.end) latest.current.onEdit({ start: next.start, end: next.end });
      },
      onPanResponderTerminate: () => {
        holdTimeline(false);
        setDrag(null);
      },
    });
  const startOf = (dx: number) => Math.max(0, latest.current.section.start + dx / latest.current.pps);
  // A touch on the selected block is taken at once, as the handles' are, so the timeline is held before
  // the finger moves. Without a drag it was a tap, which selects or deselects as before. The timeline
  // scrolls under a lifted block that nears an edge, so the block's move is the finger's plus the scroll's.
  const edgeTimer = useRef<ReturnType<typeof setInterval> | null>(null);
  useEffect(() => () => {
    if (edgeTimer.current) clearInterval(edgeTimer.current);
  }, []);
  const body = useMemo(() => {
    let moved = false;
    let finger = 0;
    let scroll0 = 0;
    const total = () => finger + (timeline.get().x - scroll0);
    const stopEdge = () => {
      if (edgeTimer.current) clearInterval(edgeTimer.current);
      edgeTimer.current = null;
    };
    const edge = () => {
      const l = latest.current;
      const { x, viewW, max } = timeline.get();
      const move = total();
      const left = startOf(move) * l.pps - x;
      const right = left + Math.max(6, (l.section.end - l.section.start) * l.pps - 2);
      let step = 0;
      if (move > 0 && right > viewW - EDGE_ZONE) step = Math.min(EDGE_SPEED, 2 + ((right - (viewW - EDGE_ZONE)) / EDGE_ZONE) * EDGE_SPEED);
      else if (move < 0 && left < EDGE_ZONE) step = -Math.min(EDGE_SPEED, 2 + ((EDGE_ZONE - left) / EDGE_ZONE) * EDGE_SPEED);
      const next = Math.max(0, Math.min(max, x + step));
      if (next === x) return;
      timeline.to(next);
      setLift(total());
    };
    const done = () => {
      stopEdge();
      holdTimeline(false);
      setLift(null);
      latest.current.onDragging(false);
    };
    return PanResponder.create({
      onStartShouldSetPanResponderCapture: () => true,
      onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: () => {
        moved = false;
        finger = 0;
        scroll0 = timeline.get().x;
        holdTimeline(true);
      },
      onPanResponderMove: (_e, g) => {
        finger = g.dx;
        if (!moved && Math.abs(g.dx) < 6 && Math.abs(g.dy) < 6) return;
        if (!moved) {
          latest.current.onDragging(true);
          edgeTimer.current = setInterval(edge, 16);
        }
        moved = true;
        setLift(total());
      },
      onPanResponderRelease: (_e, g) => {
        const l = latest.current;
        finger = g.dx;
        const drop = moved ? dropTarget(l.targets, l.section, startOf(total())) : null;
        done();
        if (!moved) l.onSelect();
        else if (drop) l.onMove(drop.at);
      },
      onPanResponderTerminate: done,
    });
  }, []);
  const startHandle = useMemo(() => responder('start'), []);
  const endHandle = useMemo(() => responder('end'), []);
  const shown = drag ? dragged(drag.edge, drag.dx) : section;
  const moving = lift !== null;
  const liftedStart = moving ? startOf(lift) : section.start;
  const target = moving ? dropTarget(targets, section, liftedStart) : null;
  const left = (moving ? liftedStart : shown.start) * pps;
  const canMove = selected && !locked;
  const block = (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${section.name}, ${formatTenths(section.start)} to ${formatTenths(section.end)}${looping ? ', looping' : ''}`}
      accessibilityHint={selected ? 'Drag it to move it, or an end to change where it starts or ends' : 'Selects it, to loop it, move it, drag its ends or change it'}
      onPress={onSelect}
      style={{
        flex: 1,
        borderRadius: radius.sm,
        paddingHorizontal: space.sm,
        flexDirection: 'row',
        alignItems: 'center',
        gap: space.xs,
        backgroundColor: tint,
        overflow: 'hidden',
        ...(moving ? { ...shadow.lift, transform: [{ translateY: -3 }] } : null),
      }}
    >
      {looping ? <Icon name="repeat" size={12} color={c.onTrack} fallback="↻" /> : null}
      <Text numberOfLines={1} style={{ flexShrink: 1, color: c.onTrack, fontSize: size.tiny, fontWeight: weight.semibold }}>
        {section.name}
      </Text>
      {/* Over what's in it, so picking it moves nothing. */}
      {selected ? <View pointerEvents="none" style={{ position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, borderRadius: radius.sm, borderWidth: stroke.ring, borderColor: c.ink }} /> : null}
    </Pressable>
  );
  return (
    <View style={{ position: 'absolute', left, width: Math.max(6, (shown.end - shown.start) * pps - 2), top: 3, bottom: 3, zIndex: moving ? 4 : 0 }}>
      {moving ? (
        <>
          <View
            pointerEvents="none"
            style={{ position: 'absolute', top: 0, bottom: 0, left: section.start * pps - left, width: Math.max(6, (section.end - section.start) * pps - 2), borderRadius: radius.xs, borderWidth: stroke.ring, borderStyle: 'dashed', borderColor: c.inkSoft }}
          />
          {target ? <DropMark x={target.at * pps - left} title={target.title} /> : null}
        </>
      ) : null}
      {canMove ? (
        <View style={{ flex: 1 }} {...body.panHandlers}>
          {block}
        </View>
      ) : (
        block
      )}
      {selected && !locked && !moving ? (
        <>
          <SectionHandle side="start" handlers={startHandle.panHandlers} />
          <SectionHandle side="end" handlers={endHandle.panHandlers} />
        </>
      ) : null}
    </View>
  );
}

/** The line where a dragged section would go, with what it says above it. */
function DropMark({ x, title }: { x: number; title: string }) {
  const c = useColors();
  return (
    <View pointerEvents="none" style={{ position: 'absolute', top: -2, bottom: -2, left: x - 1.5, width: 3, borderRadius: radius.xxs, backgroundColor: c.accent, zIndex: 3 }}>
      <View style={{ position: 'absolute', top: -22, left: -50 + 1.5, width: 100, alignItems: 'center' }}>
        <View style={{ backgroundColor: c.accent, borderRadius: radius.pill, paddingHorizontal: space.sm, paddingVertical: space.xxs }}>
          <Text numberOfLines={1} style={{ color: c.onAccent, fontSize: size.tiny, fontWeight: weight.semibold }}>
            {title}
          </Text>
        </View>
      </View>
    </View>
  );
}

function SectionHandle({ side, handlers }: { side: Edge; handlers: object }) {
  const c = useColors();
  return (
    <View
      {...handlers}
      accessible={false}
      style={{ position: 'absolute', top: -3, bottom: -3, width: 36, [side === 'start' ? 'left' : 'right']: -18, alignItems: 'center', justifyContent: 'center' }}
    >
      <View style={{ width: 10, height: 22, borderRadius: radius.pill, backgroundColor: c.ink, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: space.xxs }}>
        <View style={{ width: 1.5, height: 10, backgroundColor: c.bg, opacity: 0.7 }} />
        <View style={{ width: 1.5, height: 10, backgroundColor: c.bg, opacity: 0.7 }} />
      </View>
    </View>
  );
}

/** The two things done most with a selected section, just under it: loop it, or open its panel for the rest. */
export function SectionBar({ section, top, pps, width, looping, disabled, onLoop, onMore }: { section: Section; top: number; pps: number; width: number; looping: boolean; disabled: boolean; onLoop: (on: boolean) => void; onMore: () => void }) {
  const c = useColors();
  const barW = 170;
  const left = Math.max(4, Math.min(section.start * pps, width - barW - 4));
  const button = (icon: SFSymbol, fallback: string, title: string, label: string, onPress: () => void, on: boolean) => (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ selected: on, disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => ({ flex: 1, height: 48, borderRadius: radius.md, alignItems: 'center', justifyContent: 'center', gap: space.xxs, backgroundColor: on ? c.accentSoft : 'transparent', opacity: disabled ? dim.disabled : pressed ? dim.pressed : 1 })}
    >
      <Icon name={icon} size={17} color={on ? c.accent : c.ink} fallback={fallback} />
      <Text style={{ color: on ? c.accent : c.ink, fontSize: size.tiny, fontWeight: weight.semibold }}>{title}</Text>
    </Pressable>
  );
  return (
    <View
      style={{
        position: 'absolute',
        top,
        left,
        width: barW,
        flexDirection: 'row',
        gap: space.xxs,
        padding: space.xs,
        borderRadius: radius.lg,
        backgroundColor: c.surface,
        borderWidth: 1,
        borderColor: c.border,
        ...shadow.float,
        zIndex: 5,
      }}
    >
      {button('repeat', '↻', 'Loop', looping ? `Stop looping ${section.name}` : `Loop ${section.name}`, () => onLoop(!looping), looping)}
      {button('ellipsis', '⋯', 'More', `More about ${section.name}: rename, move, record over, remove`, onMore, false)}
    </View>
  );
}
