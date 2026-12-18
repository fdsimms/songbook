import React from 'react';
import { Text, View } from 'react-native';
import { relativeDay } from '../core/dates';
import { playLines } from '../core/scrapPlay';
import type { Scrap } from '../core/scraps';
import { formatTime } from '../core/timeline';
import { Icon } from './kit';
import { radius, size, space, tabular, useColors, weight } from './theme';

/** How many songs a scrap lists as used in before the rest are counted. */
const USES_SHOWN = 2;

/**
 * What a scrap holds, for the rummage bin and the Scraps panel beside the lyrics: its words, a
 * recording's length, its tags, when it was added and the songs it went into, each on its own line.
 */
export function ScrapView({ scrap, now, lines }: { scrap: Scrap; now: Date; lines?: number }) {
  const c = useColors();
  const added = relativeDay(scrap.createdAt, now);
  const more = scrap.usedIn.length - USES_SHOWN;
  return (
    <View style={{ gap: space.xxs, flex: 1 }}>
      {scrap.text ? (
        <Text numberOfLines={lines} style={{ color: c.ink, fontSize: size.body }}>
          {scrap.text}
        </Text>
      ) : null}
      {scrap.audio ? (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.xs }}>
          <Icon name="waveform" color={c.inkSoft} size={13} fallback="∿" />
          <Text style={{ color: c.inkSoft, fontSize: size.small, ...tabular }}>Recording, {formatTime(scrap.duration)}</Text>
        </View>
      ) : null}
      {playLines(scrap).map((line) => (
        <Text key={line} numberOfLines={1} style={{ color: c.inkSoft, fontSize: size.small }}>
          {line}
        </Text>
      ))}
      {scrap.howTo ? (
        <Text numberOfLines={lines} style={{ color: c.inkSoft, fontSize: size.small }}>
          {scrap.howTo}
        </Text>
      ) : null}
      {scrap.tags.length > 0 ? (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.xs, marginTop: space.xxs }}>
          {scrap.tags.map((t) => (
            <View key={t} style={{ backgroundColor: c.fill, borderRadius: radius.pill, paddingHorizontal: space.sm, paddingVertical: space.xxs }}>
              <Text style={{ color: c.inkSoft, fontSize: size.tiny, fontWeight: weight.medium }}>#{t}</Text>
            </View>
          ))}
        </View>
      ) : null}
      {added ? <Text style={{ color: c.inkFaint, fontSize: size.small }}>Added {added}</Text> : null}
      {scrap.usedIn.slice(0, USES_SHOWN).map((u) => (
        <Text key={u.songId} numberOfLines={1} style={{ color: c.accent, fontSize: size.small }}>
          Used in {u.title || 'a song'}
        </Text>
      ))}
      {more > 0 ? <Text style={{ color: c.inkFaint, fontSize: size.small }}>{more === 1 ? 'and 1 more song' : `and ${more} more songs`}</Text> : null}
    </View>
  );
}
