import React from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { Icon, Pills } from './kit';
import { MoreMenu } from './MoreMenu';
import { dim, radius, size, space, useColors, useWideScale, weight } from './theme';

/**
 * The song list's filters on a phone: the stages as a row of pills that scrolls sideways (the same pills a
 * roomy window shows), and one Filter menu beside them holding the rest, which songs show (originals,
 * covers, instrumentals) and the sort. While it hides songs the Filter button reads what it shows and is
 * filled in ink, so a filtered list isn't mistaken for the whole one.
 */
export function SongFilters<S extends string, K extends string, O extends string>({
  stages,
  stage,
  onStage,
  kinds,
  kind,
  onKind,
  sorts,
  sort,
  onSort,
}: {
  stages: { value: S; label: string }[];
  stage: S;
  onStage: (v: S) => void;
  /** Which songs show, All first; empty when there's no choice to make (no covers or instrumentals). */
  kinds: { value: K; label: string }[];
  kind: K;
  onKind: (v: K) => void;
  /** Each sort with the line its menu reads ("Sort by title"). */
  sorts: { value: O; menu: string }[];
  sort: O;
  onSort: (v: O) => void;
}) {
  const c = useColors();
  const wide = useWideScale();
  const filtered = kinds.length > 0 && kind !== kinds[0].value;
  const shown = kinds.find((k) => k.value === kind);
  const text = filtered && shown ? shown.label : 'Filter';
  const ink = filtered ? c.bg : c.ink;
  const items = [
    ...kinds.map((k) => ({ title: k.value === kind ? `${k.label} (shown)` : k.label, disabled: k.value === kind, onPress: () => onKind(k.value) })),
    ...sorts.map((o) => ({ title: o.value === sort ? `${o.menu} (in use)` : o.menu, disabled: o.value === sort, onPress: () => onSort(o.value) })),
  ];
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.xsm }}>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ flex: 1 }} contentContainerStyle={{ paddingRight: space.xs }}>
        <Pills options={stages} value={stage} onChange={onStage} label={(l) => (l === stages[0].label ? 'Show every stage' : `Show only ${l}`)} />
      </ScrollView>
      <MoreMenu
        label={filtered ? `Filter: ${text}. Change what shows and the sort.` : 'Filter. Change what shows and the sort.'}
        title="Show and sort"
        items={items}
        trigger={(open) => (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={filtered ? `Filter: ${text}` : 'Filter and sort'}
            onPress={() => {
              open();
            }}
            style={({ pressed }) => ({
              minHeight: Math.round(36 * wide),
              paddingHorizontal: space.md,
              borderRadius: radius.pill,
              flexDirection: 'row',
              alignItems: 'center',
              gap: space.xsm,
              backgroundColor: filtered ? c.ink : c.fill,
              opacity: pressed ? dim.pressed : 1,
            })}
          >
            <Icon name="line.3.horizontal.decrease" color={ink} size={Math.round(13 * wide)} fallback="≡" />
            <Text numberOfLines={1} style={{ color: ink, fontSize: size.callout, fontWeight: weight.semibold }}>
              {text}
            </Text>
          </Pressable>
        )}
      />
    </View>
  );
}
