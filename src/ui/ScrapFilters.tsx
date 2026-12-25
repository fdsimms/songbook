import React from 'react';
import { ScrollView, Text } from 'react-native';
import { filterChoices, type ScrapFilter } from '../core/scraps';
import { Capsule, tap } from './kit';
import { GhostPill, Skeleton } from './Skeleton';
import { radius, size, space, useColors, useWideScale, weight } from './theme';

/**
 * What the scraps are narrowed to, on Scraps and in the panel beside the lyrics: All, Lyrics, Music, then every tag, in one
 * row that scrolls sideways (src/core/scraps.ts `filterChoices`). `bleed` is the padding around it, so the row runs to the edges.
 */
export function ScrapFilters({ value, tags, waiting, onChange, bleed }: { value: ScrapFilter; tags: string[]; /** The scraps are still being read, so their tags aren't known. */ waiting?: boolean; onChange: (filter: ScrapFilter) => void; bleed: number }) {
  const c = useColors();
  const wide = useWideScale();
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
      {waiting ? (
        <Skeleton style={{ flexDirection: 'row', gap: space.xsm }}>
          {['#chorus', '#title', '#slow'].map((t) => (
            <GhostPill key={t} style={{ minHeight: Math.round(36 * wide), paddingHorizontal: space.md, borderRadius: radius.pill }} textStyle={{ fontSize: size.callout, fontWeight: weight.semibold }}>
              {t}
            </GhostPill>
          ))}
        </Skeleton>
      ) : null}
    </ScrollView>
  );
}
