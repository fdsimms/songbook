import React from 'react';
import { View } from 'react-native';
import { SCRAP_CORNER, WAVE_H } from '../ScrapFace';
import { GhostPill, GhostText, GhostWave, Skeleton } from '../Skeleton';
import { radius, size, space, stroke, useColors, useWideScale, weight } from '../theme';
import { GhostRound } from './parts';

interface Shape {
  text: string;
  /** A recording's length; none for a scrap that's only words. */
  length?: string;
  pills?: string[];
  tags?: string[];
}

const SHAPES: Shape[] = [
  { text: 'Chorus idea in the kitchen', length: '0:14', pills: ['G major', '92 BPM'], tags: ['#chorus'] },
  { text: 'I kept your number in a coat I gave away' },
  { text: 'Slow walk down the stairs', length: '0:31' },
  { text: 'Every window on the street is somebody home', tags: ['#title', '#slow'] },
  { text: 'Recording', length: '0:08' },
];

/** The scraps (src/ui/ScrapFace.tsx) while they're read, on Scraps and, with what each can do for the song on it, in the panel beside the lyrics (`inPanel`). */
export function ScrapsSkeleton({ inPanel }: { inPanel?: boolean }) {
  const c = useColors();
  const rowH = Math.round(44 * useWideScale());
  return (
    <Skeleton label="Loading scraps" style={{ gap: space.xsm }}>
      {SHAPES.slice(0, inPanel ? 3 : undefined).map((s) => (
        <View key={s.text} style={{ backgroundColor: inPanel ? c.fill : c.surface, borderRadius: SCRAP_CORNER, padding: space.md, gap: space.sm }}>
          <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: space.sm }}>
            {s.length ? <GhostRound diameter={44} /> : null}
            <View style={{ flex: 1, minHeight: rowH, justifyContent: 'center', gap: space.xxs }}>
              <GhostText style={s.length ? { fontSize: size.body, lineHeight: 21, fontWeight: weight.semibold } : { fontSize: size.heading, lineHeight: 25, fontWeight: weight.semibold }}>{s.text}</GhostText>
              <GhostText style={{ fontSize: size.small }}>Yesterday, 9:41 PM</GhostText>
            </View>
            {s.length ? (
              <View style={{ height: rowH, justifyContent: 'center' }}>
                <GhostText style={{ fontSize: size.small }}>{s.length}</GhostText>
              </View>
            ) : null}
          </View>
          {s.length ? <GhostWave height={WAVE_H} /> : null}
          {s.pills ? (
            <View style={{ flexDirection: 'row', gap: space.xs }}>
              {s.pills.map((p) => (
                <GhostPill key={p} style={{ borderRadius: radius.sm, paddingHorizontal: space.sm, paddingVertical: space.xxs }} textStyle={{ fontSize: size.small, fontWeight: weight.medium }}>
                  {p}
                </GhostPill>
              ))}
            </View>
          ) : null}
          {s.tags ? (
            <View style={{ flexDirection: 'row', columnGap: space.md }}>
              {s.tags.map((t) => (
                <GhostText key={t} style={{ fontSize: size.small, fontWeight: weight.bold }}>
                  {t}
                </GhostText>
              ))}
            </View>
          ) : null}
          {inPanel ? (
            <View style={{ flexDirection: 'row' }}>
              <GhostFaceButton>{s.length ? 'Add to Takes' : 'Put in lyrics'}</GhostFaceButton>
            </View>
          ) : null}
        </View>
      ))}
    </Skeleton>
  );
}

/** The three lines Deal deals (src/ui/song/DealPanel.tsx) while the scraps are read. */
export function DealSkeleton() {
  const c = useColors();
  return (
    <Skeleton label="Loading scraps" style={{ gap: space.sm }}>
      {['Somebody left the porch light on', 'All the way to the water', 'You were humming it before me'].map((line) => (
        <View key={line} style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm, paddingRight: space.md, borderRadius: SCRAP_CORNER, backgroundColor: c.fill, borderWidth: stroke.ring, borderColor: c.fill }}>
          <View style={{ flex: 1, paddingVertical: space.sm, paddingLeft: space.md, gap: space.xxs }}>
            <GhostText style={{ fontSize: size.lead, fontWeight: weight.medium }}>{line}</GhostText>
            <GhostText style={{ fontSize: size.caption }}>Rhymes, 8 syllables</GhostText>
          </View>
          <GhostFaceButton>Put in lyrics</GhostFaceButton>
        </View>
      ))}
    </Skeleton>
  );
}

/** A `FaceButton`: as wide as its icon and words. */
function GhostFaceButton({ children }: { children: string }) {
  return (
    <GhostPill style={{ minHeight: 36, paddingLeft: space.md + 14 + space.xsm, paddingRight: space.md, borderRadius: radius.pill }} textStyle={{ fontSize: size.small, fontWeight: weight.semibold }}>
      {children}
    </GhostPill>
  );
}
