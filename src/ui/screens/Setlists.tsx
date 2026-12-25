import { useIsFocused, useRouter } from 'expo-router';
import { COLUMN } from '../../core/layout';
import React, { useEffect, useState } from 'react';
import { FlatList, Pressable, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { newSetlist, nextSetlistName, setlistSongs, setlistTime } from '../../core/setlist';
import { useApp } from '../../state/AppState';
import { useSetlists } from '../../state/useSetlists';
import { Body, Button, Empty, Icon, Notice, pressedRow } from '../kit';
import { SetlistsSkeleton } from '../skeletons/Shelves';
import { SongsAway } from '../SongsAway';
import { initialOf, SongTile } from '../SongTile';
import { radius, size, space, useColors, useContentMax, weight } from '../theme';
import { useBusy } from '../useBusy';
import { failureText, unreadFilesText } from '../../core/failure';

/** Every setlist, newest change first, each with its songs' colors, and a button to start one, under `top` (the Albums and Setlists tabs). */
export function SetlistList({ top }: { top: React.ReactNode }) {
  const contentWidth = useContentMax(COLUMN.list);
  const c = useColors();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { storage, songs, reading, error } = useApp();
  const { setlists, unreadable, reload } = useSetlists();
  const focused = useIsFocused();
  const [failed, setFailed] = useState<string | null>(null);
  const { busy, run } = useBusy();
  // The songs too: without them a card would say it has none. Nothing is on its way once storage couldn't be opened, which is said at the top.
  const loading = storage ? reading || !setlists : !error;

  // Coming back from a setlist shows its changes.
  useEffect(() => {
    if (focused) void reload();
  }, [focused, reload]);

  async function add() {
    if (!storage || !setlists) return;
    setFailed(null);
    try {
      const made = await storage.library.saveSetlist(newSetlist(nextSetlistName(setlists), new Date()), null);
      router.push({ pathname: '/setlist/[id]', params: { id: made.id } });
    } catch (e) {
      setFailed(failureText("Couldn't make the setlist.", e));
    }
  }

  return (
    <FlatList
      data={loading ? [] : setlists ?? []}
      keyExtractor={(s) => s.id}
      contentContainerStyle={{ padding: space.lg, paddingBottom: space.xxl + insets.bottom, gap: space.sm, maxWidth: contentWidth, width: '100%', alignSelf: 'center' }}
      ListHeaderComponent={
        <View style={{ gap: space.sm, paddingBottom: space.sm }}>
          {top}
          <View style={{ flexDirection: 'row' }}>
            <Button title="New setlist" icon="plus" kind="primary" disabled={!storage || !setlists} busy={busy.has('new')} onPress={() => void run('new', add)} />
          </View>
          {error || failed ? <Notice text={(error ?? failed)!} /> : null}
          <SongsAway />
          {unreadable > 0 ? <Body soft>{unreadFilesText(unreadable, 'setlist')}</Body> : null}
        </View>
      }
      ListEmptyComponent={loading ? <SetlistsSkeleton /> : storage?.songsAway || unreadable > 0 || !setlists ? undefined : <Empty icon="music.note.list" fallback="≡" title="No setlists yet" body="A setlist puts songs in the order you'll play them, and steps through them in the performance view." />}
      renderItem={({ item }) => {
        const live = setlistSongs(item, songs);
        const count = live.length;
        const total = setlistTime(item, songs);
        const time = total.uncounted > 0 ? null : (total.withBreaks ?? total.songs);
        return (
          <Pressable
            accessibilityRole="button"
            onPress={() => router.push({ pathname: '/setlist/[id]', params: { id: item.id } })}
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
            <View style={{ flex: 1, gap: space.xxs }}>
              <Text style={{ color: c.ink, fontSize: size.heading, fontWeight: weight.semibold }}>{item.name}</Text>
              <Text style={{ color: c.inkSoft, fontSize: size.small }}>{count === 1 ? '1 song' : `${count} songs`}</Text>
              {time ? <Text style={{ color: c.inkSoft, fontSize: size.small }}>{time}</Text> : null}
              {count > 0 ? (
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.xs, paddingTop: space.sm }}>
                  {live.slice(0, TILES).map(({ index, song }) => (
                    <SongTile key={`${index}:${song.id}`} color={song.color} text={initialOf(song.title)} side={26} />
                  ))}
                  {count > TILES ? <Text style={{ color: c.inkSoft, fontSize: size.small, alignSelf: 'center' }}>{`and ${count - TILES} more`}</Text> : null}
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

/** How many of a setlist's songs show as tiles before the rest are counted. */
const TILES = 12;
