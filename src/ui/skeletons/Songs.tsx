import React from 'react';
import { StyleSheet, View } from 'react-native';
import { TABLE_COLUMN, type TableColumns } from '../../core/songTable';
import { CARD_SIDE_PADDING, CARD_TITLE, LATEST_RADIUS, PLAY_ROW_GAP, PLAY_SIDE, SCRUB_H, SCRUB_MAX } from '../LatestSongCard';
import { GhostBadge, GhostBlock, GhostText, GhostWave, Skeleton } from '../Skeleton';
import { PLAY_BUTTON } from '../SongPlayButton';
import { size, space, useColors, useRoomy, weight } from '../theme';
import { GhostRound, GhostTile } from './parts';

/** The newest song's card (LatestSongCard.tsx) while the songs are read. */
export function LatestSongSkeleton() {
  const c = useColors();
  const roomy = useRoomy();
  return (
    <Skeleton label="Loading songs" style={{ backgroundColor: c.surface, borderRadius: LATEST_RADIUS, paddingHorizontal: CARD_SIDE_PADDING, paddingVertical: space.lg, gap: space.xs }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
        <GhostBadge>Sketch</GhostBadge>
        <GhostText style={{ fontSize: size.caption }}>Edited yesterday</GhostText>
      </View>
      <View style={{ paddingTop: space.xsm }}>
        <GhostText style={CARD_TITLE}>Long way home</GhostText>
      </View>
      <GhostText style={{ fontSize: size.body }}>The kettle sings before the sun does</GhostText>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.md, paddingTop: PLAY_ROW_GAP }}>
        <GhostBlock style={{ width: PLAY_SIDE, height: PLAY_SIDE, borderRadius: PLAY_SIDE / 2 }} />
        <GhostWave height={SCRUB_H} style={{ flex: 1, maxWidth: roomy ? SCRUB_MAX : undefined }} />
        {roomy ? <GhostText style={{ fontSize: size.small }}>0:00 / 3:12</GhostText> : null}
      </View>
      <View style={{ flexDirection: 'row', gap: space.md, paddingTop: space.xs }}>
        <GhostText style={{ fontSize: size.small }}>4 takes</GhostText>
        <GhostText style={{ fontSize: size.small }}>3 tracks</GhostText>
      </View>
    </Skeleton>
  );
}

const ROWS = [
  { title: 'Late train', line: 'I counted every station on the way', stage: 'Sketch', plays: true },
  { title: 'Kitchen light', line: 'You left it on for me', stage: 'Demo', plays: true },
  { title: 'Two winters', line: 'Snow on the stairs again tonight', stage: 'Idea', plays: false },
  { title: 'Hold the line', line: 'Say it slower this time', stage: 'Done', plays: true },
  { title: 'Paper boats', line: 'Down the gutter past the school', stage: 'Idea', plays: false },
  { title: 'Marigold', line: 'Somebody painted the fence', stage: 'Sketch', plays: true },
];

/** The songs under that card while they're read: rows as `SongRow` (src/ui/screens/Songs.tsx) lays them out, or as its table does with `columns`. */
export function SongRowsSkeleton({ columns }: { columns: TableColumns | null }) {
  const c = useColors();
  return (
    <Skeleton style={{ gap: columns ? 0 : space.sm }}>
      {ROWS.map((r, i) => (
        <View
          key={r.title}
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            gap: space.md,
            paddingVertical: columns ? space.sm : space.smd,
            paddingHorizontal: columns ? space.sm : space.xs,
            borderTopWidth: !columns ? 1 : i > 0 ? StyleSheet.hairlineWidth : 0,
            borderTopColor: c.border,
          }}
        >
          <GhostTile side={columns ? 36 : 48} />
          <View style={{ flex: 1, gap: 1 }}>
            <GhostText style={{ fontSize: size.lead, fontWeight: weight.bold }}>{r.title}</GhostText>
            <GhostText style={{ fontSize: size.callout }}>{r.line}</GhostText>
          </View>
          {columns ? (
            <>
              {columns.stage ? (
                <View style={{ width: TABLE_COLUMN.stage, alignItems: 'flex-start' }}>
                  <GhostBadge>{r.stage}</GhostBadge>
                </View>
              ) : null}
              {columns.counts ? <Cell width={TABLE_COLUMN.count}>3</Cell> : null}
              {columns.counts ? <Cell width={TABLE_COLUMN.count}>2</Cell> : null}
              <Cell width={TABLE_COLUMN.edited}>3 days ago</Cell>
              <View style={{ width: PLAY_BUTTON }}>{r.plays ? <GhostRound /> : null}</View>
            </>
          ) : (
            <>
              {r.plays ? <GhostRound /> : null}
              <GhostBadge>{r.stage}</GhostBadge>
            </>
          )}
        </View>
      ))}
    </Skeleton>
  );
}

function Cell({ width, children }: { width: number; children: string }) {
  return (
    <View style={{ width }}>
      <GhostText style={{ fontSize: size.callout }}>{children}</GhostText>
    </View>
  );
}

/** The song list on a phone while it's read: the newest song's card, then rows. A roomy window puts the same two around its table's column names. */
export function SongListSkeleton() {
  return (
    <View style={{ gap: space.sm }}>
      <LatestSongSkeleton />
      <SongRowsSkeleton columns={null} />
    </View>
  );
}
