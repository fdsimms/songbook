import { useIsFocused, useRouter } from 'expo-router';
import { COLUMN } from '../../core/layout';
import React, { useMemo, useState } from 'react';
import { FlatList, Pressable, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { failureText } from '../../core/failure';
import { lyricPreview } from '../../core/song';
import { filterByKind, searchSongs, sortSongs, type KindFilter } from '../../core/search';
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
import { ActivityBar } from '../ActivityBar';
import { NowPlayingBar } from '../NowPlayingBar';
import { runningJobs, unreadCount } from '../../core/jobs';
import { useJobs } from '../../state/jobs';
import { songSource, useNowPlaying } from '../../state/nowPlaying';
import { BigTitle, HeaderButton, HeaderMenu } from '../ScreenHeader';
import { initialOf, SongTile } from '../SongTile';
import { CoverBadge, STATUS_PLURAL, StatusBadge } from '../StatusBadge';
import { radius, size, space, useColors, useContentMax, useRoomy, useWideScale, weight } from '../theme';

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

function plural(n: number, one: string, many: string): string {
  return `${n} ${n === 1 ? one : many}`;
}

/** What a song's latest take plays as (`useFilePlayer`'s source key); null when it has no take. */
function latestKeyOf(song: SongSummary): string | null {
  return song.latestTake ? `latest:${song.id}:${song.latestTake.file}` : null;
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
  const [filter, setFilter] = useState<Filter>('all');
  const [kind, setKind] = useState<KindFilter>('all');
  const [busy, setBusy] = useState(false);
  const [inboxKey, setInboxKey] = useState(0);
  const [failed, setFailed] = useState<string | null>(null);
  const focused = useIsFocused();
  // A song still playing from its closed screen has its bar above the two buttons.
  const carried = !!useNowPlaying()?.carried;
  const jobs = useJobs();
  const working = runningJobs(jobs).length > 0;
  // An iPad or a Mac window: two columns of songs, the newest across both, and labeled buttons at the top.
  const roomy = useRoomy();
  const listWidth = useContentMax(roomy ? 880 : COLUMN.list);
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
  // A song's latest take, played from its card (the newest song) or its row's play button; the one that was
  // playing is taken back when this screen is shown again.
  const first = shown[0]?.song;
  const latestKey = first ? latestKeyOf(first) : null;
  const player = useFilePlayer(focused, (key) => songs.some((s) => latestKeyOf(s) === key));
  // Roomy, the newest song's card sits above the grid, so the grid's first row isn't a half-width gap.
  const featured = roomy && !!first?.latestTake;
  const rest = featured ? shown.slice(1) : shown;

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

  function latestCard(item: (typeof shown)[number]) {
    return (
      <LatestSongCard
        song={item.song}
        line={item.line}
        storage={storage}
        playing={player.playingKey === latestKey}
        position={player.position}
        onPlay={(path, duration) => void player.play({ source: { ...songSource(item.song), key: latestKey! }, path, duration, label: 'Latest take' })}
        onStop={() => void player.stop()}
        onPress={() => open(item.song.id)}
      />
    );
  }

  return (
    <View style={{ flex: 1 }}>
      <View style={{ paddingTop: insets.top + space.sm, paddingHorizontal: space.sm, flexDirection: 'row', justifyContent: 'flex-end', gap: space.xs, minHeight: 44 }}>
        <HeaderMenu
          label="Sort songs"
          text={roomy ? 'Sort' : undefined}
          icon="arrow.up.arrow.down"
          fallback="⇅"
          items={(Object.keys(SORT_LABEL) as SongSort[]).map((by) => ({ title: SORT_LABEL[by], disabled: settings.songSort === by, onPress: () => void updateSettings({ songSort: by }) }))}
        />
        {jobs.length > 0 ? <HeaderButton icon="bell" label="Activity" text={roomy ? 'Activity' : undefined} badge={unreadCount(jobs)} onPress={() => router.push('/activity')} fallback="🔔" /> : null}
        <HeaderButton icon="music.note.list" label="Albums and setlists" text={roomy ? 'Albums' : undefined} onPress={() => router.push('/setlists')} fallback="☰" />
        <HeaderButton icon="tray.full" label="Scraps" text={roomy ? 'Scraps' : undefined} onPress={() => router.push('/scraps')} fallback="▤" />
        <HeaderButton icon="ear" label="Ear training" text={roomy ? 'Ear training' : undefined} onPress={() => router.push('/ear')} fallback="♫" />
        <HeaderButton icon="gearshape" label="Settings" onPress={() => router.push('/settings')} fallback="⚙" />
      </View>
      <FlatList
        // The column count can't change on a live list, and a window can be resized between the two.
        key={roomy ? 'grid' : 'list'}
        numColumns={roomy ? 2 : 1}
        columnWrapperStyle={roomy ? { gap: space.md } : undefined}
        data={rest}
        keyExtractor={(m) => m.song.id}
        keyboardDismissMode="on-drag"
        contentContainerStyle={{ paddingHorizontal: space.lg, paddingBottom: 120 + (carried ? 72 : 0) + (working ? 72 : 0) + insets.bottom, gap: roomy ? space.md : space.sm, maxWidth: listWidth, width: '100%', alignSelf: 'center' }}
        ListHeaderComponent={
          <View style={{ gap: space.md, paddingTop: space.xs, paddingBottom: space.sm }}>
            <BigTitle large>Songs</BigTitle>
            <SearchField value={query} onChangeText={setQuery} placeholder="Search titles and lyrics" label="Search songs" />
            {songs.length > 0 ? <Pills options={FILTERS} value={filter} onChange={setFilter} /> : null}
            {kindOffered ? <Pills options={kindOptions} value={kindShown} onChange={setKind} /> : null}
            {error || failed || player.message ? <Body style={{ color: c.danger }}>{error ?? failed ?? player.message}</Body> : null}
            <InboxCard reloadKey={inboxKey} />
            {unreadable > 0 ? (
              <Body soft>{plural(unreadable, 'song is', 'songs are')} still downloading from iCloud, or couldn't be read.</Body>
            ) : null}
            {featured ? latestCard(shown[0]) : null}
          </View>
        }
        ListEmptyComponent={
          // Not read yet (iCloud can take a moment at launch), or couldn't be, which is said above: neither is "no songs". Nor is a grid whose only song is the card above it.
          !listed || error || featured ? undefined : songs.length === 0 ? (
            <Empty icon="music.note" fallback="♪" title="No songs yet" body="Start a song with New song. Each song keeps its words and recordings together. Record an idea saves a quick recording to Scraps." />
          ) : (
            <Empty icon="magnifyingglass" fallback="⌕" title="No songs match" body={query.trim() ? 'Try other words, or show all songs.' : 'Choose All to see every song.'} />
          )
        }
        renderItem={({ item, index }) =>
          !roomy && index === 0 && item.song.latestTake ? (
            latestCard(item)
          ) : (
            <SongRow
              song={item.song}
              line={item.line}
              first={index === 0}
              card={roomy}
              playable={!!storage && player.available}
              playing={player.playingKey !== null && player.playingKey === latestKeyOf(item.song)}
              onPlay={() => {
                const take = item.song.latestTake;
                const key = latestKeyOf(item.song);
                if (storage && take && key) void player.play({ source: { ...songSource(item.song), key }, path: storage.library.path(item.song.id, take.file), duration: take.duration, label: 'Latest take' });
              }}
              onStop={() => void player.stop()}
              onPress={() => open(item.song.id)}
            />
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
          gap: space.md,
        }}
      >
        {working || carried ? (
          <View style={{ maxWidth: barWidth, width: '100%', alignSelf: 'center', gap: space.sm }}>
            {working ? <ActivityBar /> : null}
            {carried ? <NowPlayingBar /> : null}
          </View>
        ) : null}
        <View style={{ flexDirection: 'row', gap: space.sm, maxWidth: barWidth, width: '100%', alignSelf: 'center' }}>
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
  const wide = useWideScale();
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
          minHeight: Math.round(52 * wide),
          borderRadius: radius.lg,
          paddingHorizontal: space.md,
          paddingVertical: space.md,
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'center',
          gap: space.sm - 2,
          backgroundColor: record ? c.ink : c.bg,
          borderWidth: record ? 0 : 2,
          borderColor: c.ink,
          opacity: disabled ? 0.4 : pressed ? 0.75 : 1,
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
  first,
  card,
  playable,
  playing,
  onPlay,
  onStop,
  onPress,
}: {
  song: SongSummary;
  line: string | null;
  first: boolean;
  /** A card in a grid, rather than a row with a rule above it. */
  card?: boolean;
  /** Whether a take can be played from here (a take to play, and somewhere to play it). */
  playable: boolean;
  playing: boolean;
  onPlay: () => void;
  onStop: () => void;
  onPress: () => void;
}) {
  const c = useColors();
  const shown = line ?? lyricPreview(song.lyricLines);
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      style={({ pressed }) =>
        card
          ? { flex: 1, maxWidth: '50%', flexDirection: 'row', alignItems: 'center', gap: space.md, padding: space.md, borderRadius: radius.lg, backgroundColor: pressed ? c.fill : c.surface }
          : {
              flexDirection: 'row',
              alignItems: 'center',
              gap: space.md,
              paddingVertical: space.sm + 2,
              paddingHorizontal: space.xs,
              borderTopWidth: first ? 0 : 1,
              borderTopColor: c.border,
              borderRadius: pressed ? radius.md : 0,
              backgroundColor: pressed ? c.fill : 'transparent',
            }
      }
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
        {song.instrumental ? (
          <Text numberOfLines={1} style={{ color: c.inkSoft, fontSize: size.small + 1, fontWeight: weight.medium }}>
            Instrumental
          </Text>
        ) : null}
        {shown ? (
          <Text numberOfLines={2} style={{ color: c.inkSoft, fontSize: size.small + 1 }}>
            {shown}
          </Text>
        ) : null}
      </View>
      <View style={{ alignItems: 'flex-end', gap: space.xs }}>
        <StatusBadge status={song.status} />
        {song.kind === 'cover' ? <CoverBadge /> : null}
      </View>
      {song.latestTake && playable ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={playing ? `Stop ${song.title}` : `Play ${song.title}`}
          hitSlop={6}
          onPress={() => {
            tap();
            if (playing) onStop();
            else onPlay();
          }}
          style={({ pressed }) => ({ width: 36, height: 36, borderRadius: 18, backgroundColor: playing ? c.ink : c.fill, alignItems: 'center', justifyContent: 'center', opacity: pressed ? 0.7 : 1 })}
        >
          <Icon name={playing ? 'stop.fill' : 'play.fill'} color={playing ? c.bg : c.ink} size={14} fallback={playing ? '■' : '▶'} />
        </Pressable>
      ) : null}
    </Pressable>
  );
}
