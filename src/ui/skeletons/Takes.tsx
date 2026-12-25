import React, { useContext } from 'react';
import { Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { COLUMN } from '../../core/layout';
import { SEARCH_FROM } from '../../core/takeGroups';
import type { SongSummary } from '../../core/types';
import { canPickFromMusicLibrary } from '../../state/musicLibrary';
import { canPickAudioFiles } from '../../state/pickAudio';
import type { Transport } from '../../state/useTransport';
import { Button, Icon, SearchField } from '../kit';
import { GhostBlock, GhostText, GhostWave, NotYet, Skeleton } from '../Skeleton';
import { RecordBar } from '../song/RecordBar';
import { TAKE_CORNER } from '../song/TakeBlock';
import { GROUP_TILE } from '../song/TakeGroups';
import { paleBlock, radius, size, SongColorContext, space, tabular, useColors, useContentMax, useIsDark, useSongLayout, useWideScale, weight } from '../theme';
import { GhostRound } from './parts';

/** The most recordings drawn: about what a window shows. */
const MOST = 6;
/** How many recordings go under each heading. */
const GROUP = 3;
const GROUPS = [
  { name: 'Not on a track', note: "Recordings you haven't put on a track", takes: ['Walking home melody', 'Hook, slower', 'Take 3'] },
  { name: 'Guitar', note: 'Plays Guitar, verse', takes: ['Guitar, verse', 'Take 5', 'Take 6'] },
];

/** The Takes tab (src/ui/song/TakesPane.tsx) while the song is read: as many recordings as the song list says it has, up to a screenful. */
export function TakesSkeleton({ known, fresh, transport }: { known: SongSummary | undefined; /** A song with nothing in it yet. */ fresh: boolean; transport: Transport }) {
  const c = useColors();
  const insets = useSafeAreaInsets();
  const { split } = useSongLayout();
  const maxWidth = useContentMax(COLUMN.form);
  const count = known?.takeCount ?? (fresh ? 0 : MOST);
  const drawn = Math.min(count, MOST);
  return (
    <View style={{ flex: 1 }}>
      <View style={{ flex: 1, overflow: 'hidden' }}>
        <View style={{ padding: space.lg, paddingTop: split ? space.lg : space.sm, gap: space.md, maxWidth, width: '100%', alignSelf: 'center' }}>
          {canPickAudioFiles ? <Button title="Add audio files" icon="plus" disabled onPress={() => undefined} /> : null}
          {canPickFromMusicLibrary ? (
            <Button title={known?.kind === 'cover' ? 'Add the original from your music library' : 'Add a reference from your music library'} icon="music.note" disabled onPress={() => undefined} />
          ) : null}
          {count >= SEARCH_FROM ? (
            <NotYet>
              <SearchField value="" onChangeText={() => undefined} placeholder="Search takes" label="Search takes" />
            </NotYet>
          ) : null}
          {drawn > 0 ? (
            <Skeleton label="Loading the takes" style={{ gap: space.md }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm, minHeight: 32 }}>
                {known ? (
                  <Text style={{ flex: 1, color: c.inkSoft, fontSize: size.small, fontWeight: weight.medium }}>{count === 1 ? '1 take' : `${count} takes`}</Text>
                ) : (
                  <View style={{ flex: 1 }}>
                    <GhostText style={{ fontSize: size.small, fontWeight: weight.medium }}>12 takes</GhostText>
                  </View>
                )}
                {drawn > GROUP ? <Button kind="ghost" small title="Collapse all" disabled onPress={() => undefined} /> : null}
              </View>
              {GROUPS.slice(0, Math.ceil(drawn / GROUP)).map((g, i) => (
                <View key={g.name} style={{ gap: space.xs }}>
                  <GhostGroup name={g.name} note={g.note} />
                  <View style={{ gap: space.xsm }}>
                    {g.takes.slice(0, drawn - i * GROUP).map((name, n) => (
                      <GhostTake key={name} name={name} wave={n === 0} />
                    ))}
                  </View>
                </View>
              ))}
            </Skeleton>
          ) : null}
        </View>
      </View>
      {split ? null : <RecordBar transport={transport} bottom={insets.bottom} waiting />}
    </View>
  );
}

/** A `GroupHeader`, open. */
function GhostGroup({ name, note }: { name: string; note: string }) {
  const c = useColors();
  const side = Math.round(GROUP_TILE * useWideScale());
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.md, minHeight: 52, paddingVertical: space.xs }}>
      <GhostBlock style={{ width: side, height: side, borderRadius: Math.round(side * 0.3) }} />
      <View style={{ flex: 1, gap: 1 }}>
        <GhostText style={{ fontSize: size.lead, fontWeight: weight.bold }}>{name}</GhostText>
        <GhostText style={{ fontSize: size.small }}>{note}</GhostText>
      </View>
      <GhostBlock style={{ width: 26, height: 26, borderRadius: radius.pill }} />
      <Icon name="chevron.down" color={c.inkSoft} size={14} fallback="⌄" />
    </View>
  );
}

/** A `TakeBlock`, closed. `wave`: one that plays in the song, or is the latest, which shows its waveform. */
function GhostTake({ name, wave }: { name: string; wave: boolean }) {
  const c = useColors();
  const dark = useIsDark();
  // In the song's color, as one that isn't on a track is; a track's color isn't known yet.
  const back = paleBlock(useContext(SongColorContext)?.dark ?? c.accent, c, dark);
  return (
    <View style={{ borderRadius: TAKE_CORNER, paddingHorizontal: space.md, paddingVertical: space.sm, gap: space.sm, backgroundColor: back }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm }}>
        <GhostRound diameter={44} />
        <View style={{ flex: 1, gap: space.xxs, paddingLeft: space.xxs }}>
          <GhostText style={{ fontSize: size.body, fontWeight: weight.semibold }}>{name}</GhostText>
          <GhostText style={{ fontSize: size.small }}>Today, 6:37 PM</GhostText>
        </View>
        <GhostText style={{ fontSize: size.small, fontWeight: weight.medium, ...tabular }}>0:27</GhostText>
        <View style={{ width: 12 }} />
        <Icon name="star" color={c.inkFaint} size={20} fallback="☆" />
      </View>
      {wave ? <GhostWave height={36} /> : null}
    </View>
  );
}
