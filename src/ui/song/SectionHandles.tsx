import React, { useMemo, useRef, useState } from 'react';
import { PanResponder, Pressable, Text, View } from 'react-native';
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
 */
export function SectionBlock({
  section,
  pps,
  selected,
  looping,
  snapBpm,
  locked,
  bpm,
  onSelect,
  onEdit,
}: {
  section: Section;
  pps: number;
  selected: boolean;
  looping: boolean;
  /** The song's tempo while snapping is on, so an edge lands on a beat; null otherwise. */
  snapBpm: number | null;
  locked: boolean;
  bpm: number | null;
  onSelect: () => void;
  onEdit: (changes: Pick<Section, 'start' | 'end'>) => void;
}) {
  const c = useColors();
  const [drag, setDrag] = useState<{ edge: Edge; dx: number } | null>(null);
  const holdTimeline = useScrollHold('across');
  const latest = useRef({ section, pps, snapBpm, bpm, onEdit });
  latest.current = { section, pps, snapBpm, bpm, onEdit };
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
  const startHandle = useMemo(() => responder('start'), []);
  const endHandle = useMemo(() => responder('end'), []);
  const shown = drag ? dragged(drag.edge, drag.dx) : section;
  return (
    <View style={{ position: 'absolute', left: shown.start * pps, width: Math.max(6, (shown.end - shown.start) * pps - 2), top: 3, bottom: 3 }}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${section.name}, ${formatTenths(section.start)} to ${formatTenths(section.end)}${looping ? ', looping' : ''}`}
        accessibilityHint={selected ? 'Drag an end to change where it starts or ends' : 'Selects it, to loop it, drag its ends or change it'}
        onPress={onSelect}
        style={{
          flex: 1,
          borderRadius: 6,
          paddingHorizontal: 6,
          flexDirection: 'row',
          alignItems: 'center',
          gap: 4,
          backgroundColor: looping ? c.accent : c.fill,
          borderWidth: selected ? 2 : 0,
          borderColor: looping ? c.ink : c.accent,
          overflow: 'hidden',
        }}
      >
        {looping ? <Icon name="repeat" size={12} color={c.onAccent} fallback="↻" /> : null}
        <Text numberOfLines={1} style={{ flexShrink: 1, color: looping ? c.onAccent : c.ink, fontSize: size.tiny, fontWeight: weight.semibold }}>
          {section.name}
        </Text>
      </Pressable>
      {selected && !locked ? (
        <>
          <SectionHandle side="start" handlers={startHandle.panHandlers} />
          <SectionHandle side="end" handlers={endHandle.panHandlers} />
        </>
      ) : null}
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
