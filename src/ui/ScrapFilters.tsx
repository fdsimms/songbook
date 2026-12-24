import React from 'react';
import { ScrollView, Text } from 'react-native';
import { filterChoices, type ScrapFilter } from '../core/scraps';
import { Capsule, tap } from './kit';
import { size, space, useColors, weight } from './theme';

/**
 * What the scraps are narrowed to, on Scraps and in the panel beside the lyrics: All, Lyrics, Music, then every tag, in one
 * row that scrolls sideways (src/core/scraps.ts `filterChoices`). `bleed` is the padding around it, so the row runs to the edges.
 */
export function ScrapFilters({ value, tags, onChange, bleed }: { value: ScrapFilter; tags: string[]; onChange: (filter: ScrapFilter) => void; bleed: number }) {
  const c = useColors();
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled" style={{ marginHorizontal: -bleed, flexGrow: 0 }} contentContainerStyle={{ paddingHorizontal: bleed, gap: space.xsm }}>
      {filterChoices(value, tags).map((f) => (
        <Capsule
          key={f.title}
          on={f.on}
          accessibilityRole="button"
          accessibilityLabel={f.title === 'All' ? 'Show all' : `Show only ${f.title.replace(/^#/, '')}`}
          onPress={() => {
            tap();
            onChange(f.next);
          }}
        >
          <Text style={{ color: f.on ? c.onAccent : c.ink, fontSize: size.callout, fontWeight: weight.semibold }}>{f.title}</Text>
        </Capsule>
      ))}
    </ScrollView>
  );
}
