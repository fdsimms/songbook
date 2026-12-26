import { useIsFocused, useLocalSearchParams, useRouter } from 'expo-router';
import { COLUMN } from '../../core/layout';
import React, { createContext, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { Alert, FlatList, Keyboard, Platform, Pressable, StyleSheet, Text, TextInput, View, type ViewProps } from 'react-native';
import { TABLE_COLUMN, tableColumns, type TableColumns } from '../../core/songTable';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { relativeDay } from '../../core/dates';
import { whereDeletedGo } from '../../core/deleted';
import { failureText, unreadFilesText } from '../../core/failure';
import { quotedLyrics, UNTITLED } from '../../core/song';
import { filterByKind, searchSongs, sortSongs, type KindFilter } from '../../core/search';
import type { SongSort, SongStatus, SongSummary } from '../../core/types';
import { useApp } from '../../state/AppState';
import { useKeyCommands } from '../../state/keyCommands';
import { useSampleSong } from '../../state/useSampleSong';
import { stopCarried } from '../../state/carried';
import { createSong } from '../../state/startSong';
import { recordIdeaHref } from '../../state/appCommands';
import { useFilePlayer } from '../../state/useFilePlayer';
import { playFileOf, playKeyOf } from '../../state/songPlay';
import type { Storage } from '../../state/storage';
import { Body, Button, Empty, Icon, Label, Notice, Pills, SearchField, tap } from '../kit';
import { SongsAway } from '../SongsAway';
import { ImportSong } from '../ImportSong';
import { SpotlightHits, useSpotlightHits, type Act } from '../Spotlight';
import { INLINE_LIMIT } from '../../core/spotlight';
import { useRememberSearch } from '../../state/spotlight';
import { SongFilters } from '../SongFilters';
import { LatestSongSkeleton, SongListSkeleton, SongRowsSkeleton } from '../skeletons/Songs';
import { InboxCard } from '../InboxCard';
import { MatchText } from '../MatchText';
import { PLAY_BUTTON, SongPlayButton } from '../SongPlayButton';
import { PaintList, SelectBar, SelectionDot, SwipeToSelect, useRowSelection } from '../RowSelection';
import { skippedMessage, splitPicked } from '../../core/pickedAudio';
import { canPickAudioFiles, importToInbox, pickAudioFiles } from '../../state/pickAudio';
import { LATEST_RADIUS, LatestSongCard } from '../LatestSongCard';
import { ActivityToast } from '../ActivityBar';
import { SettledScrollView } from '../SettledScrollView';
import { SIDEBAR_W } from '../Sidebar';
import { NowPlayingBar } from '../NowPlayingBar';
import { toastJobs, unreadCount } from '../../core/jobs';
import { useJobs } from '../../state/jobs';
import { useNowPlaying } from '../../state/nowPlaying';
import { BigTitle, HeaderButton, HeaderMenu } from '../ScreenHeader';
import { SongWaveTile } from '../SongTile';
import { CoverBadge, SampleBadge, STATUS_PLURAL, StatusBadge } from '../StatusBadge';
import { isSampleSong, sampleLine } from '../../core/sampleSong';
import { dim, radius, size, space, useColors, useContentMax, useRoomy, useWideScale, weight } from '../theme';
import { useHover } from '../useHover';
import { openRoute } from '../../state/openRoute';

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

/** The sorts for the phone's Filter menu, each with the line it reads. */
const SORT_MENU = (Object.keys(SORT_LABEL) as SongSort[]).map((by) => ({ value: by, menu: SORT_LABEL[by] }));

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
  const { storage, songs, reading, unreadable, error, refresh, settings, updateSettings } = useApp();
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
  const [importing, setImporting] = useState(false);
  // Audio being copied in, for the import menu's spinner.
  const [copying, setCopying] = useState(false);
  // Songs being deleted, out of the list at once.
  const [removing, setRemoving] = useState<ReadonlySet<string>>(new Set());
  const [inboxKey, setInboxKey] = useState(0);
  const [failed, setFailed] = useState<string | null>(null);
  const focused = useIsFocused();
  useSampleSong();
  // A song still playing from its closed screen has its bar above the two buttons.
  const now = useNowPlaying();
  const carried = !!now?.bar;
  const jobs = useJobs();
  const working = toastJobs(jobs).length > 0;
  const [barHeight, setBarHeight] = useState(0);
  // An iPad or a Mac window: the sections are in the sidebar, the two ways to start are in a toolbar at the top,
  // and the songs are a table with a column for each fact, under the newest song's card.
  const roomy = useRoomy();
  const listWidth = useContentMax(roomy ? 1040 : COLUMN.list);
  // The table's own width, inside the list's padding, for which of its columns fit (src/core/songTable.ts).
  const [tableWidth, setTableWidth] = useState(0);
  const columns = tableColumns(tableWidth);
  const barWidth = useContentMax(COLUMN.list);

  // iCloud can take a moment at launch.
  const loading = reading && !storage?.songsAway;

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
        filterByKind(sortSongs(songs, settings.songSort), kindShown).filter((s) => !removing.has(s.id)).filter((s) => filter === 'all' || s.status === filter),
        query,
      ),
    [songs, settings.songSort, filter, kindShown, query, removing],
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
  useKeyCommands(
    [
      { input: 'k', modifiers: ['command'], title: 'Search', run: () => searchField.current?.focus() },
      { input: 'f', modifiers: ['command'], title: 'Find', run: () => searchField.current?.focus() },
    ],
    { active: focused },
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
      setCopying(true);
      await importToInbox(storage, picked, new Date());
      setInboxKey((n) => n + 1);
      setFailed(skippedMessage(splitPicked(picked).skipped));
    } catch (e) {
      setFailed(failureText("Couldn't import the audio.", e));
    } finally {
      setCopying(false);
      setBusy(false);
    }
  }

  function recordIdea() {
    openRoute(router, recordIdeaHref());
  }

  async function removeAll(list: SongSummary[]) {
    if (!storage) return;
    stopSelecting();
    setFailed(null);
    // A song's take playing from here, or its screen playing on, would go on playing from a folder that has moved.
    const ids = new Set(list.map((s) => s.id));
    setRemoving(ids);
    const held = player.playingKey ?? player.pausedKey;
    if (held && list.some((s) => held === playKeyOf(s))) await player.stop();
    if (now && [...ids].some((id) => now.key === `song:${id}`)) await stopCarried();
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
    setRemoving(new Set());
    if (failedCount > 0) setFailed(failureText(failedCount === 1 ? "Couldn't delete a song." : `Couldn't delete ${failedCount} songs.`, last));
  }

  function deletePicked() {
    const list = picked;
    if (list.length === 0) return;
    if (Platform.OS === 'web') return void removeAll(list);
    Alert.alert(
      list.length === 1 ? `Delete "${list[0].title.trim() || UNTITLED}"?` : `Delete ${list.length} songs?`,
      whereDeletedGo(list.length),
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
    if ('href' in a) openRoute(router, a.href);
    else a.run();
  };

  // What comes in from outside: words and chords, or recordings.
  const imports = [
    { title: 'Import lyrics and chords', icon: 'text.document' as const, disabled: !storage || busy, onPress: () => setImporting(true) },
    ...(canPickAudioFiles && storage?.inboxRoot ? [{ title: 'Import audio', icon: 'square.and.arrow.down' as const, disabled: busy, onPress: () => void importAudio() }] : []),
  ];

  function latestCard(item: (typeof shown)[number]) {
    return (
      <LatestSongCard
        song={item.song}
        line={item.line}
        query={query}
        storage={storage}
        playing={player.playingKey !== null && player.playingKey === playKeyOf(item.song)}
        starting={player.startingKey !== null && player.startingKey === playKeyOf(item.song)}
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
          <HeaderMenu label="Import" text="Import" icon="square.and.arrow.down" fallback="⇩" items={imports} busy={copying} />
          <BarButton compact title="New song" icon="square.and.pencil" fallback="✎" onPress={() => void start()} disabled={!storage || busy} />
          <BarButton compact title="Record an idea" record onPress={recordIdea} disabled={!storage} />
        </View>
      ) : (
      // A phone: the title beside its round buttons, level with them. The sections are in the tab bar (src/app/(tabs)), and the filters and sort under the search.
      <View style={{ paddingTop: insets.top + space.sm, paddingHorizontal: space.sm, paddingBottom: space.sm, flexDirection: 'row', alignItems: 'center', gap: space.sm, minHeight: 44 }}>
        <View style={{ flex: 1, minHeight: 40, justifyContent: 'center', paddingLeft: space.lg - space.sm }}>
          <BigTitle fit>Songs</BigTitle>
        </View>
        {jobs.length > 0 ? <HeaderButton icon="bell" label="Activity" badge={unreadCount(jobs)} onPress={() => router.push('/activity')} fallback="🔔" /> : null}
        <HeaderMenu
          icon="plus"
          fallback="+"
          label="New song or import"
          busy={copying}
          items={[{ title: 'New song', icon: 'square.and.pencil' as const, disabled: !storage || busy, onPress: () => void start() }, ...imports]}
        />
        <HeaderButton icon="gearshape" label="Settings" onPress={() => router.push('/settings')} fallback="⚙" />
      </View>
      )}
      <PaintList enabled={selecting} picked={selection.ids} setPicked={selection.set} onPainting={selection.setPainting} offset={() => scrolled.current} style={{ flex: 1 }}>
        {(rowLayout) => (
          <RowLayout.Provider value={rowLayout}>
            <FlatList
              key={roomy ? 'table' : 'list'}
              onLayout={(e) => setTableWidth(Math.min(e.nativeEvent.layout.width, listWidth) - 2 * space.lg)}
              data={rest}
              keyExtractor={(m) => m.song.id}
              keyboardDismissMode="on-drag"
              scrollEnabled={!selection.painting}
              renderScrollComponent={(props) => <SettledScrollView {...props} />}
              scrollEventThrottle={16}
              onScroll={(e) => {
                scrolled.current = e.nativeEvent.contentOffset.y;
              }}
              CellRendererComponent={SongCell}
              // Roomy, the two ways to start are in the toolbar, so only the bars playing and working sit below the list.
              contentContainerStyle={{ paddingHorizontal: space.lg, paddingBottom: (roomy ? space.xl : 120) + (carried ? 72 : 0) + insets.bottom, gap: roomy ? 0 : space.sm, maxWidth: listWidth, width: '100%', alignSelf: 'center' }}
              ListHeaderComponent={
                <View style={{ gap: space.md, paddingTop: space.xs, paddingBottom: roomy ? 0 : space.sm }}>
                  <SearchField inputRef={searchField} value={query} onChangeText={setQuery} placeholder="Search songs, scraps and settings" label="Search" />
                  {roomy ? (
                    <>
                      {songs.length > 0 || loading ? <Pills options={FILTERS} value={filter} onChange={setFilter} /> : null}
                      {kindOffered ? <Pills options={kindOptions} value={kindShown} onChange={setKind} /> : null}
                    </>
                  ) : songs.length > 0 || loading ? (
                    // A phone: the stages in a row, and one Filter menu for which songs show and the sort.
                    <SongFilters
                      stages={FILTERS}
                      stage={filter}
                      onStage={setFilter}
                      kinds={kindOffered ? kindOptions : []}
                      kind={kindShown}
                      onKind={setKind}
                      sorts={SORT_MENU}
                      sort={settings.songSort}
                      onSort={(by) => void updateSettings({ songSort: by })}
                    />
                  ) : null}
                  {spot.hits.length > 0 ? (
                    <View style={{ gap: space.md, marginHorizontal: -space.sm }}>
                      <SpotlightHits hits={spot.hits} act={spot.act} onGo={openHit} />
                      {shown.length > 0 ? <Label style={{ fontSize: size.tiny, paddingHorizontal: space.sm }}>Songs</Label> : null}
                    </View>
                  ) : null}
                  {error || failed || player.message ? <Notice text={(error ?? failed ?? player.message)!} /> : null}
                  <SongsAway />
                  <InboxCard reloadKey={inboxKey} />
                  {unreadable > 0 ? (
                    <Body soft>{unreadFilesText(unreadable, 'song')}</Body>
                  ) : null}
                  {featured ? latestCard(shown[0]) : roomy && loading ? <LatestSongSkeleton /> : null}
                  {roomy && (rest.length > 0 || loading) ? <TableHeader columns={columns} sort={settings.songSort} onSort={(by) => void updateSettings({ songSort: by })} /> : null}
                </View>
              }
              ListEmptyComponent={
                // Not read yet, or couldn't be, which is said above: neither is "no songs". Nor is a table whose only song is the card above it.
                loading ? (
                  roomy ? <SongRowsSkeleton columns={columns} /> : <SongListSkeleton />
                ) : error || featured || (storage?.songsAway && songs.length === 0) ? undefined : songs.length === 0 ? (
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
                    storage={storage}
                    line={item.line}
                    query={query}
                    first={index === 0}
                    table={roomy ? columns : null}
                    now={today}
                    playable={!!storage && player.available}
                    playing={player.playingKey !== null && player.playingKey === playKeyOf(song)}
                    starting={player.startingKey !== null && player.startingKey === playKeyOf(song)}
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
      <ImportSong open={importing} onClose={() => setImporting(false)} />
      {selecting ? (
        <View style={{ position: 'absolute', left: 0, right: 0, bottom: 0 }}>
          <SelectBar
            noun="songs"
            count={picked.length}
            total={shown.length}
            // In a tab the inset is the tab bar's top edge: leave a gap above it.
            bottom={insets.bottom + space.md}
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
          // The bottom inset is the floating tab bar's top edge, so leave a gap above it (the home indicator alone, in the web preview, gets the larger gap).
          paddingBottom: Math.max(insets.bottom + space.md, space.lg),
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
          // The system's tab bar floats a little further in from the screen's edges than the list's margin, so the button is inset to the bar's width.
          <View style={{ flexDirection: 'row', gap: space.sm, maxWidth: barWidth, width: '100%', alignSelf: 'center', paddingHorizontal: TAB_BAR_SIDE_INSET }}>
            <BarButton title="Record an idea" record onPress={recordIdea} disabled={!storage} style={{ flex: 1 }} />
          </View>
        )}
      </View>
      )}
      {working ? <ActivityToast left={roomy ? SIDEBAR_W : 0} bottom={barHeight + space.md} /> : null}
    </View>
  );
}

/** How much further in the system's floating tab bar sits than the screen's side margin (`space.lg`), measured on a device. */
const TAB_BAR_SIDE_INSET = 5;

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
 * A way to start: Record an idea filled in ink with a red dot, the screen's one filled button (at the
 * bottom of a phone's list), and New song tinted beside it in a roomy window's toolbar
 * (`compact`), beside the title. A phone's New song is the + at the top.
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
          gap: space.xsm,
          // Record an idea is the screen's one filled button; New song is tinted, like the kit's secondary Button.
          backgroundColor: record ? c.ink : hover.hovered && !disabled ? c.hover : c.fill,
          cursor: 'pointer',
          opacity: disabled ? dim.disabled : pressed ? dim.pressed : hover.hovered && record ? 0.88 : 1,
          transform: [{ scale: pressed && !disabled ? dim.squeeze : 1 }],
        },
        style,
      ]}
    >
      {/* The label is mostly lowercase, so its visual middle is the middle of the x-height, which sits below the line box's center; the marginTop lowers the dot to match. */}
      {record ? <View style={{ width: 10, height: 10, borderRadius: radius.pill, marginTop: space.xxs, backgroundColor: c.record }} /> : icon ? <Icon name={icon} color={c.ink} size={16} fallback={fallback} /> : null}
      <Text numberOfLines={1} adjustsFontSizeToFit style={{ flexShrink: 1, color: record ? c.bg : c.ink, fontSize: size.small, fontWeight: weight.semibold }}>{title}</Text>
    </Pressable>
  );
}

/** One song (`SongRowsSkeleton`, src/ui/skeletons/Songs.tsx, is laid out as this is): its tile in its color, its title, the start of its lyrics (or the line that matched the search), and where it's at. */
function SongRow({
  song,
  storage,
  line,
  query,
  first,
  table,
  now,
  playable,
  playing,
  starting,
  onPlay,
  onPause,
  onPress,
  selecting,
  picked,
  onPick,
  onStartSelecting,
}: {
  song: SongSummary;
  /** For reading the tile's waveform. */
  storage: Storage | null;
  line: string | null;
  /** What was searched, for bolding its words in the lyric line. */
  query: string;
  first: boolean;
  /** A row of the roomy window's table, with a column for its stage, takes, tracks and when it was edited, as many as fit. */
  table: TableColumns | null;
  /** For the table's Edited column. */
  now: Date;
  /** Whether a take can be played from here (a take to play, and somewhere to play it). */
  playable: boolean;
  playing: boolean;
  /** Play was tapped and nothing is heard yet. */
  starting: boolean;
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
  const { settings } = useApp();
  const shown = (line === null ? sampleLine(song, settings.hintsSeen) : null) ?? quotedLyrics(song.lyricLines, line);
  const hover = useHover();
  const plays = !selecting && playable && !!playKeyOf(song);
  // Where the gap for the play button sits in the row, for the button laid over it.
  const [playLeft, setPlayLeft] = useState<number | null>(null);
  const row = (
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
        paddingVertical: table ? space.sm : space.smd,
        paddingHorizontal: table ? space.sm : space.xs,
        borderTopWidth: first ? 0 : table ? StyleSheet.hairlineWidth : 1,
        borderTopColor: c.border,
        borderRadius: pressed || hover.hovered ? radius.md : 0,
        backgroundColor: pressed || (table && picked) ? c.fill : hover.hovered ? c.hoverWash : 'transparent',
        cursor: 'pointer',
      })}
    >
      <SongWaveTile song={song} storage={storage} side={table ? 36 : 48} />
      <View style={{ flex: 1, gap: 1 }}>
        <Text numberOfLines={1} style={{ color: c.ink, fontSize: size.lead, fontWeight: weight.bold }}>
          {song.title}
        </Text>
        {song.artist ? (
          <Text numberOfLines={1} style={{ color: c.inkSoft, fontSize: size.callout, fontWeight: weight.medium }}>
            {song.artist}
          </Text>
        ) : null}
        {song.instrumental ? (
          <Text numberOfLines={1} style={{ color: c.inkSoft, fontSize: size.callout, fontWeight: weight.medium }}>
            Instrumental
          </Text>
        ) : null}
        {shown ? (
          <Text numberOfLines={table ? 1 : 2} style={{ color: c.inkSoft, fontSize: size.callout }}>
            <MatchText text={shown} query={query} wash={c.fill} />
          </Text>
        ) : null}
      </View>
      {table ? (
        <>
          {table.stage ? (
            <View style={{ width: TABLE_COLUMN.stage, alignItems: 'flex-start', gap: space.xs }}>
              {isSampleSong(song) ? <SampleBadge /> : <StatusBadge status={song.status} />}
              {song.kind === 'cover' ? <CoverBadge /> : null}
            </View>
          ) : null}
          {table.counts ? <TableCell width={TABLE_COLUMN.count}>{String(song.takeCount)}</TableCell> : null}
          {table.counts ? <TableCell width={TABLE_COLUMN.count}>{String(song.trackCount)}</TableCell> : null}
          <TableCell width={TABLE_COLUMN.edited}>{capitalized(relativeDay(song.updatedAt, now) ?? '')}</TableCell>
        </>
      ) : null}
      {table ? (
        // The table keeps the play button's place, so its columns line up whether a song has something to play or not.
        <View onLayout={(e) => setPlayLeft(e.nativeEvent.layout.x)} style={{ width: PLAY_BUTTON, alignItems: 'center' }}>{selecting ? <SelectionDot picked={picked} /> : null}</View>
      ) : plays ? (
        <View onLayout={(e) => setPlayLeft(e.nativeEvent.layout.x)} style={{ width: PLAY_BUTTON, height: PLAY_BUTTON }} />
      ) : null}
      {table ? null : selecting ? (
        <View style={{ width: 40, height: 40, alignItems: 'center', justifyContent: 'center' }}>
          <SelectionDot picked={picked} />
        </View>
      ) : (
        <View style={{ alignItems: 'flex-end', gap: space.xs }}>
          {isSampleSong(song) ? <SampleBadge /> : <StatusBadge status={song.status} />}
          {song.kind === 'cover' ? <CoverBadge /> : null}
        </View>
      )}
    </Pressable>
  );
  // The play button is laid over the row rather than inside it, as on the card at the top (LatestSongCard): VoiceOver
  // reads the row as one button and couldn't reach another inside it.
  return (
    <View>
      {row}
      {plays && playLeft !== null ? (
        <View pointerEvents="box-none" style={{ position: 'absolute', top: 0, bottom: 0, left: playLeft, justifyContent: 'center' }}>
          <SongPlayButton song={song} playing={playing} starting={starting} onPlay={onPlay} onPause={onPause} />
        </View>
      ) : null}
    </View>
  );
}

function capitalized(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/** A number or a date in one of the table's columns. */
function TableCell({ width, children }: { width: number; children: string }) {
  const c = useColors();
  return (
    <Text numberOfLines={1} style={{ width, color: c.inkSoft, fontSize: size.callout, fontVariant: ['tabular-nums'] }}>
      {children}
    </Text>
  );
}

/**
 * The roomy table's column names. Title, Stage and Edited sort the songs by that column (the same choice as
 * the Sort menu); the one sorting now is in ink with a chevron. Takes and Tracks can't be sorted by.
 */
function TableHeader({ columns, sort, onSort }: { columns: TableColumns; sort: SongSort; onSort: (by: SongSort) => void }) {
  const c = useColors();
  const column = (title: string, width: number | null, by: SongSort | null) => {
    const on = by !== null && sort === by;
    const label = (
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.xs }}>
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
        style={({ pressed }) => [style, { opacity: pressed ? dim.pressed : 1 }]}
      >
        {label}
      </Pressable>
    );
  };
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.md, paddingHorizontal: space.sm, paddingVertical: space.xsm, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: c.border }}>
      {/* Over the tile and the title together, which the rows lay out as a 36-wide tile then the title. */}
      {column('Title', null, 'title')}
      {columns.stage ? column('Stage', TABLE_COLUMN.stage, 'status') : null}
      {columns.counts ? column('Takes', TABLE_COLUMN.count, null) : null}
      {columns.counts ? column('Tracks', TABLE_COLUMN.count, null) : null}
      {column('Edited', TABLE_COLUMN.edited, 'edited')}
      <View style={{ width: 36 }} />
    </View>
  );
}
