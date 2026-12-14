import { useIsFocused, useRouter } from 'expo-router';
import React, { useMemo, useState } from 'react';
import { FlatList, Pressable, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { failureText } from '../../core/failure';
import { filterByKind, isStale, searchSongs, sortSongs, type KindFilter } from '../../core/search';
import type { SongSort, SongStatus, SongSummary } from '../../core/types';
import { useApp } from '../../state/AppState';
import { useKeyCommands } from '../../state/keyCommands';
import { createSong } from '../../state/startSong';
import { useFilePlayer } from '../../state/useFilePlayer';
import { Body, Button, Empty, Icon, Pills, SearchField, tap } from '../kit';
import { InboxCard } from '../InboxCard';
import { skippedMessage, splitPicked } from '../../core/pickedAudio';
import { canPickAudioFiles, importToInbox, pickAudioFiles } from '../../state/pickAudio';
import { LatestSongCard } from '../LatestSongCard';
import { BigTitle, HeaderButton, HeaderMenu } from '../ScreenHeader';
import { initialOf, SongTile } from '../SongTile';
import { STATUS_PLURAL, StatusBadge } from '../StatusBadge';
import { radius, size, space, useColors, weight } from '../theme';

type Filter = 'all' | SongStatus;

const FILTERS: { value: Filter; label: string }[] = [
  { value: 'all', label: 'All' },
  { value: 'idea', label: STATUS_PLURAL.idea },
  { value: 'writing', label: STATUS_PLURAL.writing },
  { value: 'demo', label: STATUS_PLURAL.demo },
  { value: 'done', label: STATUS_PLURAL.done },
];

const KIND_FILTERS: { value: KindFilter; label: string }[] = [
  { value: 'all', label: 'All songs' },
  { value: 'original', label: 'Originals' },
  { value: 'cover', label: 'Covers' },
];

const SORT_LABEL: Record<SongSort, string> = { edited: 'Sort by last edited', title: 'Sort by title', status: 'Sort by status' };

function plural(n: number, one: string, many: string): string {
  return `${n} ${n === 1 ? one : many}`;
}

/**
 * Every song, in the order chosen (newest change first unless set otherwise), with the two ways to
 * start: a new song, or recording an idea. Ideas left alone for a month are offered again at the top.
 * The first song shown, when it has a take, is a large card in its color that plays that take.
 */
export function Songs() {
  const c = useColors();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { storage, songs, listed, unreadable, error, refresh, settings, updateSettings } = useApp();
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<Filter>('all');
  const [kind, setKind] = useState<KindFilter>('all');
  const [busy, setBusy] = useState(false);
  const [inboxKey, setInboxKey] = useState(0);
  const [failed, setFailed] = useState<string | null>(null);
  const [staleOnly, setStaleOnly] = useState(false);
  const focused = useIsFocused();
  const player = useFilePlayer(focused);

  const stale = useMemo(() => {
    const now = new Date();
    return new Set(songs.filter((s) => isStale(s, now)).map((s) => s.id));
  }, [songs]);
  // The Originals and Covers choice is offered once there's a cover; with none, it would only ever show everything.
  const anyCover = songs.some((s) => s.kind === 'cover');
  const kindShown = anyCover && !staleOnly ? kind : 'all';
  const shown = useMemo(
    () =>
      searchSongs(
        filterByKind(sortSongs(songs, settings.songSort), kindShown).filter((s) => (staleOnly ? stale.has(s.id) : filter === 'all' || s.status === filter)),
        query,
      ),
    [songs, settings.songSort, filter, kindShown, query, staleOnly, stale],
  );

  useKeyCommands(
    [
      { input: 'n', modifiers: ['command'], title: 'New song', run: () => void start() },
      { input: 'r', modifiers: ['command'], title: 'Record an idea', run: recordIdea },
    ],
    { active: focused && !!storage && !busy },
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
  // Audio files from Files (a GarageBand export, say) wait in "From other apps" until each is put in a song.
  async function importAudio() {
    if (!storage || busy) return;
    setBusy(true);
    setFailed(null);
    try {
      const picked = await pickAudioFiles();
      if (picked.length === 0) return;
      await importToInbox(storage, picked, new Date());
      setInboxKey((n) => n + 1);
      setFailed(skippedMessage(splitPicked(picked).skipped));
    } catch (e) {
      setFailed(failureText("Couldn't import the audio.", e));
    } finally {
      setBusy(false);
    }
  }

  function recordIdea() {
    router.push({ pathname: '/scraps', params: { record: String(Date.now()) } });
  }

  const open = (id: string) => router.push({ pathname: '/song/[id]', params: { id } });

  return (
    <View style={{ flex: 1 }}>
      <View style={{ paddingTop: insets.top + space.sm, paddingHorizontal: space.sm, flexDirection: 'row', justifyContent: 'flex-end', gap: space.xs, minHeight: 44 }}>
        <HeaderMenu
          label="Sort songs"
          icon="arrow.up.arrow.down"
          fallback="⇅"
          items={(Object.keys(SORT_LABEL) as SongSort[]).map((by) => ({ title: SORT_LABEL[by], disabled: settings.songSort === by, onPress: () => void updateSettings({ songSort: by }) }))}
        />
        <HeaderButton icon="music.note.list" label="Albums and setlists" onPress={() => router.push('/setlists')} fallback="☰" />
        <HeaderButton icon="tray.full" label="Scraps" onPress={() => router.push('/scraps')} fallback="▤" />
        <HeaderButton icon="ear" label="Ear training" onPress={() => router.push('/ear')} fallback="♫" />
        <HeaderButton icon="gearshape" label="Settings" onPress={() => router.push('/settings')} fallback="⚙" />
      </View>
      <FlatList
        data={shown}
        keyExtractor={(m) => m.song.id}
        keyboardDismissMode="on-drag"
        contentContainerStyle={{ paddingHorizontal: space.lg, paddingBottom: 120 + insets.bottom, gap: space.sm, maxWidth: 760, width: '100%', alignSelf: 'center' }}
        ListHeaderComponent={
          <View style={{ gap: space.md, paddingTop: space.xs, paddingBottom: space.sm }}>
            <BigTitle large>Songs</BigTitle>
            <SearchField value={query} onChangeText={setQuery} placeholder="Search titles and lyrics" label="Search songs" />
            {songs.length > 0 && !staleOnly ? <Pills options={FILTERS} value={filter} onChange={setFilter} /> : null}
            {anyCover && !staleOnly ? <Pills options={KIND_FILTERS} value={kind} onChange={setKind} /> : null}
            {stale.size > 0 || staleOnly ? <StaleCard count={stale.size} showing={staleOnly} onPress={() => setStaleOnly(!staleOnly)} /> : null}
            {error || failed || player.message ? <Body style={{ color: c.danger }}>{error ?? failed ?? player.message}</Body> : null}
            <InboxCard reloadKey={inboxKey} />
            {unreadable > 0 ? (
              <Body soft>{plural(unreadable, 'song is', 'songs are')} still downloading from iCloud, or couldn't be read.</Body>
            ) : null}
          </View>
        }
        ListEmptyComponent={
          // Not read yet (iCloud can take a moment at launch), or couldn't be, which is said above: neither is "no songs".
          !listed || error ? undefined : songs.length === 0 ? (
            <Empty icon="music.note" fallback="♪" title="No songs yet" body="Start a song with New song. Each song keeps its words and recordings together. Record an idea saves a quick recording to Scraps." />
          ) : (
            <Empty icon="magnifyingglass" fallback="⌕" title="No songs match" body={query.trim() ? 'Try other words, or show all songs.' : 'Choose All to see every song.'} />
          )
        }
        renderItem={({ item, index }) =>
          index === 0 && item.song.latestTake ? (
            <LatestSongCard
              song={item.song}
              line={item.line}
              storage={storage}
              playing={player.playingKey === item.song.id}
              position={player.position}
              onPlay={(path, duration) => void player.play(item.song.id, path, duration)}
              onStop={() => void player.stop()}
              onPress={() => open(item.song.id)}
            />
          ) : (
            <SongRow song={item.song} line={item.line} first={index === 0} onPress={() => open(item.song.id)} />
          )
        }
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
        }}
      >
        <View style={{ flexDirection: 'row', gap: space.md, maxWidth: 760, width: '100%', alignSelf: 'center' }}>
          <BarButton title="New song" icon="square.and.pencil" fallback="✎" onPress={() => void start()} disabled={!storage || busy} style={{ flex: 1 }} />
          {canPickAudioFiles && storage?.inboxRoot ? <BarButton title="Import audio" onPress={() => void importAudio()} disabled={busy} style={{ flex: 1 }} /> : null}
          <BarButton title="Record an idea" record onPress={recordIdea} disabled={!storage} style={{ flex: 1.3 }} />
        </View>
      </View>
    </View>
  );
}

/**
 * The two ways to start, at the bottom of the list: New song outlined in ink, and Record an idea filled
 * in ink with a red dot, so the two read as a pair and recording stands out.
 */
function BarButton({ title, icon, fallback, record, onPress, disabled, style }: { title: string; icon?: 'square.and.pencil'; fallback?: string; record?: boolean; onPress: () => void; disabled?: boolean; style?: { flex: number } }) {
  const c = useColors();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={title}
      disabled={disabled}
      onPress={() => {
        tap();
        onPress();
      }}
      style={({ pressed }) => [
        {
          minHeight: 52,
          borderRadius: radius.pill,
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'center',
          gap: space.sm,
          backgroundColor: record ? c.ink : c.bg,
          borderWidth: record ? 0 : 2,
          borderColor: c.ink,
          opacity: disabled ? 0.4 : pressed ? 0.75 : 1,
          transform: [{ scale: pressed && !disabled ? 0.97 : 1 }],
        },
        style,
      ]}
    >
      {record ? <View style={{ width: 12, height: 12, borderRadius: 6, backgroundColor: c.record }} /> : icon ? <Icon name={icon} color={c.ink} size={18} fallback={fallback} /> : null}
      <Text style={{ color: record ? c.bg : c.ink, fontSize: size.body, fontWeight: weight.semibold }}>{title}</Text>
    </Pressable>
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

/** One song: its tile in its color, its title, the first lyric line (or the line that matched the search), and where it's at. */
function SongRow({ song, line, first, onPress }: { song: SongSummary; line: string | null; first: boolean; onPress: () => void }) {
  const c = useColors();
  const shown = line ?? song.firstLine;
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      style={({ pressed }) => ({
        flexDirection: 'row',
        alignItems: 'center',
        gap: space.md,
        paddingVertical: space.sm + 2,
        paddingHorizontal: space.xs,
        borderTopWidth: first ? 0 : 1,
        borderTopColor: c.border,
        borderRadius: pressed ? radius.md : 0,
        backgroundColor: pressed ? c.fill : 'transparent',
      })}
    >
      <SongTile color={song.color} text={initialOf(song.title)} />
      <View style={{ flex: 1, gap: 1 }}>
        <Text numberOfLines={1} style={{ color: c.ink, fontSize: size.body + 1, fontWeight: weight.bold }}>
          {song.title}
        </Text>
        {song.artist ? (
          <Text numberOfLines={1} style={{ color: c.inkSoft, fontSize: size.small + 1, fontWeight: weight.medium }}>
            {song.artist}
          </Text>
        ) : null}
        {shown ? (
          <Text numberOfLines={1} style={{ color: c.inkSoft, fontSize: size.small + 1 }}>
            {shown}
          </Text>
        ) : null}
      </View>
      <StatusBadge status={song.status} />
    </Pressable>
  );
}
