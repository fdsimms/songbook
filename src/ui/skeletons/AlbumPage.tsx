import React from 'react';
import { ScrollView, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { albumSongs, KIND_LABEL } from '../../core/album';
import { COLUMN } from '../../core/layout';
import type { Album } from '../../core/types';
import { useApp } from '../../state/AppState';
import { Body, Button, Card, Divider, Icon, Label, Segmented } from '../kit';
import { ScreenHeader } from '../ScreenHeader';
import { GhostBadge, GhostBlock, GhostField, GhostText, Skeleton } from '../Skeleton';
import { size, space, useColors, useContentMax, weight } from '../theme';
import { GhostButton, GhostTile, NothingComing, StillGrip, StillRemove, useNothingComing } from './parts';

const nothing = () => undefined;

/** An album's page (src/ui/screens/AlbumScreen.tsx) while its file is read, with the name it had in the list it was opened from (`known`). */
export function AlbumPageSkeleton({ known }: { known: Album | null }) {
  const c = useColors();
  const insets = useSafeAreaInsets();
  const contentWidth = useContentMax(COLUMN.list);
  const { songs, reading } = useApp();
  const why = useNothingComing();
  if (why) return <NothingComing why={why} />;
  // As many rows as the album had, each as wide as its title, so what's under them is where it will be.
  const titles = known && !reading ? albumSongs(known, songs).map(({ song }) => song.title) : TITLES;
  return (
    <View style={{ flex: 1 }}>
      <ScreenHeader title={known?.name.trim() || undefined} waiting="Kitchen tapes" />
      <ScrollView contentContainerStyle={{ padding: space.lg, paddingBottom: space.xxl + insets.bottom, maxWidth: contentWidth, width: '100%', alignSelf: 'center' }}>
        <Skeleton label="Loading the album" style={{ gap: space.xl }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.lg }}>
            <GhostBlock style={{ width: 120, height: 120, borderRadius: Math.round(120 * 0.16) }} />
            <GhostButton>Change cover art</GhostButton>
          </View>

          <View style={{ gap: space.md }}>
            <GhostField label="Name">{known?.name.trim() || 'Kitchen tapes'}</GhostField>
            <View style={{ gap: space.xs }}>
              <Label>Album or EP</Label>
              <Segmented options={[{ value: 'album', label: KIND_LABEL.album }, { value: 'ep', label: KIND_LABEL.ep }]} value={null} onChange={nothing} />
            </View>
            <View style={{ gap: space.xs }}>
              <Label>Release date (optional)</Label>
              <View style={{ flexDirection: 'row' }}>
                <GhostButton>Add release date</GhostButton>
              </View>
            </View>
            <GhostField label="Notes" optional multiline>
              Record at the cabin in March
            </GhostField>
          </View>

          <View style={{ gap: space.sm }}>
            <Label>Songs</Label>
            <GhostText style={{ fontSize: size.body }}>2 of 4 songs done</GhostText>
            {titles.length > 0 ? (
              <Card>
                {titles.map((title, i) => (
                  <View key={i}>
                    {i > 0 ? <Divider inset={space.lg} /> : null}
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.xs, paddingRight: space.xs, minHeight: 56 }}>
                      <StillGrip />
                      <View style={{ marginRight: space.sm }}>
                        <GhostTile side={36} />
                      </View>
                      <View style={{ flex: 1, gap: space.xs, paddingVertical: space.sm }}>
                        <GhostText style={{ fontSize: size.body, fontWeight: weight.medium }}>{title}</GhostText>
                        <View style={{ flexDirection: 'row' }}>
                          <GhostBadge>Sketch</GhostBadge>
                        </View>
                      </View>
                      <StillRemove />
                    </View>
                  </View>
                ))}
              </Card>
            ) : null}
            {titles.length > 0 ? <Body soft>Tap a song to open it.</Body> : null}
          </View>

          {titles.length > 0 ? (
            <Card>
              {/* As `MasteringRow` is: how loud it's shared and what goes between songs aren't known yet. */}
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.md, paddingHorizontal: space.lg, paddingVertical: space.md, minHeight: 52 }}>
                <View style={{ flex: 1, gap: space.xxs }}>
                  <Text style={{ color: c.ink, fontSize: size.body }}>Mastering</Text>
                  <GhostText style={{ fontSize: size.small }}>Streaming</GhostText>
                  <GhostText style={{ fontSize: size.small }}>No gap between songs</GhostText>
                </View>
                <Icon name="chevron.right" color={c.inkFaint} size={13} fallback="›" />
              </View>
            </Card>
          ) : null}

          <View style={{ flexDirection: 'row' }}>
            <Button title="Add songs" icon="plus" disabled onPress={nothing} />
          </View>
          <View style={{ flexDirection: 'row' }}>
            <Button title="Delete album" icon="trash" kind="danger" disabled onPress={nothing} />
          </View>
        </Skeleton>
      </ScrollView>
    </View>
  );
}

const TITLES = ['Long way home', 'Two winters', 'Kitchen light'];
