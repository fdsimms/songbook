import { useIsFocused, useLocalSearchParams, useRouter } from 'expo-router';
import { COLUMN } from '../../core/layout';
import React, { createContext, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { Alert, FlatList, Keyboard, Platform, Pressable, StyleSheet, Text, TextInput, View, type ViewProps } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { relativeDay } from '../../core/dates';
import { failureText } from '../../core/failure';
import { lyricPreview, UNTITLED } from '../../core/song';
import { filterByKind, searchSongs, sortSongs, type KindFilter } from '../../core/search';
import type { SongSort, SongStatus, SongSummary } from '../../core/types';
import { useApp } from '../../state/AppState';
import { useKeyCommands } from '../../state/keyCommands';
import { useFirstRunWalkthrough } from '../../state/useWalkthrough';
import { stopCarried } from '../../state/carried';
import { createSong } from '../../state/startSong';
import { recordIdeaHref } from '../../state/appCommands';
import { usePullToSearch } from './PullToSearch';
import { useFilePlayer, type FileToPlay } from '../../state/useFilePlayer';
import type { Storage } from '../../state/storage';
import { Body, Button, Empty, Icon, Label, Pills, SearchField, tap } from '../kit';
import { SpotlightHits, useSpotlightHits, type Act } from '../Spotlight';
import { INLINE_LIMIT } from '../../core/spotlight';
import { useRememberSearch } from '../../state/spotlight';
import { FilterMenu } from '../FilterMenu';
import { InboxCard } from '../InboxCard';
import { MatchText } from '../MatchText';
import { PaintList, SelectBar, SelectionDot, SwipeToSelect, useRowSelection } from '../RowSelection';
import { skippedMessage, splitPicked } from '../../core/pickedAudio';
import { canPickAudioFiles, importToInbox, pickAudioFiles } from '../../state/pickAudio';
import { LATEST_RADIUS, LatestSongCard } from '../LatestSongCard';
import { ActivityToast } from '../ActivityBar';
import { SIDEBAR_W } from '../Sidebar';
import { NowPlayingBar } from '../NowPlayingBar';
import { runningJobs, unreadCount } from '../../core/jobs';
import { useJobs } from '../../state/jobs';
import { songSource, useNowPlaying } from '../../state/nowPlaying';
import { BigTitle, HeaderButton, HeaderMenu } from '../ScreenHeader';
import { initialOf, SongTile } from '../SongTile';
import { CoverBadge, STATUS_PLURAL, StatusBadge } from '../StatusBadge';
import { radius, size, space, useColors, useContentMax, useRoomy, useWideScale, weight } from '../theme';
import { useHover } from '../useHover';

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
  { value: 'instrumental', label: 'Instrumentals' },
];

const SORT_LABEL: Record<SongSort, string> = { edited: 'Sort by last edited', title: 'Sort by title', status: 'Sort by status' };

/** The phone's Stage menu: All reads "All stages" on its button, beside "All songs". */
const STAGE_MENU = FILTERS.map((o) => (o.value === 'all' ? { ...o, label: 'All stages' } : o));

/** The phone's Sort menu: the button reads the short name, the menu the whole line. */
const SORT_SHORT: Record<SongSort, string> = { edited: 'Last edited', title: 'Title', status: 'Status' };
const SORT_MENU = (Object.keys(SORT_LABEL) as SongSort[]).map((by) => ({ value: by, label: SORT_SHORT[by], menu: SORT_LABEL[by] }));

function plural(n: number, one: string, many: string): string {
  return `${n} ${n === 1 ? one : many}`;
}

/** What a song plays as (`useFilePlayer`'s source key): its mix, or its latest take while no track has a clip; null when it has neither. */
function playKeyOf(song: SongSummary): string | null {
  if (song.mix) return `mix:${song.id}`;
  return song.latestTake ? `latest:${song.id}:${song.latestTake.file}` : null;
}

/** What the play button of a song's row or card plays, for `useFilePlayer`: the mix, or the latest take while there is no mix. */
function playFileOf(song: SongSummary, storage: Storage): FileToPlay | null {
  const key = playKeyOf(song);
  if (!key) return null;
  const source = { ...songSource(song), key };
  if (song.mix) return { source, path: '', duration: song.mix.length, label: 'Whole song', mixOf: song.id };
  const take = song.latestTake!;
  return { source, path: storage.library.path(song.id, take.file), duration: take.duration, label: 'Latest take', db: take.db };
}

/**
 * Every song, in the order chosen (newest change first unless set otherwise), with the two ways to
 * start: a new song, or recording an idea. Ideas left alone for a month are offered again at the top.
 * The first song shown, when it has a take, is a large card in its color that plays that take; every other
 * song with a take has a play button in its row.
 */
export function Songs() {
  const c = useColors();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { storage, songs, listed, unreadable, error, refresh, settings, updateSettings } = useApp();
  const [query, setQuery] = useState('');
  // "Show all" in the search sheet brings its search here (src/ui/Spotlight.tsx).
  const { q } = useLocalSearchParams<{ q?: string }>();
  useEffect(() => {
    if (q !== undefined) setQuery(q);
  }, [q]);
  const searchField = useRef<React.ComponentRef<typeof TextInput>>(null);
  // The field is Spotlight: settings, screens, scraps, setlists and albums that match sit above the songs.
  const spot = useSpotlightHits(query, INLINE_LIMIT);
  const remember = useRememberSearch();
  const [filter, setFilter] = useState<Filter>('all');
  const [kind, setKind] = useState<KindFilter>('all');
  const [busy, setBusy] = useState(false);
  const [inboxKey, setInboxKey] = useState(0);
  const [failed, setFailed] = useState<string | null>(null);
  const focused = useIsFocused();
  useFirstRunWalkthrough(focused);
  // A song still playing from its closed screen has its bar above the two buttons.
  const now = useNowPlaying();
  const carried = !!now?.carried;
  const jobs = useJobs();
  const working = runningJobs(jobs).length > 0;
  const [barHeight, setBarHeight] = useState(0);
  // An iPad or a Mac window: the sections are in the sidebar, the two ways to start are in a toolbar at the top,
  // and the songs are a table with a column for each fact, under the newest song's card.
  const roomy = useRoomy();
  const listWidth = useContentMax(roomy ? 1040 : COLUMN.list);
  const barWidth = useContentMax(COLUMN.list);

  // The choice is offered once there's a cover or an instrumental; with neither, it would only ever show everything.
  // Covers and Instrumentals are listed only while there's one, and a choice with none left falls back to All songs.
  const anyCover = songs.some((s) => s.kind === 'cover');
  const anyInstrumental = songs.some((s) => s.instrumental);
  const kindOptions = KIND_FILTERS.filter((o) => (o.value === 'cover' ? anyCover : o.value === 'instrumental' ? anyInstrumental : true));
  const kindOffered = anyCover || anyInstrumental;
  const kindShown = kindOffered && kindOptions.some((o) => o.value === kind) ? kind : 'all';
  const shown = useMemo(
    () =>
      searchSongs(
        filterByKind(sortSongs(songs, settings.songSort), kindShown).filter((s) => filter === 'all' || s.status === filter),
        query,
      ),
    [songs, settings.songSort, filter, kindShown, query],
  );
  // A song's mix (its latest take while it has no tracks), played from its card (the newest song) or its
  // row's play button; the one that was playing is taken back when this screen is shown again.
  const first = shown[0]?.song;
  const firstKey = first ? playKeyOf(first) : null;
  const player = useFilePlayer(focused, (key) => songs.some((s) => playKeyOf(s) === key));
  // Roomy, the newest song's card sits above the table, and the table starts with the song after it.
  const featured = roomy && !!firstKey;
  const rest = featured ? shown.slice(1) : shown;

  // Picking songs to delete together (RowSelection.tsx). Only songs in the list count, so one a search took out of it is never deleted unseen.
  const selection = useRowSelection();
  const { selecting, stop: stopSelecting } = selection;
  const picked = shown.filter((s) => selection.ids.has(s.song.id)).map((s) => s.song);
  const scrolled = useRef(0);
  // Pulling the list down past its top puts the cursor in the search (src/core/pullDown.ts).
  const pull = usePullToSearch({ enabled: !selecting, onSearch: () => searchField.current?.focus() });
  // For the table's Edited column; read each render, so it moves on with the day when the list is shown again.
  const today = new Date();
  useEffect(() => {
    if (selecting && shown.length === 0) stopSelecting();
  }, [selecting, shown.length, stopSelecting]);

  function startSelecting(song: SongSummary) {
    Keyboard.dismiss();
    selection.start(song.id);
  }

  useKeyCommands(
    [
      { input: 'n', modifiers: ['command'], title: 'New song', run: () => void start() },
      { input: 'r', modifiers: ['command'], title: 'Record an idea', run: recordIdea },
    ],
    { active: focused && !!storage && !busy },
  );
  // Command-K opens the search sheet everywhere else; here, the list's own field is the search.
  useKeyCommands([{ input: 'k', modifiers: ['command'], title: 'Search', run: () => searchField.current?.focus() }], { active: focused });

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
    router.push(recordIdeaHref());
  }

  async function removeAll(list: SongSummary[]) {
    if (!storage) return;
    stopSelecting();
    setFailed(null);
    // A song's take playing from here, or its screen playing on, would go on playing from a folder that has moved.
    const ids = new Set(list.map((s) => s.id));
    const held = player.playingKey ?? player.pausedKey;
    if (held && list.some((s) => held === playKeyOf(s))) await player.stop();
    if (now?.carried && [...ids].some((id) => now.key === `song:${id}`)) await stopCarried();
    let failedCount = 0;
    let last: unknown = null;
    for (const song of list) {
      try {
        await storage.library.deleteSong(song.id);
      } catch (e) {
        failedCount += 1;
        last = e;
      }
    }
    await refresh();
    if (failedCount > 0) setFailed(failureText(failedCount === 1 ? "Couldn't delete a song." : `Couldn't delete ${failedCount} songs.`, last));
  }

  function deletePicked() {
    const list = picked;
    if (list.length === 0) return;
    if (Platform.OS === 'web') return void removeAll(list);
    Alert.alert(
      list.length === 1 ? `Delete "${list[0].title.trim() || UNTITLED}"?` : `Delete ${list.length} songs?`,
      `${list.length === 1 ? 'It moves' : 'They move'} to Recently Deleted in Settings, where you can bring ${list.length === 1 ? 'it' : 'them'} back.`,
      [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Delete', style: 'destructive', onPress: () => void removeAll(list) },
      ],
    );
  }

  const open = (id: string) => {
    if (query.trim()) remember(query);
    router.push({ pathname: '/song/[id]', params: { id } });
  };
  const openHit = (a: Act) => {
    if ('query' in a) return setQuery(a.query);
    remember(query);
    Keyboard.dismiss();
    if ('href' in a) router.push(a.href);
    else a.run();
  };

  function latestCard(item: (typeof shown)[number]) {
    return (
      <LatestSongCard
        song={item.song}
        line={item.line}
        query={query}
        storage={storage}
        playing={player.playingKey !== null && player.playingKey === playKeyOf(item.song)}
        paused={player.pausedKey !== null && player.pausedKey === playKeyOf(item.song)}
        position={player.position}
        onPlay={() => {
          const file = storage && playFileOf(item.song, storage);
          if (file) void player.play(file);
        }}
        onPause={() => void player.pause()}
        onSeek={player.seek}
        onPress={() => (selecting ? selection.toggle(item.song.id) : open(item.song.id))}
        selecting={selecting}
        picked={selection.ids.has(item.song.id)}
        onStartSelecting={() => startSelecting(item.song)}
        // The card above the table has no swipe, so a long press starts picking there.
        onLongPress={roomy ? () => startSelecting(item.song) : undefined}
      />
    );
  }

  return (
    <View style={{ flex: 1 }}>
      {roomy ? (
        // A roomy window: the sections are in the sidebar (src/ui/Sidebar.tsx), so the top is a toolbar with the title, Sort and the two ways to start.
        <View style={{ paddingTop: insets.top + space.md, paddingBottom: space.sm, paddingHorizontal: space.lg, flexDirection: 'row', alignItems: 'center', gap: space.sm, maxWidth: listWidth, width: '100%', alignSelf: 'center' }}>
          <View style={{ flex: 1 }}>
            <BigTitle>Songs</BigTitle>
          </View>
          <HeaderMenu
            label="Sort songs"
            text="Sort"
            icon="arrow.up.arrow.down"
            fallback="⇅"
            items={(Object.keys(SORT_LABEL) as SongSort[]).map((by) => ({ title: SORT_LABEL[by], disabled: settings.songSort === by, onPress: () => void updateSettings({ songSort: by }) }))}
          />
          {canPickAudioFiles && storage?.inboxRoot ? <BarButton compact title="Import audio" onPress={() => void importAudio()} disabled={busy} /> : null}
          <BarButton compact title="New song" icon="square.and.pencil" fallback="✎" onPress={() => void start()} disabled={!storage || busy} />
          <BarButton compact title="Record an idea" record onPress={recordIdea} disabled={!storage} />
        </View>
      ) : (
      // A phone: the title beside the round buttons, level with them. Sort is with the filters, under the search.
      <View style={{ paddingTop: insets.top + space.sm, paddingHorizontal: space.sm, paddingBottom: space.sm, flexDirection: 'row', alignItems: 'flex-start', gap: space.xs + 2, minHeight: 44 }}>
        <View style={{ flex: 1, minHeight: 40, justifyContent: 'center', paddingLeft: space.lg - space.sm }}>
          <BigTitle fit>Songs</BigTitle>
        </View>
        {jobs.length > 0 ? <HeaderButton icon="bell" label="Activity" caption="Activity" badge={unreadCount(jobs)} onPress={() => router.push('/activity')} fallback="🔔" /> : null}
        <HeaderButton icon="music.note.list" label="Albums and setlists" caption="Albums" onPress={() => router.push('/setlists')} fallback="☰" />
        <HeaderButton icon="tray.full" label="Scraps" caption="Scraps" onPress={() => router.push('/scraps')} fallback="▤" />
        <HeaderButton icon="ear" label="Ear training" caption="Ear" onPress={() => router.push('/ear')} fallback="♫" />
        <HeaderButton icon="gearshape" label="Settings" caption="Settings" onPress={() => router.push('/settings')} fallback="⚙" />
      </View>
      )}
      <PaintList enabled={selecting} picked={selection.ids} setPicked={selection.set} onPainting={selection.setPainting} offset={() => scrolled.current} style={{ flex: 1 }}>
        {(rowLayout) => (
          <RowLayout.Provider value={rowLayout}>
            {pull.overlay}
            <FlatList
              key={roomy ? 'table' : 'list'}
              data={rest}
              keyExtractor={(m) => m.song.id}
              keyboardDismissMode="on-drag"
              scrollEnabled={!selection.painting}
              scrollEventThrottle={16}
              onScroll={(e) => {
                scrolled.current = e.nativeEvent.contentOffset.y;
                pull.onScroll(e);
              }}
              onScrollBeginDrag={pull.onScrollBeginDrag}
              onScrollEndDrag={pull.onScrollEndDrag}
              CellRendererComponent={SongCell}
              // Roomy, the two ways to start are in the toolbar, so only the bars playing and working sit below the list.
              contentContainerStyle={{ paddingHorizontal: space.lg, paddingBottom: (roomy ? space.xl : 120) + (carried ? 72 : 0) + insets.bottom, gap: roomy ? 0 : space.sm, maxWidth: listWidth, width: '100%', alignSelf: 'center' }}
              ListHeaderComponent={
                <View style={{ gap: space.md, paddingTop: space.xs, paddingBottom: roomy ? 0 : space.sm }}>
                  <SearchField inputRef={searchField} value={query} onChangeText={setQuery} placeholder="Search songs, scraps and settings" label="Search" />
                  {roomy ? (
                    <>
                      {songs.length > 0 ? <Pills options={FILTERS} value={filter} onChange={setFilter} /> : null}
                      {kindOffered ? <Pills options={kindOptions} value={kindShown} onChange={setKind} /> : null}
                    </>
                  ) : songs.length > 0 ? (
                    // A phone: one row of menus, each reading what's picked, where the pills took three lines.
                    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.xs + 2 }}>
                      <FilterMenu label="Stage" menuLabel="Show" options={STAGE_MENU} value={filter} onChange={setFilter} on={filter !== 'all'} />
                      {kindOffered ? <FilterMenu label="Kind" menuLabel="Show" options={kindOptions} value={kindShown} onChange={setKind} on={kindShown !== 'all'} /> : null}
                      <FilterMenu label="Sort" options={SORT_MENU} value={settings.songSort} onChange={(by) => void updateSettings({ songSort: by })} icon="arrow.up.arrow.down" fallback="⇅" />
                    </View>
                  ) : null}
                  {spot.hits.length > 0 ? (
                    <View style={{ gap: space.md, marginHorizontal: -space.sm }}>
                      <SpotlightHits hits={spot.hits} act={spot.act} onGo={openHit} />
                      {shown.length > 0 ? <Label style={{ fontSize: size.tiny, paddingHorizontal: space.sm }}>Songs</Label> : null}
                    </View>
                  ) : null}
                  {error || failed || player.message ? <Body style={{ color: c.danger }}>{error ?? failed ?? player.message}</Body> : null}
                  <InboxCard reloadKey={inboxKey} />
                  {unreadable > 0 ? (
                    <Body soft>{plural(unreadable, 'song is', 'songs are')} still downloading from iCloud, or couldn't be read.</Body>
                  ) : null}
                  {featured ? latestCard(shown[0]) : null}
                  {roomy && rest.length > 0 ? <TableHeader sort={settings.songSort} onSort={(by) => void updateSettings({ songSort: by })} /> : null}
                </View>
              }
              ListEmptyComponent={
                // Not read yet (iCloud can take a moment at launch), or couldn't be, which is said above: neither is "no songs". Nor is a table whose only song is the card above it.
                !listed || error || featured ? undefined : songs.length === 0 ? (
                  <Empty icon="music.note" fallback="♪" title="No songs yet" body="Start a song with New song. Each song keeps its words and recordings together. Record an idea saves a quick recording to Scraps." />
                ) : (
                  <Empty icon="magnifyingglass" fallback="⌕" title="No songs match" body={query.trim() ? 'Try other words, or show all songs.' : 'Choose All to see every song.'} />
                )
              }
              renderItem={({ item, index }) => {
                const song = item.song;
                const latest = !roomy && index === 0 && !!playKeyOf(song);
                const body = latest ? (
                  latestCard(item)
                ) : (
                  <SongRow
                    song={song}
                    line={item.line}
                    query={query}
                    first={index === 0}
                    table={roomy}
                    now={today}
                    playable={!!storage && player.available}
                    playing={player.playingKey !== null && player.playingKey === playKeyOf(song)}
                    onPlay={() => {
                      const file = storage && playFileOf(song, storage);
                      if (file) void player.play(file);
                    }}
                    onPause={() => void player.pause()}
                    onPress={() => open(song.id)}
                    selecting={selecting}
                    picked={selection.ids.has(song.id)}
                    onPick={() => selection.toggle(song.id)}
                    onStartSelecting={() => startSelecting(song)}
                  />
                );
                // Stays mounted while selecting (the gesture is only switched off), so starting it doesn't remount the row.
                return (
                  <SwipeToSelect enabled={!selecting} background={c.bg} radius={latest ? LATEST_RADIUS : undefined} onSelect={() => startSelecting(song)}>
                    {body}
                  </SwipeToSelect>
                );
              }}
            />
          </RowLayout.Provider>
        )}
      </PaintList>
      {selecting ? (
        <View style={{ position: 'absolute', left: 0, right: 0, bottom: 0 }}>
          <SelectBar
            noun="songs"
            count={picked.length}
            total={shown.length}
            bottom={insets.bottom}
            onAll={() => selection.all(shown.map((s) => s.song.id))}
            onNone={selection.none}
            onCancel={stopSelecting}
            onDelete={deletePicked}
          />
        </View>
      ) : (
      <View
        onLayout={(e) => setBarHeight(e.nativeEvent.layout.height)}
        style={{
          position: 'absolute',
          left: 0,
          right: 0,
          bottom: 0,
          paddingHorizontal: space.lg,
          paddingTop: space.md,
          paddingBottom: Math.max(insets.bottom, space.md),
          backgroundColor: c.bg,
          gap: space.md,
        }}
      >
        {carried ? (
          <View style={{ maxWidth: barWidth, width: '100%', alignSelf: 'center', gap: space.sm }}>
            <NowPlayingBar />
          </View>
        ) : null}
        {roomy ? null : (
          <View style={{ flexDirection: 'row', gap: space.sm, maxWidth: barWidth, width: '100%', alignSelf: 'center' }}>
            <BarButton title="New song" icon="square.and.pencil" fallback="✎" onPress={() => void start()} disabled={!storage || busy} style={{ flex: 1 }} />
            {canPickAudioFiles && storage?.inboxRoot ? <BarButton title="Import audio" onPress={() => void importAudio()} disabled={busy} style={{ flex: 1 }} /> : null}
            <BarButton title="Record an idea" record onPress={recordIdea} disabled={!storage} style={{ flex: 1.3 }} />
          </View>
        )}
      </View>
      )}
      {working ? <ActivityToast left={roomy ? SIDEBAR_W : 0} bottom={barHeight + space.md} /> : null}
    </View>
  );
}

/** Tells the list where each row is, for painting a run of them (PaintList). Rows' places are read from their cells. */
const RowLayout = createContext<(id: string) => (e: { nativeEvent: { layout: { y: number; height: number } } }) => void>(() => () => undefined);

/** A list cell that reports its place in the list's content to `RowLayout`. Defined once: a new component type per render would remount every row. */
function SongCell({ item, onLayout, style, children }: ViewProps & { item: { song: SongSummary } }) {
  const rowLayout = useContext(RowLayout);
  return (
    <View
      style={style}
      onLayout={(e) => {
        onLayout?.(e);
        rowLayout(item.song.id)(e);
      }}
    >
      {children}
    </View>
  );
}

/**
 * The two ways to start, at the bottom of the list: New song outlined in ink, and Record an idea filled
 * in ink with a red dot, so the two read as a pair and recording stands out. `compact` is their size in a
 * roomy window's toolbar, beside the title.
 */
function BarButton({ title, icon, fallback, record, compact, onPress, disabled, style }: { title: string; icon?: 'square.and.pencil'; fallback?: string; record?: boolean; compact?: boolean; onPress: () => void; disabled?: boolean; style?: { flex: number } }) {
  const c = useColors();
  const wide = useWideScale();
  const hover = useHover();
  return (
    <Pressable
      {...hover.props}
      accessibilityRole="button"
      accessibilityLabel={title}
      disabled={disabled}
      onPress={() => {
        tap();
        onPress();
      }}
      style={({ pressed }) => [
        {
          // Compact, the same height and shape as the Sort button beside it (ScreenHeader's LabeledButton).
          minHeight: Math.round((compact ? 40 : 52) * wide),
          borderRadius: compact ? radius.pill : radius.lg,
          paddingHorizontal: space.md,
          paddingVertical: compact ? space.xs : space.md,
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'center',
          gap: space.sm - 2,
          backgroundColor: record ? c.ink : hover.hovered && !disabled ? c.hoverWash : c.bg,
          cursor: 'pointer',
          borderWidth: record ? 0 : compact ? 1 : 2,
          borderColor: c.ink,
          opacity: disabled ? 0.4 : pressed ? 0.75 : hover.hovered && record ? 0.88 : 1,
          transform: [{ scale: pressed && !disabled ? 0.97 : 1 }],
        },
        style,
      ]}
    >
      {/* The label is mostly lowercase, so its visual middle is the middle of the x-height, which sits below the line box's center; the marginTop lowers the dot to match. */}
      {record ? <View style={{ width: 10, height: 10, borderRadius: 5, marginTop: 2, backgroundColor: c.record }} /> : icon ? <Icon name={icon} color={c.ink} size={16} fallback={fallback} /> : null}
      <Text numberOfLines={1} adjustsFontSizeToFit style={{ flexShrink: 1, color: record ? c.bg : c.ink, fontSize: size.small, fontWeight: weight.semibold }}>{title}</Text>
    </Pressable>
  );
}

/** One song: its tile in its color, its title, the start of its lyrics (or the line that matched the search), and where it's at. */
function SongRow({
  song,
  line,
  query,
  first,
  table,
  now,
  playable,
  playing,
  onPlay,
  onPause,
  onPress,
  selecting,
  picked,
  onPick,
  onStartSelecting,
}: {
  song: SongSummary;
  line: string | null;
  /** What was searched, for bolding its words in the lyric line. */
  query: string;
  first: boolean;
  /** A row of the roomy window's table, with a column for its stage, takes, tracks and when it was edited. */
  table: boolean;
  /** For the table's Edited column. */
  now: Date;
  /** Whether a take can be played from here (a take to play, and somewhere to play it). */
  playable: boolean;
  playing: boolean;
  onPlay: () => void;
  onPause: () => void;
  onPress: () => void;
  /** Picking songs to delete together: the dot replaces the badges and the play button, and a tap picks instead of opening. */
  selecting: boolean;
  picked: boolean;
  onPick: () => void;
  onStartSelecting: () => void;
}) {
  const c = useColors();
  // A line found by the search is quoted like the start of the lyrics, with the searched words in bold.
  const shown = line !== null ? `"${line}"` : lyricPreview(song.lyricLines);
  const hover = useHover();
  return (
    <Pressable
      {...hover.props}
      onPress={selecting ? onPick : onPress}
      // A Mac has no swipe to start picking, so the table starts it with a long press too.
      onLongPress={table && !selecting ? onStartSelecting : undefined}
      accessibilityRole={selecting ? 'checkbox' : 'button'}
      accessibilityState={selecting ? { checked: picked } : undefined}
      // The swipe has no equivalent for VoiceOver, so the same thing is an action on the song.
      accessibilityActions={selecting ? undefined : [{ name: 'select', label: 'Select to delete' }]}
      onAccessibilityAction={(e) => e.nativeEvent.actionName === 'select' && onStartSelecting()}
      style={({ pressed }) => ({
        flexDirection: 'row',
        alignItems: 'center',
        gap: space.md,
        paddingVertical: table ? space.sm : space.sm + 2,
        paddingHorizontal: table ? space.sm : space.xs,
        borderTopWidth: first ? 0 : table ? StyleSheet.hairlineWidth : 1,
        borderTopColor: c.border,
        borderRadius: pressed || hover.hovered ? radius.md : 0,
        backgroundColor: pressed || (table && picked) ? c.fill : hover.hovered ? c.hoverWash : 'transparent',
        cursor: 'pointer',
      })}
    >
      <SongTile color={song.color} text={initialOf(song.title)} side={table ? 36 : 48} />
      <View style={{ flex: 1, gap: 1 }}>
        <Text numberOfLines={1} style={{ color: c.ink, fontSize: size.body + 1, fontWeight: weight.bold }}>
          {song.title}
        </Text>
        {song.artist ? (
          <Text numberOfLines={1} style={{ color: c.inkSoft, fontSize: size.small + 1, fontWeight: weight.medium }}>
            {song.artist}
          </Text>
        ) : null}
        {song.instrumental ? (
          <Text numberOfLines={1} style={{ color: c.inkSoft, fontSize: size.small + 1, fontWeight: weight.medium }}>
            Instrumental
          </Text>
        ) : null}
        {shown ? (
          <Text numberOfLines={table ? 1 : 2} style={{ color: c.inkSoft, fontSize: size.small + 1 }}>
            <MatchText text={shown} query={query} />
          </Text>
        ) : null}
      </View>
      {table ? (
        <>
          <View style={{ width: TABLE_COLUMN.stage, alignItems: 'flex-start', gap: space.xs }}>
            <StatusBadge status={song.status} />
            {song.kind === 'cover' ? <CoverBadge /> : null}
          </View>
          <TableCell width={TABLE_COLUMN.count}>{String(song.takeCount)}</TableCell>
          <TableCell width={TABLE_COLUMN.count}>{String(song.trackCount)}</TableCell>
          <TableCell width={TABLE_COLUMN.edited}>{capitalized(relativeDay(song.updatedAt, now) ?? '')}</TableCell>
        </>
      ) : null}
      {table ? (
        // The table keeps the play button's place, so its columns line up whether a song has something to play or not.
        <View style={{ width: 36, alignItems: 'center' }}>{selecting ? <SelectionDot picked={picked} /> : playKeyOf(song) && playable ? <PlayButton song={song} playing={playing} onPlay={onPlay} onPause={onPause} /> : null}</View>
      ) : null}
      {!table && !selecting && playKeyOf(song) && playable ? <PlayButton song={song} playing={playing} onPlay={onPlay} onPause={onPause} /> : null}
      {table ? null : selecting ? (
        <View style={{ width: 40, height: 40, alignItems: 'center', justifyContent: 'center' }}>
          <SelectionDot picked={picked} />
        </View>
      ) : (
        <View style={{ alignItems: 'flex-end', gap: space.xs }}>
          <StatusBadge status={song.status} />
          {song.kind === 'cover' ? <CoverBadge /> : null}
        </View>
      )}
    </Pressable>
  );
}

/** A song's play button on the song list: its mix, or its latest take while it has no mix. */
function PlayButton({ song, playing, onPlay, onPause }: { song: SongSummary; playing: boolean; onPlay: () => void; onPause: () => void }) {
  const c = useColors();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={playing ? `Pause ${song.title}` : `Play ${song.title}`}
      hitSlop={6}
      onPress={() => {
        tap();
        if (playing) onPause();
        else onPlay();
      }}
      style={({ pressed }) => ({ width: 36, height: 36, borderRadius: 18, backgroundColor: playing ? c.ink : c.fill, alignItems: 'center', justifyContent: 'center', opacity: pressed ? 0.7 : 1 })}
    >
      <Icon name={playing ? 'pause.fill' : 'play.fill'} color={playing ? c.bg : c.ink} size={14} fallback={playing ? '❚❚' : '▶'} />
    </Pressable>
  );
}

/** The widths of the roomy table's columns after the title, shared by its header and its rows so they line up. */
const TABLE_COLUMN = { stage: 112, count: 56, edited: 150 };

function capitalized(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/** A number or a date in one of the table's columns. */
function TableCell({ width, children }: { width: number; children: string }) {
  const c = useColors();
  return (
    <Text numberOfLines={1} style={{ width, color: c.inkSoft, fontSize: size.small + 1, fontVariant: ['tabular-nums'] }}>
      {children}
    </Text>
  );
}

/**
 * The roomy table's column names. Title, Stage and Edited sort the songs by that column (the same choice as
 * the Sort menu); the one sorting now is in ink with a chevron. Takes and Tracks can't be sorted by.
 */
function TableHeader({ sort, onSort }: { sort: SongSort; onSort: (by: SongSort) => void }) {
  const c = useColors();
  const column = (title: string, width: number | null, by: SongSort | null) => {
    const on = by !== null && sort === by;
    const label = (
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
        <Text numberOfLines={1} style={{ color: on ? c.ink : c.inkSoft, fontSize: size.small, fontWeight: weight.semibold }}>
          {title}
        </Text>
        {on ? <Icon name="chevron.down" color={c.ink} size={10} fallback="▾" /> : null}
      </View>
    );
    const style = width === null ? { flex: 1 } : { width };
    if (by === null) return <View style={style}>{label}</View>;
    return (
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={SORT_LABEL[by]}
        accessibilityState={{ selected: on }}
        onPress={() => {
          if (on) return;
          tap();
          onSort(by);
        }}
        style={({ pressed }) => [style, { opacity: pressed ? 0.6 : 1 }]}
      >
        {label}
      </Pressable>
    );
  };
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.md, paddingHorizontal: space.sm, paddingVertical: space.xs + 2, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: c.border }}>
      {/* Over the tile and the title together, which the rows lay out as a 36-wide tile then the title. */}
      {column('Title', null, 'title')}
      {column('Stage', TABLE_COLUMN.stage, 'status')}
      {column('Takes', TABLE_COLUMN.count, null)}
      {column('Tracks', TABLE_COLUMN.count, null)}
      {column('Edited', TABLE_COLUMN.edited, 'edited')}
      <View style={{ width: 36 }} />
    </View>
  );
}
