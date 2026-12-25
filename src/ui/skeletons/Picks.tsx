import React from 'react';
import { View } from 'react-native';
import { GhostBadge, GhostText, Skeleton } from '../Skeleton';
import { radius, size, space, useColors, weight } from '../theme';
import { GhostRound, GhostTile } from './parts';

const SONGS = [
  { title: 'Long way home', line: '"The kettle sings before the sun does"', stage: 'Sketch', plays: true },
  { title: 'Two winters', line: '"Snow on the stairs again tonight"', stage: 'Idea', plays: false },
  { title: 'Kitchen light', line: '"You left it on for me"', stage: 'Demo', plays: true },
  { title: 'Hold the line', line: '"Say it slower this time"', stage: 'Done', plays: true },
];

/** The songs to pick one from (`SongChoiceRow`) while they're read. */
export function SongChoicesSkeleton() {
  const c = useColors();
  return (
    <Skeleton label="Loading songs" style={{ gap: space.sm }}>
      {SONGS.map((s) => (
        <View key={s.title} style={{ flexDirection: 'row', alignItems: 'center', backgroundColor: c.surface, borderRadius: radius.md, borderWidth: 1, borderColor: c.border }}>
          <View style={{ flex: 1, padding: space.lg, gap: space.xs }}>
            <GhostText style={{ fontSize: size.body, fontWeight: weight.semibold }}>{s.title}</GhostText>
            <GhostText style={{ fontSize: size.callout }}>{s.line}</GhostText>
            <View style={{ flexDirection: 'row' }}>
              <GhostBadge>{s.stage}</GhostBadge>
            </View>
          </View>
          {s.plays ? (
            <View style={{ paddingRight: space.lg }}>
              <GhostRound />
            </View>
          ) : null}
        </View>
      ))}
    </Skeleton>
  );
}

/** What Spotlight finds (`ResultRow`) while what it searches is read. */
export function ResultsSkeleton() {
  return (
    <Skeleton label="Searching" style={{ gap: space.xs }}>
      <View style={{ paddingHorizontal: space.sm }}>
        <GhostText style={{ fontSize: size.tiny, fontWeight: weight.semibold }}>Songs</GhostText>
      </View>
      {SONGS.map((s) => (
        <View key={s.title} style={{ flexDirection: 'row', alignItems: 'center', gap: space.md, padding: space.sm, minHeight: 52 }}>
          <GhostTile side={32} />
          <View style={{ flex: 1, gap: space.xxs }}>
            <GhostText style={{ fontSize: size.body }}>{s.title}</GhostText>
            <GhostText style={{ fontSize: size.small }}>{s.line}</GhostText>
          </View>
        </View>
      ))}
    </Skeleton>
  );
}
