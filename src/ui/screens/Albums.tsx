import { useIsFocused, useRouter } from 'expo-router';
import React, { useEffect, useState } from 'react';
import { FlatList, Pressable, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { albumProgress, KIND_LABEL, newAlbum, releaseLabel } from '../../core/album';
import { failureText } from '../../core/failure';
import { useApp } from '../../state/AppState';
import { useAlbums } from '../../state/useAlbums';
import { CoverArt } from '../album/CoverArt';
import { Body, Button, Empty, Icon } from '../kit';
import { radius, size, space, useColors, weight } from '../theme';

/** Every album and EP, newest change first, and a button to start one, under `top` (the Albums and Setlists tabs). */
export function AlbumList({ top }: { top: React.ReactNode }) {
  const c = useColors();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { storage, songs } = useApp();
  const { albums, reload } = useAlbums();
  const focused = useIsFocused();
  const [failed, setFailed] = useState<string | null>(null);

  // Coming back from an album shows its changes.
  useEffect(() => {
    if (focused) void reload();
  }, [focused, reload]);

  async function add() {
    if (!storage) return;
    setFailed(null);
    try {
      const made = await storage.library.saveAlbum(newAlbum(new Date()), null);
      router.push({ pathname: '/album/[id]', params: { id: made.id } });
    } catch (e) {
      setFailed(failureText("Couldn't make the album.", e));
    }
  }

  const now = new Date();
  return (
    <FlatList
      data={albums ?? []}
      keyExtractor={(a) => a.id}
      contentInsetAdjustmentBehavior="automatic"
      contentContainerStyle={{ padding: space.lg, paddingBottom: space.xxl + insets.bottom, gap: space.sm, maxWidth: 760, width: '100%', alignSelf: 'center' }}
      ListHeaderComponent={
        <View style={{ gap: space.sm, paddingBottom: space.sm }}>
          {top}
          <View style={{ flexDirection: 'row' }}>
            <Button title="New album" icon="plus" kind="primary" disabled={!storage || !albums} onPress={() => void add()} />
          </View>
          {failed ? <Body>{failed}</Body> : null}
        </View>
      }
      ListEmptyComponent={albums ? <Empty title="No albums yet" body="An album or EP puts songs in track order, with a release date and cover art." /> : undefined}
      renderItem={({ item }) => {
        const release = releaseLabel(item.releaseDate, now);
        return (
          <Pressable
            accessibilityRole="button"
            onPress={() => router.push({ pathname: '/album/[id]', params: { id: item.id } })}
            style={({ pressed }) => ({
              flexDirection: 'row',
              alignItems: 'center',
              gap: space.md,
              padding: space.md,
              borderRadius: radius.md,
              backgroundColor: c.surface,
              borderWidth: 1,
              borderColor: c.border,
              opacity: pressed ? 0.7 : 1,
            })}
          >
            <CoverArt file={item.cover} side={64} />
            <View style={{ flex: 1, gap: 2 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm }}>
                <Text numberOfLines={1} style={{ flexShrink: 1, color: c.ink, fontSize: size.heading, fontWeight: weight.semibold }}>
                  {item.name}
                </Text>
                <View style={{ backgroundColor: c.fill, borderRadius: radius.pill, paddingHorizontal: space.sm, paddingVertical: 2 }}>
                  <Text style={{ color: c.inkSoft, fontSize: size.tiny, fontWeight: weight.semibold }}>{KIND_LABEL[item.kind]}</Text>
                </View>
              </View>
              <Text style={{ color: c.inkSoft, fontSize: size.small }}>{albumProgress(item, songs)}</Text>
              {release ? <Text style={{ color: c.inkSoft, fontSize: size.small }}>{release}</Text> : null}
            </View>
            <Icon name="chevron.right" color={c.inkFaint} size={14} fallback="›" />
          </Pressable>
        );
      }}
    />
  );
}
