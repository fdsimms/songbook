import React from 'react';
import { ScrollView, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { COLUMN } from '../../core/layout';
import { setlistRows } from '../../core/setlist';
import type { Setlist } from '../../core/types';
import { useApp } from '../../state/AppState';
import { Body, Button, Card, Divider, IconButton, Label } from '../kit';
import { ScreenHeader } from '../ScreenHeader';
import { GhostField, GhostText, Skeleton } from '../Skeleton';
import { size, space, useColors, useContentMax, weight } from '../theme';
import { GhostTile, NothingComing, StillGrip, StillRemove, useNothingComing } from './parts';

const nothing = () => undefined;
const ROWS = [
  { title: 'Long way home', rest: false },
  { title: 'Two winters', rest: false },
  { title: 'Kitchen light', rest: false },
  { title: 'Hold the line', rest: false },
];

/** A setlist's page (src/ui/screens/SetlistScreen.tsx, SetlistRows.tsx) while its file is read, with the name it had in the list it was opened from (`known`). */
export function SetlistPageSkeleton({ known }: { known: Setlist | null }) {
  const c = useColors();
  const insets = useSafeAreaInsets();
  const contentWidth = useContentMax(COLUMN.list);
  const { songs, reading } = useApp();
  const why = useNothingComing();
  if (why) return <NothingComing why={why} />;
  // As many rows as the setlist had, each as wide as its title, so what's under them is where it will be.
  const rows = known && !reading ? setlistRows(known, songs).map((r) => (r.kind === 'song' ? { title: r.song.title, rest: false } : { title: 'Break', rest: true })) : ROWS;
  const any = rows.some((r) => !r.rest);
  return (
    <View style={{ flex: 1 }}>
      <ScreenHeader title={known?.name.trim() || undefined} waiting="Friday at the cafe" />
      <ScrollView contentContainerStyle={{ padding: space.lg, paddingBottom: space.xxl + insets.bottom, maxWidth: contentWidth, width: '100%', alignSelf: 'center' }}>
        <Skeleton label="Loading the setlist" style={{ gap: space.xl }}>
          <GhostField label="Name">{known?.name.trim() || 'Friday at the cafe'}</GhostField>
          <GhostField label="Notes" optional multiline>
            The set ran long last time
          </GhostField>

          <View style={{ gap: space.sm }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.md }}>
              <Label style={{ flex: 1 }}>Songs</Label>
              {any ? <Button title="Perform" icon="music.mic" kind="primary" disabled onPress={nothing} /> : null}
            </View>
            {rows.length > 0 ? (
              <Card>
                {rows.map((row, i) => (
                  <View key={i}>
                    {i > 0 ? <Divider inset={space.lg} /> : null}
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.xs, paddingRight: space.xs, minHeight: 56, paddingVertical: space.xs }}>
                      <StillGrip />
                      <View style={{ marginRight: space.sm }}>
                        <GhostTile side={36} />
                      </View>
                      <View style={{ flex: 1, gap: space.xxs }}>
                        <GhostText style={{ fontSize: size.body, fontWeight: weight.medium }}>{row.title}</GhostText>
                        <GhostText style={{ fontSize: size.small }}>{row.rest ? '15 minutes' : '3:24'}</GhostText>
                      </View>
                      {row.rest ? null : <IconButton icon="slider.horizontal.3" label="How it's played here" color={c.inkSoft} disabled onPress={nothing} fallback="♪" />}
                      <StillRemove />
                    </View>
                  </View>
                ))}
              </Card>
            ) : null}
            {any ? (
              <>
                <View style={{ gap: space.xs, paddingHorizontal: space.xs }}>
                  <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: space.md }}>
                    <Text style={{ color: c.inkSoft, fontSize: size.small }}>The songs</Text>
                    <GhostText style={{ fontSize: size.small, fontWeight: weight.semibold }}>31 minutes</GhostText>
                  </View>
                  {rows.some((r) => r.rest) ? (
                    <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: space.md }}>
                      <Text style={{ color: c.inkSoft, fontSize: size.small }}>With breaks</Text>
                      <GhostText style={{ fontSize: size.small, fontWeight: weight.semibold }}>46 minutes</GhostText>
                    </View>
                  ) : null}
                </View>
                <Body soft>Tap a song to start the performance view from it.</Body>
              </>
            ) : null}
          </View>

          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
            <Button title="Add songs" icon="plus" disabled onPress={nothing} />
            {any ? <Button title="Add a break" icon="cup.and.saucer" disabled onPress={nothing} /> : null}
          </View>
          <View style={{ flexDirection: 'row' }}>
            <Button title="Delete setlist" icon="trash" kind="danger" disabled onPress={nothing} />
          </View>
        </Skeleton>
      </ScrollView>
    </View>
  );
}
