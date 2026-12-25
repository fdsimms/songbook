import React from 'react';
import { View } from 'react-native';
import { Icon } from '../kit';
import { GhostBadge, GhostBlock, GhostText, Skeleton } from '../Skeleton';
import { radius, size, space, useColors, weight } from '../theme';
import { GhostTile } from './parts';

/** The albums (src/ui/screens/Albums.tsx) while they and the songs on them are read: a card for each, as they're drawn. */
export function AlbumsSkeleton() {
  return (
    <Skeleton label="Loading albums" style={{ gap: space.sm }}>
      {['Kitchen tapes', 'Second winter', 'Loose ends'].map((name) => (
        <Card key={name}>
          <View style={{ flex: 1, gap: space.md }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.md }}>
              <GhostBlock style={COVER} />
              <View style={{ flex: 1, gap: space.xxs }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm }}>
                  <GhostText style={NAME}>{name}</GhostText>
                  <GhostBadge>EP</GhostBadge>
                </View>
                <GhostText style={{ fontSize: size.small }}>2 of 4 songs done</GhostText>
                <GhostText style={{ fontSize: size.small }}>Out in 4 months</GhostText>
              </View>
            </View>
            <Tiles />
          </View>
        </Card>
      ))}
    </Skeleton>
  );
}

/** The setlists (src/ui/screens/Setlists.tsx), the same way. */
export function SetlistsSkeleton() {
  return (
    <Skeleton label="Loading setlists" style={{ gap: space.sm }}>
      {['Friday at the cafe', 'Open mic', 'Summer porch set'].map((name) => (
        <Card key={name}>
          <View style={{ flex: 1, gap: space.xxs }}>
            <GhostText style={NAME}>{name}</GhostText>
            <GhostText style={{ fontSize: size.small }}>8 songs</GhostText>
            <GhostText style={{ fontSize: size.small }}>31 minutes</GhostText>
            <View style={{ paddingTop: space.sm }}>
              <Tiles />
            </View>
          </View>
        </Card>
      ))}
    </Skeleton>
  );
}

const NAME = { fontSize: size.heading, fontWeight: weight.semibold } as const;
/** `CoverArt` at the size the list draws it. */
const COVER = { width: 64, height: 64, borderRadius: Math.round(64 * 0.16) };

function Card({ children }: { children: React.ReactNode }) {
  const c = useColors();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.md, padding: space.lg, borderRadius: radius.md, backgroundColor: c.surface, borderWidth: 1, borderColor: c.border }}>
      {children}
      <Icon name="chevron.right" color={c.inkFaint} size={14} fallback="›" />
    </View>
  );
}

/** The songs' small tiles along a card's bottom. */
function Tiles() {
  return (
    <View style={{ flexDirection: 'row', gap: space.xs }}>
      {[0, 1, 2, 3].map((i) => (
        <GhostTile key={i} side={26} />
      ))}
    </View>
  );
}
