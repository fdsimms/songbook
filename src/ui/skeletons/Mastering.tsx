import React from 'react';
import { ScrollView, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { masteringOf, PREVIEW_SECONDS } from '../../core/albumMaster';
import { albumSongs } from '../../core/album';
import { COLUMN } from '../../core/layout';
import type { Album } from '../../core/types';
import { useApp } from '../../state/AppState';
import { BETWEEN_HINT, BETWEEN_OPTIONS, TRIM_HINT } from '../album/MasteringChoices';
import { Body, Button, Card, Divider, IconButton, Label, Segmented } from '../kit';
import { ScreenHeader } from '../ScreenHeader';
import { GhostPara, GhostText, Skeleton } from '../Skeleton';
import { LOUDNESS_HINT, LOUDNESS_OPTIONS } from '../song/ShareChoices';
import { size, space, useColors, useContentMax, weight } from '../theme';
import { GhostTile, NothingComing, useNothingComing } from './parts';

const nothing = () => undefined;
const TITLES = ['Long way home', 'Two winters', 'Kitchen light', 'Hold the line'];

/** The Mastering screen (src/ui/screens/AlbumMastering.tsx) while its album is read: nothing is picked in either choice until it says what is. */
export function MasteringSkeleton({ known }: { known: Album | null }) {
  const c = useColors();
  const insets = useSafeAreaInsets();
  const contentWidth = useContentMax(COLUMN.list);
  const { songs, reading } = useApp();
  const why = useNothingComing();
  if (why) return <NothingComing why={why} />;
  const titles = known && !reading ? albumSongs(known, songs).map(({ song }) => song.title) : TITLES;
  // The hints are as long as what the album had, or has when nobody changed it.
  const mastering = masteringOf(known ?? {});
  return (
    <View style={{ flex: 1 }}>
      <ScreenHeader title="Mastering" />
      <ScrollView contentContainerStyle={{ padding: space.lg, paddingBottom: space.xxl + insets.bottom, maxWidth: contentWidth, width: '100%', alignSelf: 'center' }}>
        <Skeleton label="Loading the album" style={{ gap: space.xl }}>
          <Body soft>Share every song at the same loudness, so the album plays at one volume.</Body>

          <View style={{ gap: space.sm }}>
            <Label>Loudness</Label>
            <Segmented options={LOUDNESS_OPTIONS} value={null} onChange={nothing} />
            <GhostPara style={{ fontSize: size.small }}>{LOUDNESS_HINT[mastering.loudness]}</GhostPara>
            {mastering.loudness === 'asis' ? null : <Body soft style={{ fontSize: size.small }}>{TRIM_HINT}</Body>}
          </View>

          <View style={{ gap: space.sm }}>
            <Label>Songs</Label>
            <Card>
              {titles.map((title, i) => (
                <View key={i}>
                  {i > 0 ? <Divider inset={space.md} /> : null}
                  <View style={{ padding: space.md, gap: space.sm }}>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.md }}>
                      <GhostTile side={34} />
                      <View style={{ flex: 1 }}>
                        <GhostText style={{ fontSize: size.body, fontWeight: weight.medium }}>{title}</GhostText>
                      </View>
                    </View>
                    {mastering.loudness === 'asis' ? null : (
                      <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                        <Text style={{ flex: 1, color: c.inkSoft, fontSize: size.small }}>Trim</Text>
                        <IconButton icon="minus" label="Quieter" diameter={36} background={c.fill} disabled onPress={nothing} fallback="−" />
                        <View style={{ width: 64, alignItems: 'center' }}>
                          <GhostText style={{ fontSize: size.small }}>0 dB</GhostText>
                        </View>
                        <IconButton icon="plus" label="Louder" diameter={36} background={c.fill} disabled onPress={nothing} fallback="+" />
                      </View>
                    )}
                  </View>
                </View>
              ))}
            </Card>
          </View>

          <View style={{ gap: space.sm }}>
            <Label>Between songs</Label>
            <Segmented options={BETWEEN_OPTIONS} value={null} onChange={nothing} />
            <GhostPara style={{ fontSize: size.small }}>{BETWEEN_HINT[mastering.between]}</GhostPara>
          </View>

          <View style={{ gap: space.sm }}>
            <Button title="Play the changes between songs" icon="play.fill" disabled onPress={nothing} />
            <Body soft style={{ fontSize: size.small, textAlign: 'center' }}>
              {`Plays the last ${PREVIEW_SECONDS} seconds of each song into the start of the next.`}
            </Body>
            <Button title="Share album" icon="square.and.arrow.up" kind="primary" disabled onPress={nothing} />
          </View>
        </Skeleton>
      </ScrollView>
    </View>
  );
}
