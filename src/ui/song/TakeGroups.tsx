import React from 'react';
import { Pressable, Text, View } from 'react-native';
import { mix } from '../../core/songColor';
import { dayBreaks } from '../../core/dates';
import type { Take } from '../../core/types';
import { Icon, pressedRow } from '../kit';
import { Badge } from '../StatusBadge';
import { dim, radius, size, space, useColors, useIsDark, weight } from '../theme';

/**
 * A group's header on the Takes tab (src/core/takeGroups.ts): the track's name and how many takes it has,
 * under it the take that plays, tinted in the track's color with a bar down its left edge. Tapping it opens
 * or closes the group. It is a direct child of the list's ScrollView, which keeps it at the top while its
 * takes scroll under it, so its wrapper is opaque and runs across the list's side padding.
 */
export function GroupHeader({
  name,
  note,
  count,
  hasLatest,
  color,
  open,
  onToggle,
}: {
  name: string;
  /** Under the name: which take plays, or what the group is. */
  note: string | null;
  count: number;
  /** The song's latest take is in this group: its pill shows here while the group is closed. */
  hasLatest: boolean;
  /** The track's color, or null for the group of recordings on no track. */
  color: string | null;
  open: boolean;
  onToggle: () => void;
}) {
  const c = useColors();
  const dark = useIsDark();
  const bar = color ?? c.inkFaint;
  return (
    <View style={{ backgroundColor: c.bg, marginHorizontal: -space.lg, paddingHorizontal: space.lg, paddingVertical: space.xxs }}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${name}, ${count === 1 ? '1 take' : `${count} takes`}`}
        accessibilityHint={open ? 'Hides these takes' : 'Shows these takes'}
        accessibilityState={{ expanded: open }}
        onPress={() => {
          onToggle();
        }}
        style={({ pressed }) => ({
          flexDirection: 'row',
          alignItems: 'center',
          gap: space.md,
          minHeight: 56,
          paddingVertical: space.sm,
          paddingLeft: space.lg,
          paddingRight: space.md,
          borderRadius: radius.md,
          overflow: 'hidden',
          backgroundColor: mix(bar, c.bg, dark ? 0.24 : 0.14),
          opacity: pressed ? dim.pressed : 1,
        })}
      >
        <View style={{ position: 'absolute', left: 0, top: 0, bottom: 0, width: 5, backgroundColor: bar }} />
        <Icon name={open ? 'chevron.down' : 'chevron.right'} color={c.inkSoft} size={12} fallback={open ? '▾' : '▸'} />
        <View style={{ flex: 1, gap: 1 }}>
          <Text numberOfLines={1} style={{ color: c.ink, fontSize: size.lead, fontWeight: weight.bold }}>
            {name}
          </Text>
          {note ? (
            <Text numberOfLines={1} style={{ color: c.inkSoft, fontSize: size.small }}>
              {note}
            </Text>
          ) : null}
        </View>
        {hasLatest && !open ? <LatestBadge /> : null}
<Badge text={String(count)} />
      </Pressable>
    </View>
  );
}

/** Marks the song's most recently recorded take. */
export function LatestBadge() {
  return <Badge text="Latest" tone="accent" />;
}

/** The row at the end of a group that opens the takes it left out ("Show 10 more"). */
export function ShowMore({ hidden, onPress }: { hidden: number; onPress: () => void }) {
  const c = useColors();
  return (
    <Pressable
      accessibilityRole="button"
      onPress={() => {
        onPress();
      }}
      style={({ pressed }) => ({ paddingVertical: space.md, paddingHorizontal: space.lg, backgroundColor: pressedRow(c, pressed) })}
    >
      <Text style={{ color: c.accent, fontSize: size.small, fontWeight: weight.semibold }}>{`Show ${hidden} more`}</Text>
    </Pressable>
  );
}

/** Each take with the day heading to show above it (`dayBreaks`): on the first take of each day, null on the rest. */
export function withDays(takes: readonly Take[]): { take: Take; day: string | null }[] {
  const days = dayBreaks(takes.map((t) => t.recordedAt), new Date());
  return takes.map((take, i) => ({ take, day: days[i] }));
}

/** The day over its takes ("Today", "Dec 12"), so each row needs only its time. */
export function DayLine({ day }: { day: string }) {
  const c = useColors();
  return (
    <Text accessibilityRole="header" style={{ color: c.inkSoft, fontSize: size.tiny, fontWeight: weight.semibold, paddingHorizontal: space.lg, paddingTop: space.smd }}>
      {day}
    </Text>
  );
}
