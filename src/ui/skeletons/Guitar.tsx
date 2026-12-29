import React from 'react';
import { View } from 'react-native';
import { GUITAR_SOUNDS } from '../../core/guitarSounds';
import { COLUMN } from '../../core/layout';
import { useGuitarDockHeight } from '../guitar/GuitarDock';
import { Notice } from '../kit';
import { GhostBlock, GhostPill, GhostText, Skeleton } from '../Skeleton';
import { radius, size, space, useColors, useContentMax, useWideScale, weight } from '../theme';
import { GhostRound, useNothingComing } from './parts';

/** The Guitar tab (src/ui/screens/Guitar.tsx) while the sound it was left on is read: the tuner's card, the sounds, the amp and its effects, and the bar under them. */
export function GuitarSkeleton() {
  const c = useColors();
  const wide = useWideScale();
  const maxWidth = useContentMax(COLUMN.form);
  const dockH = useGuitarDockHeight();
  const nothing = useNothingComing();
  if (nothing) return <Notice text={nothing} style={{ margin: space.lg }} />;
  const card = { borderRadius: radius.lg, padding: space.md, gap: space.md } as const;
  return (
    <View style={{ flex: 1 }}>
      <Skeleton label="Loading your guitar" style={{ flex: 1, overflow: 'hidden', paddingHorizontal: space.lg, paddingTop: space.sm, gap: space.md, maxWidth, width: '100%', alignSelf: 'center' }}>
        <View style={{ ...card, backgroundColor: c.surface }}>
          <View style={{ minHeight: Math.round(60 * wide), flexDirection: 'row', alignItems: 'center', gap: space.md }}>
            <GhostBlock style={{ width: Math.round(62 * wide), height: Math.round(40 * wide) }} />
            <View style={{ flex: 1, gap: space.sm }}>
              <GhostBlock style={{ height: 6, borderRadius: radius.pill }} />
              <GhostText style={{ fontSize: size.small }}>Play one string to tune it</GhostText>
            </View>
          </View>
          <View style={{ height: 1, backgroundColor: c.border }} />
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.md, minHeight: 28 }}>
            <GhostText style={{ fontSize: size.small, fontWeight: weight.semibold }}>iRig HD</GhostText>
            <GhostBlock style={{ flex: 1, height: 8, borderRadius: radius.pill }} />
          </View>
        </View>
        <View style={{ flexDirection: 'row', gap: space.md, paddingVertical: space.xs, overflow: 'hidden' }}>
          {GUITAR_SOUNDS.map((s) => (
            <GhostPill key={s.id} style={{ height: Math.round(44 * wide), paddingHorizontal: space.lg, borderRadius: radius.md }} textStyle={{ fontSize: size.small, fontWeight: weight.bold }}>
              {s.name}
            </GhostPill>
          ))}
        </View>
        <View style={{ ...card, minHeight: Math.round(198 * wide), backgroundColor: c.fill }}>
          <View style={{ minHeight: 32, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
            <GhostText style={{ fontSize: size.small, fontWeight: weight.semibold }}>Amp</GhostText>
            <GhostBlock style={{ width: 120, height: 32, borderRadius: radius.pill }} />
          </View>
          <GhostBlock style={{ height: 36 }} />
          <View style={{ flexDirection: 'row', justifyContent: 'space-around' }}>
            {Array.from({ length: 5 }, (_, i) => (
              <GhostRound key={i} diameter={52} />
            ))}
          </View>
        </View>
        <View style={{ gap: space.smd }}>
          {[0, 1].map((row) => (
            <View key={row} style={{ flexDirection: 'row', gap: space.smd }}>
              {[0, 1].map((i) => (
                <View key={i} style={{ ...card, flex: 1, height: Math.round(115 * wide), backgroundColor: c.fill }}>
                  <GhostText style={{ fontSize: size.caption, fontWeight: weight.semibold }}>Reverb</GhostText>
                  <GhostRound diameter={52} />
                </View>
              ))}
            </View>
          ))}
        </View>
      </Skeleton>
      <View style={{ height: dockH, borderTopWidth: 1, borderTopColor: c.border, backgroundColor: c.surface }} />
    </View>
  );
}
