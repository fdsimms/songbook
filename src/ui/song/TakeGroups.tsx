import React from 'react';
import { Pressable, Text, View } from 'react-native';
import { mix } from '../../core/songColor';
import { Icon, tap } from '../kit';
import { radius, size, space, useColors, useIsDark, weight } from '../theme';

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
    <View style={{ backgroundColor: c.bg, marginHorizontal: -space.lg, paddingHorizontal: space.lg, paddingVertical: 2 }}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${name}, ${count === 1 ? '1 take' : `${count} takes`}`}
        accessibilityHint={open ? 'Hides these takes' : 'Shows these takes'}
        accessibilityState={{ expanded: open }}
        onPress={() => {
          tap();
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
          opacity: pressed ? 0.75 : 1,
        })}
      >
        <View style={{ position: 'absolute', left: 0, top: 0, bottom: 0, width: 5, backgroundColor: bar }} />
        <Icon name={open ? 'chevron.down' : 'chevron.right'} color={c.inkSoft} size={12} fallback={open ? '▾' : '▸'} />
        <View style={{ flex: 1, gap: 1 }}>
          <Text numberOfLines={1} style={{ color: c.ink, fontSize: size.heading - 2, fontWeight: weight.bold }}>
            {name}
          </Text>
          {note ? (
            <Text numberOfLines={1} style={{ color: c.inkSoft, fontSize: size.small }}>
              {note}
            </Text>
          ) : null}
        </View>
        {hasLatest && !open ? <LatestPill /> : null}
        <View style={{ minWidth: 28, alignItems: 'center', paddingHorizontal: space.sm, paddingVertical: 2, borderRadius: radius.pill, backgroundColor: c.bg }}>
          <Text style={{ color: c.ink, fontSize: size.small, fontWeight: weight.semibold }}>{count}</Text>
        </View>
      </Pressable>
    </View>
  );
}

/** Marks the song's most recently recorded take. */
export function LatestPill() {
  const c = useColors();
  return (
    <View style={{ paddingHorizontal: space.sm, paddingVertical: 2, borderRadius: radius.pill, backgroundColor: c.accent }}>
      <Text style={{ color: c.onAccent, fontSize: size.tiny - 1, fontWeight: weight.bold, letterSpacing: 0.4 }}>LATEST</Text>
    </View>
  );
}

/** The row at the end of a group that opens the takes it left out ("Show 10 more"). */
export function ShowMore({ hidden, onPress }: { hidden: number; onPress: () => void }) {
  const c = useColors();
  return (
    <Pressable
      accessibilityRole="button"
      onPress={() => {
        tap();
        onPress();
      }}
      style={({ pressed }) => ({ paddingVertical: space.md, paddingHorizontal: space.lg, opacity: pressed ? 0.6 : 1 })}
    >
      <Text style={{ color: c.accent, fontSize: size.small, fontWeight: weight.semibold }}>{`Show ${hidden} more`}</Text>
    </Pressable>
  );
}
