import { useIsFocused, useRouter } from 'expo-router';
import { COLUMN } from '../../core/layout';
import React, { useEffect, useRef, useState } from 'react';
import { FlatList, Pressable, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { albumProgress, albumSongs, KIND_LABEL, newAlbum, releaseLabel } from '../../core/album';
import { failureText, unreadFilesText } from '../../core/failure';
import { useApp } from '../../state/AppState';
import { useAlbums } from '../../state/useAlbums';
import { CoverArt } from '../album/CoverArt';
import { Body, Button, Empty, Icon, Loading, Notice, pressedRow } from '../kit';
import { SongsAway } from '../SongsAway';
import { initialOf, SongTile } from '../SongTile';
import { Badge } from '../StatusBadge';
import { radius, size, space, useColors, useContentMax, weight } from '../theme';

/** Every album and EP, newest change first, each with its cover and its songs' colors, and a button to start one, under `top` (the Albums and Setlists tabs). */
export function AlbumList({ top }: { top: React.ReactNode }) {
  const contentWidth = useContentMax(COLUMN.list);
  const c = useColors();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { storage, songs } = useApp();
  const { albums, unreadable, reload } = useAlbums();
  const focused = useIsFocused();
  const [failed, setFailed] = useState<string | null>(null);
  const adding = useRef(false);

  // Coming back from an album shows its changes.
  useEffect(() => {
    if (focused) void reload();
  }, [focused, reload]);

  async function add() {
    if (!storage) return;
    // One at a time: a second tap while the first is being made made a second album.
    if (adding.current) return;
    adding.current = true;
    setFailed(null);
    try {
      const made = await storage.library.saveAlbum(newAlbum(new Date()), null);
      router.push({ pathname: '/album/[id]', params: { id: made.id } });
    } catch (e) {
      setFailed(failureText("Couldn't make the album.", e));
    } finally {
      adding.current = false;
    }
  }

  const now = new Date();
  return (
    <FlatList
      data={albums ?? []}
      keyExtractor={(a) => a.id}
      contentContainerStyle={{ padding: space.lg, paddingBottom: space.xxl + insets.bottom, gap: space.sm, maxWidth: contentWidth, width: '100%', alignSelf: 'center' }}
      ListHeaderComponent={
        <View style={{ gap: space.sm, paddingBottom: space.sm }}>
          {top}
          <View style={{ flexDirection: 'row' }}>
            <Button title="New album" icon="plus" kind="primary" disabled={!storage || !albums} onPress={() => void add()} />
          </View>
          {failed ? <Notice text={failed} /> : null}
          <SongsAway />
          {unreadable > 0 ? <Body soft>{unreadFilesText(unreadable, 'album')}</Body> : null}
        </View>
      }
      ListEmptyComponent={storage?.songsAway || unreadable > 0 ? undefined : albums ? <Empty icon="square.stack" fallback="▤" title="No albums yet" body="An album or EP puts songs in track order, with a release date and cover art." /> : <Loading label="Loading albums" />}
      renderItem={({ item }) => {
        const release = releaseLabel(item.releaseDate, now);
        const live = albumSongs(item, songs);
        return (
          <Pressable
            accessibilityRole="button"
            onPress={() => router.push({ pathname: '/album/[id]', params: { id: item.id } })}
            style={({ pressed }) => ({
              flexDirection: 'row',
              alignItems: 'center',
              gap: space.md,
              padding: space.lg,
              borderRadius: radius.md,
              backgroundColor: pressedRow(c, pressed, c.surface),
              borderWidth: 1,
              borderColor: c.border,
            })}
          >
            <View style={{ flex: 1, gap: space.md }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.md }}>
                <CoverArt album={item} side={64} />
                <View style={{ flex: 1, gap: space.xxs }}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm }}>
                    <Text numberOfLines={1} style={{ flexShrink: 1, color: c.ink, fontSize: size.heading, fontWeight: weight.semibold }}>
                      {item.name}
                    </Text>
                    <Badge text={KIND_LABEL[item.kind]} />
                  </View>
                  <Text style={{ color: c.inkSoft, fontSize: size.small }}>{albumProgress(item, songs)}</Text>
                  {release ? <Text style={{ color: c.inkSoft, fontSize: size.small }}>{release}</Text> : null}
                </View>
              </View>
              {live.length > 0 ? (
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.xs }}>
                  {live.slice(0, TILES).map(({ song }) => (
                    <SongTile key={song.id} color={song.color} text={initialOf(song.title)} side={26} />
                  ))}
                  {live.length > TILES ? <Text style={{ color: c.inkSoft, fontSize: size.small, alignSelf: 'center' }}>{`and ${live.length - TILES} more`}</Text> : null}
                </View>
              ) : null}
            </View>
            <Icon name="chevron.right" color={c.inkFaint} size={14} fallback="›" />
          </Pressable>
        );
      }}
    />
  );
}

/** How many of an album's songs show as tiles before the rest are counted, as on a setlist's card. */
const TILES = 12;

