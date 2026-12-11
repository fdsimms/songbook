import { Stack, useIsFocused, useRouter } from 'expo-router';
import React, { useMemo, useState } from 'react';
import { FlatList, Pressable, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { editedLabel } from '../../core/dates';
import { isStale, searchSongs, sortSongs } from '../../core/search';
import type { SongSort, SongStatus, SongSummary } from '../../core/types';
import { useApp } from '../../state/AppState';
import { useKeyCommands } from '../../state/keyCommands';
import { createSong } from '../../state/startSong';
import { Body, Button, Empty, Icon, IconButton, Segmented } from '../kit';
import { InboxCard } from '../InboxCard';
import { MoreMenu } from '../MoreMenu';
import { STATUS_LABEL, StatusBadge } from '../StatusBadge';
import { radius, size, space, useColors, weight } from '../theme';

type Filter = 'all' | SongStatus;

const FILTERS: { value: Filter; label: string }[] = [
  { value: 'all', label: 'All' },
  { value: 'idea', label: STATUS_LABEL.idea },
  { value: 'writing', label: STATUS_LABEL.writing },
  { value: 'demo', label: STATUS_LABEL.demo },
  { value: 'done', label: STATUS_LABEL.done },
];

const SORT_LABEL: Record<SongSort, string> = { edited: 'Sort by last edited', title: 'Sort by title', status: 'Sort by status' };

function plural(n: number, one: string, many: string): string {
  return `${n} ${n === 1 ? one : many}`;
}

/**
 * Every song, in the order chosen (newest change first unless set otherwise), with the two ways to
 * start: a new song, or recording an idea. Ideas left alone for a month are offered again at the top.
 */
export function Songs() {
  const c = useColors();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { storage, songs, unreadable, error, refresh, settings, updateSettings } = useApp();
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<Filter>('all');
  const [busy, setBusy] = useState<'new' | 'idea' | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const [staleOnly, setStaleOnly] = useState(false);

  const stale = useMemo(() => {
    const now = new Date();
    return new Set(songs.filter((s) => isStale(s, now)).map((s) => s.id));
  }, [songs]);
  const shown = useMemo(
    () => searchSongs(sortSongs(songs, settings.songSort).filter((s) => (staleOnly ? stale.has(s.id) : filter === 'all' || s.status === filter)), query),
    [songs, settings.songSort, filter, query, staleOnly, stale],
  );

  useKeyCommands(
    [
      { input: 'n', modifiers: ['command'], title: 'New song', run: () => void start('new') },
      { input: 'r', modifiers: ['command'], title: 'Record an idea', run: () => void start('idea') },
    ],
    { active: useIsFocused() && !!storage && !busy },
  );

  async function start(kind: 'new' | 'idea') {
    if (!storage) return;
    setBusy(kind);
    setFailed(null);
    try {
      const song = await createSong(storage, kind);
      void refresh();
      router.push({ pathname: '/song/[id]', params: kind === 'idea' ? { id: song.id, record: '1' } : { id: song.id } });
    } catch (e) {
      setFailed(`Couldn't make the song. ${e instanceof Error ? e.message : ''}`.trim());
    } finally {
      setBusy(null);
    }
  }

  return (
    <View style={{ flex: 1 }}>
      <Stack.Screen
        options={{
          headerRight: () => (
            <View style={{ flexDirection: 'row', alignItems: 'center' }}>
              <MoreMenu
                label="Sort songs"
                icon="arrow.up.arrow.down"
                fallback="⇅"
                items={(Object.keys(SORT_LABEL) as SongSort[]).map((by) => ({ title: SORT_LABEL[by], disabled: settings.songSort === by, onPress: () => void updateSettings({ songSort: by }) }))}
              />
              <IconButton icon="music.note.list" label="Setlists" color={c.accent} onPress={() => router.push('/setlists')} fallback="☰" />
              <IconButton icon="gearshape" label="Settings" color={c.accent} onPress={() => router.push('/settings')} fallback="⚙" />
            </View>
          ),
        }}
      />
      <FlatList
        data={shown}
        keyExtractor={(m) => m.song.id}
        contentInsetAdjustmentBehavior="automatic"
        keyboardDismissMode="on-drag"
        contentContainerStyle={{ paddingHorizontal: space.lg, paddingBottom: 120 + insets.bottom, gap: space.sm, maxWidth: 760, width: '100%', alignSelf: 'center' }}
        ListHeaderComponent={
          <View style={{ gap: space.md, paddingTop: space.sm, paddingBottom: space.sm }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm, backgroundColor: c.fill, borderRadius: radius.sm, paddingLeft: space.md }}>
              <Icon name="magnifyingglass" color={c.inkFaint} size={15} fallback="⌕" />
              <TextInput
                value={query}
                onChangeText={setQuery}
                placeholder="Search titles and lyrics"
                placeholderTextColor={c.inkFaint}
                clearButtonMode="while-editing"
                returnKeyType="search"
                accessibilityLabel="Search songs"
                style={{ flex: 1, color: c.ink, paddingRight: space.md, minHeight: 40, fontSize: size.body }}
              />
            </View>
            {songs.length > 0 && !staleOnly ? <Segmented options={FILTERS} value={filter} onChange={setFilter} /> : null}
            {stale.size > 0 || staleOnly ? <StaleCard count={stale.size} showing={staleOnly} onPress={() => setStaleOnly(!staleOnly)} /> : null}
            {error || failed ? <Body style={{ color: c.danger }}>{error ?? failed}</Body> : null}
            <InboxCard />
            {unreadable > 0 ? (
              <Body soft>{plural(unreadable, 'song is', 'songs are')} still downloading from iCloud, or couldn't be read.</Body>
            ) : null}
          </View>
        }
        ListEmptyComponent={
          songs.length === 0 ? (
            <Empty title="No songs yet" body="Record an idea, or start a song with its lyrics. Each song keeps its words and recordings together." />
          ) : (
            <Empty title="No songs match" body="Try other words, or show all songs." />
          )
        }
        renderItem={({ item }) => <SongRow song={item.song} line={item.line} onPress={() => router.push({ pathname: '/song/[id]', params: { id: item.song.id } })} />}
      />
      <View
        style={{
          position: 'absolute',
          left: 0,
          right: 0,
          bottom: 0,
          paddingHorizontal: space.lg,
          paddingTop: space.md,
          paddingBottom: Math.max(insets.bottom, space.md),
          backgroundColor: c.bg,
          borderTopWidth: 1,
          borderTopColor: c.border,
        }}
      >
        <View style={{ flexDirection: 'row', gap: space.md, maxWidth: 760, width: '100%', alignSelf: 'center' }}>
          <Button title="New song" icon="square.and.pencil" onPress={() => void start('new')} busy={busy === 'new'} disabled={!storage} style={{ flex: 1 }} />
          <Button title="Record an idea" icon="mic.fill" kind="record" onPress={() => void start('idea')} busy={busy === 'idea'} disabled={!storage} style={{ flex: 1 }} />
        </View>
      </View>
    </View>
  );
}

/** Ideas and songs being written that haven't changed in a month (`isStale`), and a way to see just them. */
function StaleCard({ count, showing, onPress }: { count: number; showing: boolean; onPress: () => void }) {
  const c = useColors();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.md, padding: space.md, borderRadius: radius.md, backgroundColor: c.fill }}>
      <Icon name="clock.arrow.circlepath" color={c.accent} size={18} fallback="◷" />
      <Text style={{ flex: 1, color: c.ink, fontSize: size.small }}>
        {showing
          ? 'Showing songs not changed in over a month.'
          : count === 1
            ? "1 idea or song in progress hasn't changed in over a month."
            : `${count} ideas or songs in progress haven't changed in over a month.`}
      </Text>
      <Button title={showing ? 'Show all' : 'Show them'} kind="ghost" onPress={onPress} />
    </View>
  );
}

/** One song. `line` is a lyric line that matched the search, shown in place of the first line. */
function SongRow({ song, line, onPress }: { song: SongSummary; line: string | null; onPress: () => void }) {
  const c = useColors();
  const edited = editedLabel(song.updatedAt, new Date());
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      style={({ pressed }) => ({
        backgroundColor: c.surface,
        borderRadius: radius.md,
        borderWidth: 1,
        borderColor: c.border,
        padding: space.lg,
        gap: space.xs,
        opacity: pressed ? 0.7 : 1,
      })}
    >
      <Text numberOfLines={1} style={{ color: c.ink, fontSize: size.heading, fontWeight: weight.semibold }}>
        {song.title}
      </Text>
      {line ?? song.firstLine ? (
        <Text numberOfLines={1} style={{ color: c.inkSoft, fontSize: size.body, fontStyle: 'italic' }}>
          {line ?? song.firstLine}
        </Text>
      ) : null}
      {edited ? <Text style={{ color: c.inkFaint, fontSize: size.small }}>{edited}</Text> : null}
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm, marginTop: space.xs }}>
        <StatusBadge status={song.status} />
        {song.takeCount > 0 ? <Meta text={plural(song.takeCount, 'take', 'takes')} /> : null}
        {song.trackCount > 0 ? <Meta text={plural(song.trackCount, 'track', 'tracks')} /> : null}
      </View>
    </Pressable>
  );
}

function Meta({ text }: { text: string }) {
  const c = useColors();
  return (
    <View style={{ backgroundColor: c.fill, borderRadius: radius.pill, paddingHorizontal: space.sm, paddingVertical: 2 }}>
      <Text style={{ color: c.inkSoft, fontSize: size.tiny, fontWeight: weight.medium }}>{text}</Text>
    </View>
  );
}
