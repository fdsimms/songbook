import { Stack, useIsFocused, useRouter } from 'expo-router';
import React, { useMemo, useState } from 'react';
import { FlatList, Pressable, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { editedLabel } from '../../core/dates';
import { failureText } from '../../core/failure';
import { isStale, searchSongs, sortSongs } from '../../core/search';
import type { SongSort, SongStatus, SongSummary } from '../../core/types';
import { useApp } from '../../state/AppState';
import { useKeyCommands } from '../../state/keyCommands';
import { createSong } from '../../state/startSong';
import { Body, Button, Empty, Icon, IconButton, SearchField, Segmented } from '../kit';
import { InboxCard } from '../InboxCard';
import { MoreMenu } from '../MoreMenu';
import { STATUS_LABEL, StatusBadge } from '../StatusBadge';
import type { SFSymbol } from 'expo-symbols';
import { radius, size, space, tabular, useColors, weight } from '../theme';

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
  const [busy, setBusy] = useState(false);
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
      { input: 'n', modifiers: ['command'], title: 'New song', run: () => void start() },
      { input: 'r', modifiers: ['command'], title: 'Record an idea', run: recordIdea },
    ],
    { active: useIsFocused() && !!storage && !busy },
  );

  async function start() {
    if (!storage) return;
    setBusy(true);
    setFailed(null);
    try {
      const song = await createSong(storage);
      void refresh();
      router.push({ pathname: '/song/[id]', params: { id: song.id } });
    } catch (e) {
      setFailed(failureText("Couldn't make the song.", e));
    } finally {
      setBusy(false);
    }
  }

  // A quick idea goes to Scraps, recording; it can be put in a song from there.
  function recordIdea() {
    router.push({ pathname: '/scraps', params: { record: String(Date.now()) } });
  }

  return (
    <View style={{ flex: 1 }}>
      <Stack.Screen
        options={{
          headerRight: () => (
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.xs }}>
              <MoreMenu
                label="Sort songs"
                icon="arrow.up.arrow.down"
                fallback="⇅"
                items={(Object.keys(SORT_LABEL) as SongSort[]).map((by) => ({ title: SORT_LABEL[by], disabled: settings.songSort === by, onPress: () => void updateSettings({ songSort: by }) }))}
              />
              <IconButton icon="music.note.list" label="Albums and setlists" color={c.accent} onPress={() => router.push('/setlists')} fallback="☰" />
              <IconButton icon="tray.full" label="Scraps" color={c.accent} onPress={() => router.push('/scraps')} fallback="▤" />
              <IconButton icon="ear" label="Ear training" color={c.accent} onPress={() => router.push('/ear')} fallback="♫" />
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
            <SearchField value={query} onChangeText={setQuery} placeholder="Search titles and lyrics" label="Search songs" />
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
            <Empty icon="music.note" fallback="♪" title="No songs yet" body="Start a song with New song. Each song keeps its words and recordings together. Record an idea saves a quick recording to Scraps." />
          ) : (
            <Empty icon="magnifyingglass" fallback="⌕" title="No songs match" body={query.trim() ? 'Try other words, or show all songs.' : 'Choose All to see every song.'} />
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
          <Button title="New song" icon="square.and.pencil" onPress={() => void start()} busy={busy} disabled={!storage} style={{ flex: 1 }} />
          <Button title="Record an idea" icon="mic.fill" kind="record" onPress={recordIdea} disabled={!storage} style={{ flex: 1 }} />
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

/**
 * One song: its title with where it's at, the first lyric line (or the line that matched the search),
 * then when it was last changed with how many takes and tracks it has.
 */
function SongRow({ song, line, onPress }: { song: SongSummary; line: string | null; onPress: () => void }) {
  const c = useColors();
  const edited = editedLabel(song.updatedAt, new Date());
  const first = line ?? song.firstLine;
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      style={({ pressed }) => ({
        backgroundColor: pressed ? c.fill : c.surface,
        borderRadius: radius.md,
        borderWidth: 1,
        borderColor: c.border,
        paddingHorizontal: space.lg,
        paddingVertical: space.md + 2,
        gap: space.xs,
        transform: [{ scale: pressed ? 0.99 : 1 }],
      })}
    >
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm }}>
        <Text numberOfLines={1} style={{ flex: 1, color: c.ink, fontSize: size.heading, fontWeight: weight.semibold }}>
          {song.title}
        </Text>
        <StatusBadge status={song.status} />
      </View>
      {first ? (
        <Text numberOfLines={1} style={{ color: c.inkSoft, fontSize: size.body, fontStyle: 'italic' }}>
          {first}
        </Text>
      ) : null}
      {edited || song.takeCount > 0 || song.trackCount > 0 ? (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.md, marginTop: 2 }}>
          <Text numberOfLines={1} style={{ flex: 1, color: c.inkFaint, fontSize: size.small }}>
            {edited ?? ''}
          </Text>
          {song.takeCount > 0 ? <Count icon="waveform" fallback="∿" n={song.takeCount} label={plural(song.takeCount, 'take', 'takes')} /> : null}
          {song.trackCount > 0 ? <Count icon="square.stack.3d.up" fallback="≡" n={song.trackCount} label={plural(song.trackCount, 'track', 'tracks')} /> : null}
        </View>
      ) : null}
    </Pressable>
  );
}

/** A count with an icon for what's counted (takes, tracks); the label says it in words for VoiceOver. */
function Count({ icon, fallback, n, label }: { icon: SFSymbol; fallback: string; n: number; label: string }) {
  const c = useColors();
  return (
    <View accessible accessibilityLabel={label} style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
      <Icon name={icon} color={c.inkFaint} size={13} fallback={fallback} />
      <Text style={{ color: c.inkSoft, fontSize: size.small, fontWeight: weight.medium, ...tabular }}>{n}</Text>
    </View>
  );
}
