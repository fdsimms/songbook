import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Alert, Platform, Pressable, Text, useWindowDimensions, View, type NativeScrollEvent, type NativeSyntheticEvent, type ScrollViewInstance } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { SongAudio } from '../../../modules/song-audio';
import { isCover, ownTakes, referenceTakes } from '../../core/cover';
import { addTake, clipsUsingTake } from '../../core/song';
import { songColorOf } from '../../core/songColor';
import { daysLeft, deleteTakes, expiredTakes, forgetDeleted, restoreTake } from '../../core/trash';
import { newId } from '../../core/id';
import { recoveredTakeName, strayOffer } from '../../core/recovery';
import { switchPosition } from '../../core/compare';
import { errorDetail } from '../../core/failure';
import { formatTime } from '../../core/timeline';
import { brightTakes, chooseGroups, groupNote, groupTakes, isGroupOpen, latestTakeId, REFERENCE_GROUP, SEARCH_FROM, shownTakes, takeMatches, type TakeGroup } from '../../core/takeGroups';
import type { DeletedTake, Song, Take } from '../../core/types';
import { canPickFromMusicLibrary, pickReference } from '../../state/musicLibrary';
import { skippedMessage, splitPicked } from '../../core/pickedAudio';
import { canPickAudioFiles, importAsTakes, pickAudioFiles } from '../../state/pickAudio';
import type { Storage } from '../../state/storage';
import type { Transport } from '../../state/useTransport';
import { Body, BusyMark, Button, Card, Chip, Divider, Empty, Icon, IconButton, Label, PanelHeader, SearchField, Waiting } from '../kit';
import { SettledScrollView } from '../SettledScrollView';
import { songTileColor } from '../SongTile';
import { dim, radius, size, space, tabular, useColors, useContentMax, useSongLayout, weight } from '../theme';
import { COLUMN, deskPanes, sheetPlacement } from '../../core/layout';
import { useApp } from '../../state/AppState';
import { PanelDock } from './PanelDock';
import { useReportInspectorShown } from './DeskReports';
import { OtherPlayingLine } from '../OtherPlayingLine';
import { RecordBar } from './RecordBar';
import { TAKE_CORNER, TakeBlock } from './TakeBlock';
import { TakeDetails } from './TakeDetails';
import { AddedToTrack, useAddToTrack } from './AddedToTrack';
import { GroupHeader, GroupTile, ShowMore } from './TakeGroups';
import { SongHint } from '../HintNote';
import { PaintList, SelectBar, SwipeToSelect, useRowSelection } from '../RowSelection';
import { useTrackColor } from './trackColor';
import type { Change } from '../../state/useSong';
import Animated from 'react-native-reanimated';
import { appear } from '../motion';
import { useBusy } from '../useBusy';

/**
 * Every recording made for the song, under the track it's on (src/core/takeGroups.ts) and newest first, each a block in
 * that track's color (TakeBlock.tsx), with a wide Record button at the bottom (RecordBar.tsx). A take can be played,
 * starred, renamed, put on a track in Layers, written down as lyrics, turned into a synth version or a pad (a new take),
 * or deleted. A moment can be marked while a take records or plays (src/core/marks.ts).
 * Once any take is starred, the list can be narrowed to the starred ones. Swiping a take left starts picking
 * several to delete together (src/ui/RowSelection.tsx).
 * In a roomy window the record button is in the toolbar, and an open take's details are in the inspector at the right.
 */
export function TakesPane({
  song,
  change,
  flush,
  transport,
  storage,
  startOpen,
  onScroll,
  onShowClip,
}: {
  song: Song;
  change: Change;
  /** The take whose row starts open. */
  startOpen?: string;
  /** Writes the song now (`useSong`); the song as written, or null when that failed. */
  flush: () => Promise<Song | null>;
  transport: Transport;
  storage: Storage | null;
  /** The list's scroll, for the song's header to fold by (`useBandFold`). */
  onScroll: (e: NativeSyntheticEvent<NativeScrollEvent>) => void;
  /** Opens the Tracks tab at a clip: where a take went when it was added to a track. */
  onShowClip: (clip: string) => void;
}) {
  const c = useColors();
  const trackColor = useTrackColor();
  const insets = useSafeAreaInsets();
  // In a roomy window the list keeps a reading width in the middle of the pane, not stretched across it.
  const { split } = useSongLayout();
  const columnMax = useContentMax(COLUMN.form);
  // While shown, the inspector at the right holds the open take's details, as it holds a track's on the Tracks tab (`sheetPlacement`).
  const { settings, updateSettings } = useApp();
  const [pane, setPane] = useState({ width: 0, height: 0 });
  // Takes has a panel only as the inspector at the right, which has no height to drag taller.
  const win = useWindowDimensions();
  const dock = sheetPlacement(win, pane, settings.deskInspector, settings.panelSize, deskPanes(win.width, { lyrics: settings.deskLyrics, inspector: settings.deskInspector }, settings.deskWidths).inspector.size, null);
  const inspector = split && dock.edge === 'right';
  const [open, setOpen] = useState<string | null>(startOpen ?? null);
  const { added, addToTrack } = useAddToTrack(change);
  // A take picked in Spotlight while the tab is already showing opens too.
  useEffect(() => {
    if (!startOpen) return;
    setOpen(startOpen);
    // Its group opens, and shows every take, so the row is there to open.
    const group = allGroups.find((g) => g.takes.some((t) => t.id === startOpen));
    if (!group) return;
    setShowAll((all) => ({ ...all, [group.id]: true }));
    chooseGroup([group.id], true);
    // Only when a take is picked: the song and the group choices it reads change all the time.
  }, [startOpen]);
  const [strays, setStrays] = useState<string[]>([]);
  const [recovering, setRecovering] = useState(false);
  // Set at once, so a second tap before the button shows it's busy does nothing.
  const recoveringNow = useRef(false);
  const [starredOnly, setStarredOnly] = useState(false);
  // Two takes being compared (src/core/compare.ts), shown in a bar at the top.
  const [comparing, setComparing] = useState<[string, string] | null>(null);
  const list = useRef<ScrollViewInstance>(null);
  const pair = comparing ? comparing.map((id) => song.takes.find((t) => t.id === id)).filter((t): t is Take => !!t) : [];
  // Files of deleted takes, kept until the song without them is saved: not strays meanwhile.
  const deleting = useRef(new Set<string>());
  // Every take the tab lists, newest first: the song's own, then its references, which are the last group.
  const own = ownTakes(song);
  const everyTake = [...[...own].reverse(), ...referenceTakes(song).reverse()];
  const anyStarred = everyTake.some((t) => t.starred);
  // Unstarring the last starred take shows every take again, rather than an empty list.
  const onlyStarred = starredOnly && anyStarred;
  // Typed into the search box (shown from `SEARCH_FROM` takes): narrows the list to takes whose name or note has it.
  const [query, setQuery] = useState('');
  const searching = query.trim() !== '';
  const takes = everyTake.filter((t) => (!onlyStarred || t.starred) && takeMatches(t, query));
  // The list by track (src/core/takeGroups.ts). Whether a group starts open counts every take, so narrowing the list doesn't open or close them.
  const groups = groupTakes(song, takes);
  const allGroups = groupTakes(song, everyTake);
  // The take recorded last, marked on its block, or on its group's header while the group is closed.
  const latestId = latestTakeId(own);
  const bright = brightTakes(song);
  const chosen = settings.takeGroups[song.id];
  // Groups the person asked to see every take of ("Show 10 more"). A search shows every match in every group.
  const [showAll, setShowAll] = useState<Record<string, boolean>>({});
  const groupOpen = (g: TakeGroup) => searching || isGroupOpen(allGroups, g.id, chosen);
  const listed = groups.map((g) => ({ group: g, open: groupOpen(g), ...(groupOpen(g) ? shownTakes(g, searching || !!showAll[g.id]) : { shown: [] as Take[], hidden: 0 }) }));
  function chooseGroup(ids: string[], open: boolean) {
    const live = allGroups.map((g) => g.id);
    void updateSettings((now) => ({ takeGroups: chooseGroups(now.takeGroups, song.id, live, ids, open) }));
  }
  const recording = transport.mode === 'recording';
  // Picking takes to delete together. Only takes in the list count, so one a filter or a delete elsewhere
  // took out of it is never deleted unseen.
  const selection = useRowSelection();
  // Only the takes on screen count: a take in a closed group, or one "Show more" hasn't opened, is never picked or deleted unseen.
  const rows = listed.flatMap((l) => l.shown);
  const picked = rows.filter((t) => selection.ids.has(t.id));
  const { selecting, stop: stopSelecting } = selection;
  useEffect(() => {
    if (selecting && rows.length === 0) stopSelecting();
  }, [selecting, rows.length, stopSelecting]);

  // Recordings in the folder that the song doesn't list (see `Library.strayRecordings`).
  useEffect(() => {
    if (!storage || recording) return;
    let live = true;
    storage.library
      .strayRecordings(song)
      .then((s) => live && setStrays(s.filter((f) => !deleting.current.has(f))))
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [storage, song, recording]);

  // Deleted takes past their 30 days go for good, files and all, once the song is open.
  useEffect(() => {
    if (!storage || recording) return;
    const expired = expiredTakes(song, new Date());
    if (expired.length === 0) return;
    change((s) => forgetDeleted(s, expired.map((d) => d.id), new Date()), { now: true, history: false });
    for (const d of expired) void storage.library.removeTrashed(song.id, d.take.file).catch(() => undefined);
  }, [storage, song, recording, change]);

  const restoring = useBusy();
  async function putBack(d: DeletedTake) {
    if (storage) {
      try {
        await storage.library.untrashFile(song.id, d.take.file);
      } catch (e) {
        Alert.alert(`Couldn't put back ${d.take.name}`, errorDetail(e));
        return;
      }
    }
    change((s) => restoreTake(s, d.id, new Date()), { now: true, history: false });
  }

  const [adding, setAdding] = useState(false);

  // A reference from the music library (src/state/musicLibrary.ts): a cover's original, or a finished song to compare the mix with. After the picker
  // closes the song may have changed, so the take is added to the song as it is then (`change`).
  async function addFromLibrary() {
    if (!storage || adding) return;
    setAdding(true);
    try {
      const take = await pickReference(storage, song.id, new Date());
      if (take) change((s) => addTake(s, take, new Date()), { now: true, history: false });
    } catch (e) {
      Alert.alert("Couldn't add the song", errorDetail(e));
    } finally {
      setAdding(false);
    }
  }

  // Audio files from Files (a GarageBand export, or its tracks one by one): each becomes a take, in the order picked.
  async function addFromFiles() {
    if (!storage || adding) return;
    setAdding(true);
    try {
      const picked = await pickAudioFiles();
      if (picked.length === 0) return;
      const takes = await importAsTakes(storage, song.id, picked, new Date());
      if (takes.length > 0) change((s) => takes.reduce((acc, t) => addTake(acc, t, new Date()), s), { now: true, history: false });
      const skipped = skippedMessage(splitPicked(picked).skipped);
      if (skipped) Alert.alert("Couldn't add every file", skipped);
    } catch (e) {
      Alert.alert("Couldn't add the audio", errorDetail(e));
    } finally {
      setAdding(false);
    }
  }

  async function recoverStrays() {
    if (!storage || !SongAudio || recoveringNow.current) return;
    recoveringNow.current = true;
    setRecovering(true);
    const engine = SongAudio;
    const now = new Date();
    const found: Take[] = [];
    for (const file of strays) {
      const path = storage.library.path(song.id, file);
      try {
        await storage.ensureDownloaded(path);
        const duration = await engine.duration(path);
        found.push({ id: newId(now), file, name: recoveredTakeName(file), duration, recordedAt: now.toISOString(), starred: false, note: '' });
      } catch {
        // Unreadable: leave it in the folder.
      }
    }
    // Never two takes for one file: deleting one would delete the other's recording.
    change((s) => found.reduce((acc, t) => (acc.takes.some((x) => x.file === t.file) ? acc : addTake(acc, t, now)), s), { now: true, history: false });
    setStrays([]);
    recoveringNow.current = false;
    setRecovering(false);
  }

  /**
   * Takes the takes out of the song into Recently Deleted (src/core/trash.ts), and moves their files to the
   * song's deleted folder once the song without them is saved. A save that fails leaves the files where
   * they were, so a take can still be played if the song file still lists it, and putting it back
   * finds it there too.
   */
  async function trash(gone: Take[]) {
    const files = gone.map((t) => t.file);
    for (const file of files) deleting.current.add(file);
    change((s) => deleteTakes(s, gone.map((t) => t.id), new Date()), { now: true, history: false });
    try {
      const saved = await flush();
      if (storage && saved) {
        for (const file of files) {
          if (saved.takes.some((t) => t.file === file)) continue;
          // One that won't move stays in audio/, where putting the take back still finds it.
          await storage.library.trashFile(song.id, file).catch(() => undefined);
        }
      }
    } catch {
      // Left in audio/.
    } finally {
      for (const file of files) deleting.current.delete(file);
    }
  }

  function deletePicked() {
    const list = picked;
    if (list.length === 0) return;
    const done = () => {
      stopSelecting();
      void trash(list);
    };
    if (Platform.OS === 'web') return done();
    const clips = list.reduce((n, t) => n + clipsUsingTake(song, t.id), 0);
    const kept = 'You can put them back from Recently Deleted, under the takes, for 30 days.';
    Alert.alert(
      list.length === 1 ? `Delete "${list[0].name}"?` : `Delete ${list.length} takes?`,
      clips > 0 ? `Their ${clips === 1 ? 'clip' : `${clips} clips`} on the Tracks tab will be removed too. ${kept}` : kept,
      [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Delete', style: 'destructive', onPress: done },
      ],
    );
  }

  /** A group's color: its track's; the song's for recordings on no track, whose tile and picked tab are that color too; a group's gray for references, which aren't the person's own. */
  const colorOf = (group: TakeGroup): { block: string; line: string } => {
    if (group.trackIndex >= 0) return trackColor(song, song.tracks[group.trackIndex]);
    if (group.id === REFERENCE_GROUP) return { block: c.group, line: c.inkSoft };
    return { block: songTileColor(songColorOf(song).key), line: c.accent };
  };
  const trackOf = (group: TakeGroup) => (group.trackIndex >= 0 ? song.tracks[group.trackIndex] : null);
  const compareWith = (take: Take) => (otherId: string) => {
    setComparing([take.id, otherId]);
    setOpen(null);
    // The bar that plays the two is over the list, and the take can be far down it.
    list.current?.scrollTo({ y: 0, animated: true });
  };

  const renderTake = (take: Take, group: TakeGroup) => {
    const color = colorOf(group);
    const playing = transport.playingTakeId === take.id;
    return (
      // Stays mounted while selecting (the gesture is only switched off), so starting it doesn't remount the block.
      <SwipeToSelect enabled={!selecting && !recording && open !== take.id} onSelect={() => startSelecting(take)} radius={TAKE_CORNER}>
        <TakeBlock
          song={song}
          take={take}
          track={trackOf(group)}
          color={color.block}
          line={color.line}
          bright={bright.has(take.id)}
          latest={take.id === latestId}
          open={open === take.id}
          inspector={inspector}
          onToggle={() => setOpen(open === take.id ? null : take.id)}
          playing={playing}
          starting={transport.startingTakeId === take.id}
          playhead={playing ? transport.takePosition : null}
          disabled={recording}
          onPlay={() => (playing ? void transport.stop() : void transport.playTake(take))}
          onPlayFrom={(at) => void transport.playTake(take, at)}
          onMark={transport.mark}
          onCompare={compareWith(take)}
          change={change}
          onAddToTrack={addToTrack}
          onDelete={() => void trash([take])}
          storage={storage}
          selecting={selecting}
          picked={selection.ids.has(take.id)}
          onPick={() => selection.toggle(take.id)}
          onStartSelecting={recording ? undefined : () => startSelecting(take)}
        />
      </SwipeToSelect>
    );
  };

  // The song's own takes; narrowed, every one listed, a reference included.
  const counted = onlyStarred || searching ? takes.length : own.length;
  const countLabel = onlyStarred ? `${counted} starred` : counted === 1 ? '1 take' : `${counted} takes`;

  function startSelecting(take: Take) {
    setOpen(null);
    selection.start(take.id);
  }

  // Each group is a header and, when open, its takes: both direct children of the ScrollView, so the header can stick.
  // `lead` counts what the ScrollView shows before the groups, in the order it shows them below: change one, change the other.
  const lead =
    // The note at the top (SongHint) is a child whether or not it shows.
    1 +
    (strays.length > 0 ? 1 : 0) +
    (pair.length === 2 ? 1 : 0) +
    (canPickAudioFiles ? 1 : 0) +
    (canPickFromMusicLibrary ? 1 : 0) +
    (own.length >= SEARCH_FROM || searching ? 1 : 0) +
    (own.length > 0 ? 1 : 0);
  const stickyAt: number[] = [];
  const groupItems: React.ReactNode[] = [];
  for (const { group, open: groupIsOpen, shown, hidden } of listed) {
    stickyAt.push(lead + groupItems.length);
    groupItems.push(
      <GroupHeader
        key={`head-${group.id}`}
        tile={<GroupTile group={group.id} track={trackOf(group)} color={colorOf(group).block} />}
        name={group.name}
        note={groupNote(group)}
        count={group.takes.length}
        hasLatest={group.takes.some((t) => t.id === latestId)}
        color={colorOf(group).block}
        open={groupIsOpen}
        onToggle={() => chooseGroup([group.id], !groupIsOpen)}
      />,
    );
    if (!groupIsOpen) continue;
    groupItems.push(
      <View key={`takes-${group.id}`} style={{ marginTop: -space.sm }}>
        <PaintList enabled={selecting} picked={selection.ids} setPicked={selection.set} onPainting={selection.setPainting}>
          {(rowLayout) => (
            <View style={{ gap: space.xsm }}>
              {shown.map((take) => (
                <View key={take.id} onLayout={rowLayout(take.id)}>
                  {renderTake(take, group)}
                </View>
              ))}
              {hidden > 0 ? <ShowMore hidden={hidden} onPress={() => setShowAll((all) => ({ ...all, [group.id]: true }))} /> : null}
            </View>
          )}
        </PaintList>
      </View>,
    );
  }

  const openTake = inspector && open ? rows.find((t) => t.id === open) ?? null : null;
  const openGroup = openTake ? listed.find((l) => l.shown.includes(openTake))?.group : undefined;
  useReportInspectorShown(!!openTake);

  return (
    <View style={{ flex: 1, flexDirection: inspector ? 'row' : 'column' }} onLayout={(e) => setPane({ width: e.nativeEvent.layout.width, height: e.nativeEvent.layout.height })}>
      <View style={{ flex: 1 }}>
      <SettledScrollView ref={list} onScroll={onScroll} scrollEventThrottle={32} automaticallyAdjustKeyboardInsets keyboardShouldPersistTaps="handled" scrollEnabled={!selection.painting} stickyHeaderIndices={STICKY_GROUPS ? stickyAt : undefined} contentContainerStyle={{ padding: space.lg, paddingTop: split ? space.lg : space.sm, gap: space.md, maxWidth: columnMax, width: '100%', alignSelf: 'center' }}>
        <SongHint tab="takes" song={song} />
        {strays.length > 0 ? (
          <Card style={{ padding: space.md, gap: space.sm }}>
            <Body>{strayOffer(strays).text}</Body>
            <Button title={strayOffer(strays).button} icon="arrow.uturn.backward" busy={recovering} onPress={() => void recoverStrays()} />
          </Card>
        ) : null}
        {pair.length === 2 ? <CompareBar pair={pair} transport={transport} onDone={() => setComparing(null)} /> : null}
        {canPickAudioFiles ? <Button title="Add audio files" icon="plus" busy={adding} disabled={!storage || recording} onPress={() => void addFromFiles()} /> : null}
        {canPickFromMusicLibrary ? (
          <Button
            title={isCover(song) ? 'Add the original from your music library' : 'Add a reference from your music library'}
            icon="music.note"
            busy={adding}
            disabled={!storage || recording}
            onPress={() => void addFromLibrary()}
          />
        ) : null}
        {own.length >= SEARCH_FROM || searching ? <SearchField value={query} onChangeText={setQuery} placeholder="Search takes" label="Search takes" /> : null}
        {own.length > 0 ? (
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm, minHeight: 32 }}>
            <Text style={{ flex: 1, color: c.inkSoft, fontSize: size.small, fontWeight: weight.medium }}>
              {countLabel}
            </Text>
            {groups.length > 1 && !searching ? (
              <Button kind="ghost" small title={listed.some((l) => l.open) ? 'Collapse all' : 'Expand all'} onPress={() => chooseGroup(allGroups.map((g) => g.id), !listed.some((l) => l.open))} />
            ) : null}
            {anyStarred ? <Chip title="Starred" icon={onlyStarred ? 'star.fill' : 'star'} fallback="★" on={onlyStarred} onPress={() => setStarredOnly(!onlyStarred)} /> : null}
          </View>
        ) : null}
        {takes.length === 0 && searching ? (
          <Body soft>{`No takes match "${query.trim()}".`}</Body>
        ) : takes.length === 0 && transport.saving ? (
          <Waiting text="Saving the recording" />
        ) : takes.length === 0 && !recording ? (
          <Empty icon="waveform" fallback="∿" title="No takes yet" body="Tap Record to record an idea. Every recording for this song is kept here." />
        ) : (
          groupItems
        )}
        {song.deletedTakes && song.deletedTakes.length > 0 ? <RecentlyDeleted deleted={song.deletedTakes} disabled={recording} busy={restoring.busy} onPutBack={(d) => void restoring.run(d.id, () => putBack(d))} /> : null}
      </SettledScrollView>
      <AddedToTrack added={added} onShow={onShowClip} />
      {/* A roomy window has it over the status bar (Song.tsx). */}
      {split ? null : <OtherPlayingLine background={c.surface} />}
      {selecting ? (
        <SelectBar
          noun="takes"
          count={picked.length}
          total={rows.length}
          bottom={insets.bottom}
          onAll={() => selection.all(rows.map((t) => t.id))}
          onNone={selection.none}
          onCancel={stopSelecting}
          onDelete={deletePicked}
        />
      ) : split ? null : (
        // A roomy window records a take from the toolbar, and shows the meter in its status bar (`DeskToolbar`).
        <RecordBar transport={transport} bottom={insets.bottom} />
      )}
      </View>
      {/* With no take open, the list has the whole width: an empty inspector would hold a third of the window for one sentence. */}
      {openTake && openGroup ? (
        <PanelDock key={openTake.id} edge="right" extent={dock.size} range={dock.range} fixed onResize={() => {}} onClose={() => setOpen(null)}>
          <PanelHeader kind="Take" title={openTake.name} tile={<GroupTile group={openGroup.id} track={trackOf(openGroup)} color={colorOf(openGroup).block} />} onClose={() => setOpen(null)} />
          <View style={{ marginTop: space.md }}>
            <TakeDetails
              song={song}
              take={openTake}
              track={trackOf(openGroup)}
              color={colorOf(openGroup).block}
              storage={storage}
              change={change}
              disabled={recording}
              onPlayFrom={(at) => void transport.playTake(openTake, at)}
              onCompare={compareWith(openTake)}
              onAddToTrack={addToTrack}
              onDelete={() => void trash([openTake])}
            />
          </View>
        </PanelDock>
      ) : null}
    </View>
  );
}

/**
 * Two takes side by side: tapping one plays it, and tapping the other while one plays switches to it a
 * few seconds before the same moment (`switchPosition`), so the same line can be heard both ways.
 */
function CompareBar({ pair, transport, onDone }: { pair: Take[]; transport: Transport; onDone: () => void }) {
  const c = useColors();
  const playing = pair.find((t) => t.id === transport.playingTakeId) ?? null;
  const recording = transport.mode === 'recording';
  return (
    <Card style={{ padding: space.md, gap: space.sm }}>
      <View style={{ flexDirection: 'row', alignItems: 'center' }}>
        <Label style={{ flex: 1 }}>Compare</Label>
        {playing ? <IconButton icon="stop.fill" label="Stop" color={c.accent} diameter={36} onPress={() => void transport.stop()} fallback="■" /> : null}
        <Button title="Done" kind="ghost" onPress={onDone} />
      </View>
      <View style={{ flexDirection: 'row', gap: space.sm }}>
        {pair.map((t) => {
          const on = playing?.id === t.id;
          const starting = !on && transport.startingTakeId === t.id;
          const name = (
            <Text numberOfLines={1} style={{ color: on ? c.onAccent : c.ink, fontSize: size.body, fontWeight: weight.semibold }}>
              {t.name}
            </Text>
          );
          return (
            <Pressable
              key={t.id}
              accessibilityRole="button"
              accessibilityState={{ selected: on, busy: starting }}
              accessibilityLabel={playing && !on ? `Switch to ${t.name} from a few seconds back` : `Play ${t.name}`}
              disabled={recording || on}
              onPress={() => void transport.playTake(t, playing ? switchPosition(transport.takePosition, t) : 0)}
              style={({ pressed }) => ({
                flex: 1,
                minHeight: 56,
                borderRadius: radius.md,
                alignItems: 'center',
                justifyContent: 'center',
                paddingHorizontal: space.sm,
                backgroundColor: on ? c.accent : c.fill,
                opacity: pressed ? dim.pressed : 1,
              })}
            >
              {starting ? <BusyMark color={c.ink}>{name}</BusyMark> : name}
              {on ? <Text style={{ color: c.onAccent, fontSize: size.small, ...tabular }}>{formatTime(transport.takePosition)}</Text> : null}
            </Pressable>
          );
        })}
      </View>
      <Body soft>Tap the other take while one plays to hear the last few seconds again in it.</Body>
    </Card>
  );
}

/** Takes deleted in the last 30 days, folded away until opened, each with Put back. */
function RecentlyDeleted({ deleted, disabled, busy, onPutBack }: { deleted: DeletedTake[]; disabled: boolean; /** The ids of those being put back. */ busy: ReadonlySet<string>; onPutBack: (d: DeletedTake) => void }) {
  const c = useColors();
  const [open, setOpen] = useState(false);
  const now = new Date();
  return (
    <View style={{ gap: space.sm }}>
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        onPress={() => setOpen(!open)}
        style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: space.sm, paddingVertical: space.xs, opacity: pressed ? dim.pressed : 1 })}
      >
        <Icon name="trash" color={c.inkSoft} size={14} fallback="🗑" />
        <Text style={{ flex: 1, color: c.inkSoft, fontSize: size.small, fontWeight: weight.medium }}>Recently Deleted ({deleted.length})</Text>
        <Icon name={open ? 'chevron.up' : 'chevron.down'} color={c.inkFaint} size={12} fallback={open ? '⌃' : '⌄'} />
      </Pressable>
      {open ? (
        <Animated.View entering={appear}>
        <Card>
          {[...deleted].reverse().map((d, i) => {
            const left = daysLeft(d.deletedAt, now);
            return (
              <View key={d.id}>
                {i > 0 ? <Divider inset={space.lg} /> : null}
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.md, paddingVertical: space.md, paddingHorizontal: space.lg }}>
                  <View style={{ flex: 1, gap: space.xxs }}>
                    <Text numberOfLines={1} style={{ color: c.ink, fontSize: size.body, fontWeight: weight.semibold }}>
                      {d.take.name}
                    </Text>
                    <Text style={{ color: c.inkFaint, fontSize: size.small }}>{left === 1 ? 'Deleted for good tomorrow' : `Deleted for good in ${left} days`}</Text>
                  </View>
                  <Button title="Put back" icon="arrow.uturn.backward" busy={busy.has(d.id)} disabled={disabled} onPress={() => onPutBack(d)} />
                </View>
              </View>
            );
          })}
        </Card>
        </Animated.View>
      ) : null}
    </View>
  );
}

// react-native-web pins every sticky heading at the top at once, piling them over each other and the list;
// iOS pushes each one away with the next, so only the app keeps them.
const STICKY_GROUPS = Platform.OS !== 'web';
