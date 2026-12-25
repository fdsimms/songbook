import React from 'react';
import { Pressable, Text, View } from 'react-native';
import { REFERENCE_GROUP } from '../../core/takeGroups';
import type { Track } from '../../core/types';
import { Icon, pressedRow } from '../kit';
import { dim, radius, size, space, tabular, useColors, useWideScale, weight } from '../theme';
import { Tile, TrackTile } from './TrackTile';

/** The tile in a group's header. */
export const GROUP_TILE = 36;

/** A group's tile: its track's, or for the two groups that aren't a track a picture of what they hold. `color` is the group's (TakesPane.tsx `colorOf`). */
export function GroupTile({ group, track, color }: { /** `TakeGroup.id`. */ group: string; track: Track | null; color: string }) {
  const c = useColors();
  const side = Math.round(GROUP_TILE * useWideScale());
  if (track) return <TrackTile track={track} color={color} side={side} />;
  if (group === REFERENCE_GROUP) return <TrackTile track={REFERENCE} color={color} side={side} />;
  return <Tile name="tray.fill" fallback="▤" color={color} ink={c.onTrack} side={side} />;
}
/** Enough of a track for the picture a reference has on the Tracks tab. */
const REFERENCE = { reference: true, name: '' } as const;

/**
 * A group's header on the Takes tab (src/core/takeGroups.ts): the track's tile, its name with the take that plays under
 * it, and how many takes it has. Tapping it opens or closes the group. It is a direct child of the list's ScrollView,
 * which keeps it at the top while its takes scroll under it, so its wrapper is opaque and runs across the list's side padding.
 */
export function GroupHeader({
  tile,
  name,
  note,
  count,
  hasLatest,
  color,
  open,
  onToggle,
}: {
  tile: React.ReactNode;
  name: string;
  /** Under the name: which take plays, or what the group is. */
  note: string | null;
  count: number;
  /** The song's latest take is in this group: its pill shows here while the group is closed. */
  hasLatest: boolean;
  /** The group's color, for that pill. */
  color: string;
  open: boolean;
  onToggle: () => void;
}) {
  const c = useColors();
  return (
    <View style={{ backgroundColor: c.bg, marginHorizontal: -space.lg, paddingHorizontal: space.lg }}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${name}, ${count === 1 ? '1 take' : `${count} takes`}`}
        accessibilityHint={open ? 'Hides these takes' : 'Shows these takes'}
        accessibilityState={{ expanded: open }}
        onPress={onToggle}
        style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: space.md, minHeight: 52, paddingVertical: space.xs, cursor: 'pointer', opacity: pressed ? dim.pressed : 1 })}
      >
        {tile}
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
        {hasLatest && !open ? <LatestPill back={color} ink={c.onTrack} /> : null}
        <View style={{ minWidth: 26, minHeight: 26, paddingHorizontal: space.xsm, borderRadius: radius.pill, backgroundColor: c.fill, alignItems: 'center', justifyContent: 'center' }}>
          <Text style={{ color: c.ink, fontSize: size.caption, fontWeight: weight.semibold, ...tabular }}>{count}</Text>
        </View>
        <Icon name={open ? 'chevron.down' : 'chevron.right'} color={c.inkSoft} size={14} fallback={open ? '⌄' : '›'} />
      </Pressable>
    </View>
  );
}

/** Marks the song's most recently recorded take, on its block or on its closed group's header. */
export function LatestPill({ back, ink }: { back: string; ink: string }) {
  return (
    <View style={{ backgroundColor: back, borderRadius: radius.pill, paddingHorizontal: space.sm, paddingVertical: space.xxs }}>
      <Text style={{ color: ink, fontSize: size.tiny, fontWeight: weight.semibold }}>Latest</Text>
    </View>
  );
}

/** The row at the end of a group that opens the takes it left out ("Show 10 more"). */
export function ShowMore({ hidden, onPress }: { hidden: number; onPress: () => void }) {
  const c = useColors();
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      style={({ pressed }) => ({ paddingVertical: space.md, paddingHorizontal: space.md, borderRadius: radius.md, cursor: 'pointer', backgroundColor: pressedRow(c, pressed) })}
    >
      <Text style={{ color: c.accent, fontSize: size.callout, fontWeight: weight.semibold }}>{`Show ${hidden} more`}</Text>
    </Pressable>
  );
}
