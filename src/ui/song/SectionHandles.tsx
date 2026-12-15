import React, { useMemo, useRef, useState } from 'react';
import { PanResponder, Pressable, Text, View } from 'react-native';
import { dropTarget } from '../../core/arrange';
import { dragSectionEdge } from '../../core/loop';
import { formatTenths } from '../../core/timeline';
import type { Section, Song } from '../../core/types';
import type { SFSymbol } from 'expo-symbols';
import { Icon } from '../kit';
import { radius, size, useColors, weight } from '../theme';
import { useScrollHold } from './ScrollHold';

type Edge = 'start' | 'end';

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
  pps,
  selected,
  looping,
  snapBpm,
  locked,
  bpm,
  targets,
  onSelect,
  onEdit,
  onMove,
  onDragging,
}: {
  section: Section;
  pps: number;
  selected: boolean;
  looping: boolean;
  /** The song's tempo while snapping is on, so an edge lands on a beat; null otherwise. */
  snapBpm: number | null;
  locked: boolean;
  bpm: number | null;
  /** Where this section can be moved to (`moveTargets`); empty when it isn't the selected one. */
  targets: { at: number; title: string }[];
  onSelect: () => void;
  onEdit: (changes: Pick<Section, 'start' | 'end'>) => void;
  onMove: (at: number) => void;
  /** True from the moment the block is picked up to the moment it is let go. */
  onDragging: (on: boolean) => void;
}) {
  const c = useColors();
  const [drag, setDrag] = useState<{ edge: Edge; dx: number } | null>(null);
  const holdTimeline = useScrollHold('across');
  const [lift, setLift] = useState<number | null>(null);
  const latest = useRef({ section, pps, snapBpm, bpm, targets, onEdit, onMove, onSelect, onDragging });
  latest.current = { section, pps, snapBpm, bpm, targets, onEdit, onMove, onSelect, onDragging };
  const dragged = (edge: Edge, dx: number): Section => {
    const l = latest.current;
    return dragSectionEdge(l.section, edge, dx / l.pps, l.bpm, l.snapBpm);
  };
  const responder = (edge: Edge) =>
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: () => true,
      onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: () => {
        holdTimeline(true);
        setDrag({ edge, dx: 0 });
      },
      onPanResponderMove: (_e, g) => setDrag({ edge, dx: g.dx }),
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
  // the finger moves. Without a drag it was a tap, which selects or deselects as before.
  const body = useMemo(() => {
    let moved = false;
    const done = () => {
      holdTimeline(false);
      setLift(null);
      latest.current.onDragging(false);
    };
    return PanResponder.create({
      onStartShouldSetPanResponderCapture: () => true,
      onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: () => {
        moved = false;
        holdTimeline(true);
      },
      onPanResponderMove: (_e, g) => {
        if (!moved && Math.abs(g.dx) < 6 && Math.abs(g.dy) < 6) return;
        if (!moved) latest.current.onDragging(true);
        moved = true;
        setLift(g.dx);
      },
      onPanResponderRelease: (_e, g) => {
        const l = latest.current;
        const drop = moved ? dropTarget(l.targets, l.section, startOf(g.dx)) : null;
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
        borderRadius: 6,
        paddingHorizontal: 6,
        flexDirection: 'row',
        alignItems: 'center',
        gap: 4,
        backgroundColor: moving || looping ? c.accent : c.fill,
        borderWidth: selected ? 2 : 0,
        borderColor: looping ? c.ink : c.accent,
        overflow: 'hidden',
        ...(moving ? { shadowColor: '#000', shadowOpacity: 0.35, shadowRadius: 8, shadowOffset: { width: 0, height: 4 }, transform: [{ translateY: -3 }] } : null),
      }}
    >
      {looping ? <Icon name="repeat" size={12} color={c.onAccent} fallback="↻" /> : null}
      <Text numberOfLines={1} style={{ flexShrink: 1, color: moving || looping ? c.onAccent : c.ink, fontSize: size.tiny, fontWeight: weight.semibold }}>
        {section.name}
      </Text>
    </Pressable>
  );
  return (
    <View style={{ position: 'absolute', left, width: Math.max(6, (shown.end - shown.start) * pps - 2), top: 3, bottom: 3, zIndex: moving ? 4 : 0 }}>
      {moving ? (
        <>
          <View
            pointerEvents="none"
            style={{ position: 'absolute', top: 0, bottom: 0, left: section.start * pps - left, width: Math.max(6, (section.end - section.start) * pps - 2), borderRadius: 6, borderWidth: 1.5, borderStyle: 'dashed', borderColor: c.inkSoft }}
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
    <View pointerEvents="none" style={{ position: 'absolute', top: -2, bottom: -2, left: x - 1.5, width: 3, borderRadius: 2, backgroundColor: c.accent, zIndex: 3 }}>
      <View style={{ position: 'absolute', top: -22, left: -50 + 1.5, width: 100, alignItems: 'center' }}>
        <View style={{ backgroundColor: c.accent, borderRadius: radius.pill, paddingHorizontal: 8, paddingVertical: 2 }}>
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
      style={{ position: 'absolute', top: -3, bottom: -3, width: 24, [side === 'start' ? 'left' : 'right']: -12, alignItems: 'center', justifyContent: 'center' }}
    >
      <View style={{ width: 10, height: 22, borderRadius: radius.pill, backgroundColor: c.accent, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 2 }}>
        <View style={{ width: 1.5, height: 10, backgroundColor: c.onAccent, opacity: 0.7 }} />
        <View style={{ width: 1.5, height: 10, backgroundColor: c.onAccent, opacity: 0.7 }} />
      </View>
    </View>
  );
}

/** The two things done most with a selected section, just under it: loop it, or open its panel for the rest. */
export function SectionBar({ section, top, pps, width, looping, disabled, onLoop, onMore }: { section: Section; top: number; pps: number; width: number; looping: boolean; disabled: boolean; onLoop: (on: boolean) => void; onMore: () => void }) {
  const c = useColors();
  const barW = 170;
  const left = Math.max(4, Math.min(section.start * pps, width - barW - 4));
  const button = (icon: SFSymbol, fallback: string, title: string, label: string, onPress: () => void, primary: boolean) => (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      disabled={disabled}
      onPress={onPress}
      style={{ flex: 1, height: 48, borderRadius: radius.md, alignItems: 'center', justifyContent: 'center', gap: 2, backgroundColor: primary ? c.accent : 'transparent', opacity: disabled ? 0.4 : 1 }}
    >
      <Icon name={icon} size={17} color={primary ? c.onAccent : c.ink} fallback={fallback} />
      <Text style={{ color: primary ? c.onAccent : c.ink, fontSize: size.tiny, fontWeight: weight.semibold }}>{title}</Text>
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
        gap: 2,
        padding: 4,
        borderRadius: radius.lg,
        backgroundColor: c.surface,
        borderWidth: 1,
        borderColor: c.border,
        shadowColor: '#000',
        shadowOpacity: 0.3,
        shadowRadius: 10,
        shadowOffset: { width: 0, height: 4 },
        zIndex: 5,
      }}
    >
      {button('repeat', '↻', looping ? 'Stop' : 'Loop', looping ? `Stop looping ${section.name}` : `Loop ${section.name}`, () => onLoop(!looping), !looping)}
      {button('ellipsis', '⋯', 'More', `More about ${section.name}: rename, move, record over, remove`, onMore, false)}
    </View>
  );
}
