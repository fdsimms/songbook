import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Alert, Platform, Pressable, ScrollView, Text, useWindowDimensions, View, type NativeScrollEvent, type NativeSyntheticEvent } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { SongAudio } from '../../../modules/song-audio';
import { isCover, ownTakes, referenceTakes } from '../../core/cover';
import { addTake, clipsUsingTake, editTake } from '../../core/song';
import { daysLeft, deleteTakes, expiredTakes, forgetDeleted, restoreTake } from '../../core/trash';
import { newId } from '../../core/id';
import { timeOfDay } from '../../core/dates';
import { recoveredTakeName, strayOffer } from '../../core/recovery';
import { compareChoices, switchPosition } from '../../core/compare';
import { errorDetail } from '../../core/failure';
import { loudPlaces } from '../../core/levels';
import { clipGain, formatTime } from '../../core/timeline';
import { chooseGroups, groupNote, groupTakes, isGroupOpen, latestTakeId, SEARCH_FROM, shownTakes, takeMatches, type TakeGroup } from '../../core/takeGroups';
import type { DeletedTake, Song, Take } from '../../core/types';
import { PEAK_BUCKET, usePeaks } from '../../state/peaks';
import { canPickFromMusicLibrary, pickReference } from '../../state/musicLibrary';
import { skippedMessage, splitPicked } from '../../core/pickedAudio';
import { canPickAudioFiles, importAsTakes, pickAudioFiles } from '../../state/pickAudio';
import { shareTake } from '../../state/share';
import type { Storage } from '../../state/storage';
import type { Transport } from '../../state/useTransport';
import { HelpLabel } from './EffectParts';
import { Body, Button, Card, Chip, Chips, Divider, Empty, Field, Icon, IconButton, Label, PanelHeader, pressedRow, SearchField } from '../kit';
import { dim, radius, size, space, stroke, tabular, useColors, useContentMax, useSongLayout, weight } from '../theme';
import { COLUMN, deskPanes, sheetPlacement } from '../../core/layout';
import { useApp } from '../../state/AppState';
import { PanelDock } from './PanelDock';
import { useDrumInspector, useReportInspectorShown } from './DrumInspector';
import { Waveform } from '../Waveform';
import { InputMeters } from './InputMeters';
import { NameField } from '../NameField';
import { TakeMarks } from './TakeMarks';
import { AddedToTrack, useAddToTrack } from './AddedToTrack';
import { DayLine, GroupHeader, LatestBadge, ShowMore, withDays } from './TakeGroups';
import { TakeVersions } from './TakeVersions';
import { SongHint } from '../HintNote';
import { PaintList, SelectBar, SelectionDot, SwipeToSelect, useRowSelection } from '../RowSelection';
import { jobTitle, runningOnTake } from '../../core/jobs';
import { useJobs } from '../../state/jobs';
import { WriteDown } from './WriteDown';
import { useTrackColor } from './trackColor';
import type { Change } from '../../state/useSong';
import Animated from 'react-native-reanimated';
import { appear } from '../motion';

/**
 * Every recording made for the song, newest first, like a voice memo list, with the big record
 * button at the bottom. A take can be played, starred, renamed, put on a track in Layers, written down
 * as lyrics, turned into a synth version or a pad (a new take), or deleted. A moment can be marked while a take records or plays (src/core/marks.ts).
 * Once any take is starred, the list can be narrowed to the starred ones. Swiping a take left starts picking
 * several to delete together (TakeSelection.tsx).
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
  /** The list's scroll, for the song's band to fold by (`useBandFold`). */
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
  const drumInspector = useDrumInspector();
  const dock = sheetPlacement(win, pane, settings.deskInspector, settings.panelSize, deskPanes(win.width, { lyrics: settings.deskLyrics, inspector: settings.deskInspector }, settings.deskWidths, drumInspector).inspector.size);
  const inspector = split && dock.edge === 'right';
  const [open, setOpen] = useState<string | null>(startOpen ?? null);
  const { added, addToTrack } = useAddToTrack(change);
  // A take picked in Spotlight while the tab is already showing opens too.
  useEffect(() => {
    if (!startOpen) return;
    setOpen(startOpen);
    // Its group opens, and shows every take, so the row is there to open.
    const group = groupTakes(song, ownTakes(song)).find((g) => g.takes.some((t) => t.id === startOpen));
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
  const pair = comparing ? comparing.map((id) => song.takes.find((t) => t.id === id)).filter((t): t is Take => !!t) : [];
  // Files of deleted takes, kept until the song without them is saved: not strays meanwhile.
  const deleting = useRef(new Set<string>());
  const anyStarred = ownTakes(song).some((t) => t.starred);
  // Unstarring the last starred take shows every take again, rather than an empty list.
  const onlyStarred = starredOnly && anyStarred;
  // Typed into the search box (shown from `SEARCH_FROM` takes): narrows the list to takes whose name or note has it.
  const [query, setQuery] = useState('');
  const searching = query.trim() !== '';
  const takes = ownTakes(song).reverse().filter((t) => (!onlyStarred || t.starred) && takeMatches(t, query));
  const references = referenceTakes(song);
  // The list by track (src/core/takeGroups.ts). Whether a group starts open counts every take, so narrowing the list doesn't open or close them.
  const groups = groupTakes(song, takes);
  const allGroups = groupTakes(song, ownTakes(song));
  // The take recorded last, marked in its row, or on its group's header while the group is closed.
  const latestId = latestTakeId(ownTakes(song));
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
  // References are picked the same way, in their own card, and deleted together with the takes.
  // Only the takes on screen count: a take in a closed group, or one "Show more" hasn't opened, is never picked or deleted unseen.
  const rows = [...references, ...listed.flatMap((l) => l.shown)];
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

  const renderTake = (take: Take, selectable = false, compact = false) => {
    const row = (
    <TakeRow
      song={song}
      take={take}
      latest={take.id === latestId}
      compact={compact}
      open={open === take.id}
      inspector={inspector}
      onToggle={() => setOpen(open === take.id ? null : take.id)}
      playing={transport.playingTakeId === take.id}
      playhead={transport.playingTakeId === take.id ? transport.takePosition : null}
      disabled={recording}
      onPlay={() => (transport.playingTakeId === take.id ? void transport.stop() : void transport.playTake(take))}
      onPlayFrom={(at) => void transport.playTake(take, at)}
      onMark={transport.mark}
      onCompare={(otherId) => {
        setComparing([take.id, otherId]);
        setOpen(null);
      }}
      change={change}
      onAddToTrack={addToTrack}
      onDelete={() => void trash([take])}
      storage={storage}
      selecting={selectable && selecting}
      picked={selection.ids.has(take.id)}
      onPick={() => selection.toggle(take.id)}
      onStartSelecting={selectable && !recording ? () => startSelecting(take) : undefined}
    />
    );
    if (!selectable) return row;
    // Stays mounted while selecting (the gesture is only switched off), so starting it doesn't remount the row.
    return (
      <SwipeToSelect enabled={!selecting && !recording && open !== take.id} onSelect={() => startSelecting(take)}>
        {row}
      </SwipeToSelect>
    );
  };

  function startSelecting(take: Take) {
    setOpen(null);
    selection.start(take.id);
  }

  // Each group is a header and, when open, its card of takes: both direct children of the ScrollView, so the header can stick.
  // `lead` counts what the ScrollView shows before the groups, in the order it shows them below: change one, change the other.
  const lead =
    // The note at the top (SongHint) is a child whether or not it shows.
    1 +
    (strays.length > 0 ? 1 : 0) +
    (pair.length === 2 ? 1 : 0) +
    (canPickAudioFiles ? 1 : 0) +
    (canPickFromMusicLibrary ? 1 : 0) +
    (references.length > 0 ? 1 : 0) +
    (ownTakes(song).length >= SEARCH_FROM || searching ? 1 : 0) +
    (ownTakes(song).length > 0 ? 1 : 0);
  const stickyAt: number[] = [];
  const groupItems: React.ReactNode[] = [];
  for (const { group, open: groupIsOpen, shown, hidden } of listed) {
    stickyAt.push(lead + groupItems.length);
    groupItems.push(
      <GroupHeader
        key={`head-${group.id}`}
        name={group.name}
        note={groupNote(group)}
        count={group.takes.length}
        hasLatest={group.takes.some((t) => t.id === latestId)}
        color={group.trackIndex < 0 ? null : trackColor(song, song.tracks[group.trackIndex]).block}
        open={groupIsOpen}
        onToggle={() => chooseGroup([group.id], !groupIsOpen)}
      />,
    );
    if (!groupIsOpen) continue;
    groupItems.push(
      <View key={`takes-${group.id}`} style={{ marginTop: -space.sm }}>
        <PaintList enabled={selecting} picked={selection.ids} setPicked={selection.set} onPainting={selection.setPainting}>
          {(rowLayout) => (
            <Card>
              {withDays(shown).map(({ take, day }, i) => (
                <View key={take.id} onLayout={rowLayout(take.id)}>
                  {i > 0 ? <Divider inset={space.lg} /> : null}
                  {day ? <DayLine day={day} /> : null}
                  {renderTake(take, true, !group.playing.includes(take.id))}
                </View>
              ))}
              {hidden > 0 ? (
                <>
                  <Divider inset={space.lg} />
                  <ShowMore hidden={hidden} onPress={() => setShowAll((all) => ({ ...all, [group.id]: true }))} />
                </>
              ) : null}
            </Card>
          )}
        </PaintList>
      </View>,
    );
  }

  const openTake = inspector && open ? rows.find((t) => t.id === open) ?? null : null;
  useReportInspectorShown(!!openTake);

  return (
    <View style={{ flex: 1, flexDirection: inspector ? 'row' : 'column' }} onLayout={(e) => setPane({ width: e.nativeEvent.layout.width, height: e.nativeEvent.layout.height })}>
      <View style={{ flex: 1 }}>
      <ScrollView onScroll={onScroll} scrollEventThrottle={32} automaticallyAdjustKeyboardInsets keyboardShouldPersistTaps="handled" scrollEnabled={!selection.painting} stickyHeaderIndices={STICKY_GROUPS ? stickyAt : undefined} contentContainerStyle={{ padding: space.lg, paddingTop: split ? space.lg : space.sm, gap: space.md, maxWidth: columnMax, width: '100%', alignSelf: 'center' }}>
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
        {references.length > 0 ? (
          <View style={{ gap: space.sm }}>
            <HelpLabel name="Reference" text="Speed and key work on a reference, like a take. Put it on a track to loop a section with it, or to compare your mix with it. It stays out of Share mix.">
              <Label>Reference</Label>
            </HelpLabel>
            <PaintList enabled={selecting} picked={selection.ids} setPicked={selection.set} onPainting={selection.setPainting}>
              {(rowLayout) => (
                <Card>
                  {withDays(references).map(({ take, day }, i) => (
                    <View key={take.id} onLayout={rowLayout(take.id)}>
                      {i > 0 ? <Divider inset={space.lg} /> : null}
                      {day ? <DayLine day={day} /> : null}
                      {renderTake(take, true)}
                    </View>
                  ))}
                </Card>
              )}
            </PaintList>
          </View>
        ) : null}
        {ownTakes(song).length >= SEARCH_FROM || searching ? <SearchField value={query} onChangeText={setQuery} placeholder="Search takes" label="Search takes" /> : null}
        {ownTakes(song).length > 0 ? (
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm, minHeight: 32 }}>
            <Text style={{ flex: 1, color: c.inkSoft, fontSize: size.small, fontWeight: weight.medium }}>
              {onlyStarred ? `${takes.length} starred` : takes.length === 1 ? '1 take' : `${takes.length} takes`}
            </Text>
            {groups.length > 1 && !searching ? (
              <Button kind="ghost" small title={listed.some((l) => l.open) ? 'Collapse all' : 'Expand all'} onPress={() => chooseGroup(allGroups.map((g) => g.id), !listed.some((l) => l.open))} />
            ) : null}
            {anyStarred ? <Chip title="Starred" icon={onlyStarred ? 'star.fill' : 'star'} fallback="★" on={onlyStarred} onPress={() => setStarredOnly(!onlyStarred)} /> : null}
          </View>
        ) : null}
        {takes.length === 0 && references.length > 0 && !searching ? null : takes.length === 0 && searching ? (
          <Body soft>{`No takes match "${query.trim()}".`}</Body>
        ) : takes.length === 0 && !recording ? (
          <Empty icon="waveform" fallback="∿" title="No takes yet" body="Tap Record to record an idea. Every recording for this song is kept here." />
        ) : (
          groupItems
        )}
        {song.deletedTakes && song.deletedTakes.length > 0 ? <RecentlyDeleted deleted={song.deletedTakes} disabled={recording} onPutBack={(d) => void putBack(d)} /> : null}
      </ScrollView>
      <AddedToTrack added={added} onShow={onShowClip} />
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
      {openTake ? (
        <PanelDock key={openTake.id} edge="right" extent={dock.size} range={dock.range} fixed onResize={() => {}} onClose={() => setOpen(null)}>
          <TakeDetails
            song={song}
            take={openTake}
            storage={storage}
            change={change}
            disabled={recording}
            marks={{ onPlayFrom: (at) => void transport.playTake(openTake, at) }}
            onCompare={(otherId) => {
              setComparing([openTake.id, otherId]);
              setOpen(null);
            }}
            onAddToTrack={addToTrack}
            onDelete={() => void trash([openTake])}
            onClose={() => setOpen(null)}
          />
        </PanelDock>
      ) : null}
    </View>
  );
}

function TakeRow({
  song,
  take,
  latest,
  compact,
  open,
  inspector,
  onToggle,
  playing,
  playhead,
  disabled,
  onPlay,
  onPlayFrom,
  onMark,
  onCompare,
  onAddToTrack,
  change,
  onDelete,
  storage,
  selecting,
  picked,
  onPick,
  onStartSelecting,
}: {
  song: Song;
  take: Take;
  /** The song's most recently recorded take: it gets a "Latest" pill and an edge. */
  latest: boolean;
  /** A take no track plays right now, in a group: just its row, with no waveform until it is opened or played. */
  compact: boolean;
  open: boolean;
  /** A roomy window's inspector holds the open take's details (`TakeDetails`), so the row only shows that it's the open one. */
  inspector: boolean;
  onToggle: () => void;
  playing: boolean;
  playhead: number | null;
  disabled: boolean;
  onPlay: () => void;
  onPlayFrom: (at: number) => void;
  onMark: () => void;
  onCompare: (otherId: string) => void;
  onAddToTrack: (take: Take) => void;
  change: Change;
  onDelete: () => void;
  storage: Storage | null;
  /** Picking takes to delete together: the dot replaces the star, and a tap picks instead of opening the row. */
  selecting: boolean;
  picked: boolean;
  onPick: () => void;
  /** Starts picking with this take; absent where a take can't be picked (a reference, or while recording). */
  onStartSelecting?: () => void;
}) {
  const c = useColors();
  const [width, setWidth] = useState(0);
  const path = storage ? storage.library.path(song.id, take.file) : null;
  const showWave = !compact || open || playing;
  // A compact row reads no file until it's opened or played: a long list of takes would otherwise decode a waveform for each.
  const peaks = usePeaks(showWave ? path : null, storage?.ensureDownloaded ?? noDownload);
  const loud = useMemo(() => (peaks ? loudPlaces(peaks, PEAK_BUCKET) : []), [peaks]);
  const edit = (changes: Parameters<typeof editTake>[2]) => change((s) => editTake(s, take.id, changes, new Date()));
  // Work on this take (src/state/jobs.ts), shown here while the row is closed; its open row shows it itself.
  const working = runningOnTake(useJobs(), song.id, take.id);

  // Inline on a phone; in the inspector, beside the list, in a roomy window.
  const inline = open && !inspector;
  // The name is what's tapped, but the whole row lights up under the finger, as every list's rows do.
  const [pressing, setPressing] = useState(false);
  return (
    <View style={{ paddingVertical: space.md, paddingHorizontal: space.lg, gap: space.sm, backgroundColor: pressedRow(c, pressing, open && inspector ? c.fill : 'transparent') }}>
      {latest ? <View style={{ position: 'absolute', left: 0, top: 0, bottom: 0, width: 4, backgroundColor: c.accent }} /> : null}
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.md }}>
        <IconButton
          icon={playing ? 'stop.fill' : 'play.fill'}
          label={playing ? `Stop ${take.name}` : `Play ${take.name}`}
          onPress={onPlay}
          disabled={disabled}
          color={playing ? c.onAccent : c.accent}
          background={playing ? c.accent : c.accentSoft}
          diameter={40}
          fallback={playing ? '■' : '▶'}
        />
        <Pressable
          onPress={selecting ? onPick : onToggle}
          onPressIn={() => setPressing(true)}
          onPressOut={() => setPressing(false)}
          style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: space.sm }}
          accessibilityRole={selecting ? 'checkbox' : 'button'}
          accessibilityState={selecting ? { checked: picked } : { expanded: open }}
          accessibilityHint={selecting ? undefined : open ? 'Hides the options for this take' : 'Shows the options for this take'}
          // The swipe has no equivalent for VoiceOver, so the same thing is an action on the row.
          accessibilityActions={!selecting && onStartSelecting ? [{ name: 'select', label: 'Select to delete' }] : undefined}
          onAccessibilityAction={(e) => e.nativeEvent.actionName === 'select' && onStartSelecting?.()}
        >
          <View style={{ flex: 1, gap: space.xxs }}>
            <Text numberOfLines={1} style={{ color: c.ink, fontSize: size.body, fontWeight: weight.semibold }}>
              {take.name}
            </Text>
            {/* The day is the heading over the day's takes (`DayLine`), so a row says only its time; Latest sits before it, leaving the name the row. */}
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm }}>
              {latest ? <LatestBadge /> : null}
              <Text style={{ color: c.inkFaint, fontSize: size.small }}>{timeOfDay(take.recordedAt)}</Text>
            </View>
          </View>
          <Text style={{ color: c.inkSoft, fontSize: size.small, ...tabular }}>{formatTime(take.duration)}</Text>
          {selecting ? null : inspector ? <Icon name="chevron.right" color={open ? c.ink : c.inkFaint} size={12} fallback="›" /> : <Icon name={open ? 'chevron.up' : 'chevron.down'} color={c.inkFaint} size={12} fallback={open ? '⌃' : '⌄'} />}
        </Pressable>
        {playing ? <IconButton icon="flag" label="Mark this moment" color={c.accent} onPress={onMark} fallback="⚑" /> : null}
        {selecting ? (
          <View style={{ width: 40, alignItems: 'center' }}>
            <SelectionDot picked={picked} />
          </View>
        ) : (
          <IconButton
            icon={take.starred ? 'star.fill' : 'star'}
            label={take.starred ? 'Unstar' : 'Star'}
            color={take.starred ? c.accent : c.inkFaint}
            onPress={() => edit({ starred: !take.starred })}
            fallback={take.starred ? '★' : '☆'}
          />
        )}
      </View>
      {showWave ? (
        <View onLayout={(e) => setWidth(e.nativeEvent.layout.width)}>
          <Waveform
            peaks={peaks}
            bucket={PEAK_BUCKET}
            offset={0}
            length={take.duration}
            width={width}
            height={28}
            color={c.inkFaint}
            gain={clipGain({}, take)}
            marks={take.marks?.map((m) => m.at)}
            markColor={c.accent}
            playhead={playhead}
            playheadColor={c.playhead}
            clipColor={c.record}
          />
        </View>
      ) : null}
      {loud.length > 0 ? (
        <Pressable
          accessibilityRole="button"
          accessibilityHint="Plays from the first place it was too loud"
          disabled={disabled}
          onPress={() => onPlayFrom(Math.max(0, loud[0] - 1))}
          style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: space.xs, opacity: pressed ? dim.pressed : 1 })}
        >
          <Icon name="exclamationmark.triangle" color={c.record} size={13} fallback="!" />
          <Text style={{ color: c.inkSoft, fontSize: size.small }}>{loud.length === 1 ? 'Too loud in one place, so it may sound distorted there' : `Too loud in ${loud.length} places, so it may sound distorted there`}</Text>
        </Pressable>
      ) : null}
      <TakeMarks take={take} editing={inline} change={change} onPlayFrom={onPlayFrom} disabled={disabled} />
      {!inline && working ? (
        <View style={{ gap: space.xs }}>
          <Text style={{ color: c.inkSoft, fontSize: size.small }}>{jobTitle(working)}</Text>
          <View style={{ height: 3, borderRadius: radius.xxs, backgroundColor: c.fill }}>{working.done !== null ? <View style={{ width: `${working.done * 100}%`, height: 3, borderRadius: radius.xxs, backgroundColor: c.accent }} /> : null}</View>
        </View>
      ) : null}
      {take.note && !inline ? <Body soft>{take.note}</Body> : null}
      {inline ? <TakeDetails song={song} take={take} storage={storage} change={change} disabled={disabled} peaks={peaks} onCompare={onCompare} onAddToTrack={onAddToTrack} onDelete={onDelete} /> : null}
    </View>
  );
}

/**
 * What can be done with a take once it's open: putting it on a track, sharing and deleting it first, then the
 * versions to make from it, its name and note, writing it down and comparing it. Under its row on a phone; in the
 * inspector in a roomy window, with its marks (which the row shows inline on a phone) and a header to close it.
 */
function TakeDetails({
  song,
  take,
  storage,
  change,
  disabled,
  peaks: rowPeaks,
  marks,
  onCompare,
  onAddToTrack,
  onDelete,
  onClose,
}: {
  song: Song;
  take: Take;
  storage: Storage | null;
  change: Change;
  disabled: boolean;
  /** The row's waveform, when it's under the row; the inspector reads its own (kept for the session, so not read twice). */
  peaks?: number[] | null;
  /** In the inspector: its marks, to name and delete them there. */
  marks?: { onPlayFrom: (at: number) => void };
  onCompare: (otherId: string) => void;
  onAddToTrack: (take: Take) => void;
  onDelete: () => void;
  /** In the inspector: closes it. */
  onClose?: () => void;
}) {
  const ownPeaks = usePeaks(rowPeaks === undefined && storage ? storage.library.path(song.id, take.file) : null, storage?.ensureDownloaded ?? noDownload);
  const peaks = rowPeaks === undefined ? ownPeaks : rowPeaks;
  const edit = (changes: Parameters<typeof editTake>[2]) => change((s) => editTake(s, take.id, changes, new Date()));

  function confirmDelete() {
    const used = clipsUsingTake(song, take.id);
    if (Platform.OS === 'web') return onDelete();
    const kept = 'You can put it back from Recently Deleted, under the takes, for 30 days.';
    Alert.alert(
      `Delete "${take.name}"?`,
      used > 0 ? `Its ${used === 1 ? 'clip' : `${used} clips`} on the Tracks tab will be removed too. ${kept}` : kept,
      [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Delete', style: 'destructive', onPress: onDelete },
      ],
    );
  }

  return (
    <>
      {onClose ? <PanelHeader kind="Take" title={take.name} onClose={onClose} /> : null}
      {marks ? <TakeMarks take={take} editing change={change} onPlayFrom={marks.onPlayFrom} disabled={disabled} /> : null}
      <View style={{ gap: space.md, marginTop: onClose ? space.md : space.xs }}>
        <View style={{ flexDirection: 'row', gap: space.sm, flexWrap: 'wrap' }}>
          <Button title="Add to a track" icon="square.stack.3d.up" onPress={() => onAddToTrack(take)} />
          {/* Someone else's recording never leaves the app (src/core/cover.ts). */}
          {take.reference ? null : (
            <Button
              title="Share"
              icon="square.and.arrow.up"
              disabled={!storage}
              onPress={() =>
                storage &&
                void shareTake(song, take, storage).catch((e: unknown) => Alert.alert(`Couldn't share ${take.name}`, errorDetail(e)))
              }
            />
          )}
          <Button title="Delete" icon="trash" kind="danger" onPress={confirmDelete} disabled={disabled} />
        </View>
        <View style={{ gap: space.xsm }}>
          <Label>Make a new version</Label>
          <TakeVersions song={song} take={take} peaks={peaks} storage={storage} change={change} disabled={disabled} tab="takes" />
        </View>
        <NameField key={take.id} value={take.name} onName={(name) => edit({ name })} placeholder="e.g. Chorus idea" />
        <Field label="Note" optional value={take.note} onChangeText={(note) => edit({ note })} placeholder="e.g. Good feel, flat on the high note" multiline />
        <WriteDown song={song} take={take} storage={storage} change={change} tab="takes" />
        {compareChoices(song.takes, take).length > 0 ? (
          <View style={{ gap: space.xs }}>
            <Label>Compare with</Label>
            <Chips options={compareChoices(song.takes, take).map((t) => ({ value: t.id, title: t.name }))} value={null} onPick={onCompare} label={(name) => `Compare ${take.name} with ${name}`} />
          </View>
        ) : null}
      </View>
    </>
  );
}

const noDownload = async () => undefined;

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
          return (
            <Pressable
              key={t.id}
              accessibilityRole="button"
              accessibilityState={{ selected: on }}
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
              <Text numberOfLines={1} style={{ color: on ? c.onAccent : c.ink, fontSize: size.body, fontWeight: weight.semibold }}>
                {t.name}
              </Text>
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
function RecentlyDeleted({ deleted, disabled, onPutBack }: { deleted: DeletedTake[]; disabled: boolean; onPutBack: (d: DeletedTake) => void }) {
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
                  <Button title="Put back" icon="arrow.uturn.backward" disabled={disabled} onPress={() => onPutBack(d)} />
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

/** The big record button, the running time and the level meter. */
function RecordBar({ transport, bottom }: { transport: Transport; bottom: number }) {
  const c = useColors();
  const recording = transport.mode === 'recording';
  return (
    <View
      style={{
        alignItems: 'center',
        gap: space.sm,
        paddingTop: space.md,
        paddingBottom: Math.max(bottom, space.md),
        borderTopWidth: 1,
        borderTopColor: c.border,
        backgroundColor: c.surface,
      }}
    >
      {recording ? (
        <>
          <Text style={{ color: c.ink, fontSize: size.title, fontWeight: weight.semibold, ...tabular }}>{formatTime(Math.max(0, transport.position))}</Text>
          <Meter level={transport.level} tooLoud={transport.tooLoud} />
          <MarkButton transport={transport} />
        </>
      ) : null}
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={recording ? 'Stop recording' : 'Record a take'}
        onPress={() => (recording ? void transport.stop() : void transport.recordTake())}
        style={({ pressed }) => ({
          width: 72,
          height: 72,
          borderRadius: radius.pill,
          borderWidth: stroke.ring * 2,
          borderColor: c.border,
          alignItems: 'center',
          justifyContent: 'center',
          opacity: pressed ? dim.pressed : 1,
        })}
      >
        <View style={{ width: recording ? 28 : 54, height: recording ? 28 : 54, borderRadius: recording ? radius.xs : radius.pill, backgroundColor: c.record }} />
      </Pressable>
      {!recording ? <Text style={{ color: c.inkSoft, fontSize: size.small }}>Record a take</Text> : null}
      {!transport.available ? (
        <View style={{ flexDirection: 'row', gap: space.xs, alignItems: 'center', paddingHorizontal: space.lg }}>
          <Icon name="info.circle" color={c.inkFaint} size={14} fallback="i" />
          <Text style={{ color: c.inkFaint, fontSize: size.tiny }}>Recording works in the iPhone and Mac app.</Text>
        </View>
      ) : null}
    </View>
  );
}

/** "Mark this moment" while recording, and how many have been marked; the take gets them when it's saved. */
export function MarkButton({ transport }: { transport: Transport }) {
  const c = useColors();
  const n = transport.marksMade;
  return (
    <View style={{ alignItems: 'center', gap: space.xxs }}>
      <Button title="Mark this moment" icon="flag" kind="ghost" onPress={transport.mark} />
      {n > 0 ? <Text style={{ color: c.inkSoft, fontSize: size.small }}>{n === 1 ? '1 moment marked' : `${n} moments marked`}</Text> : null}
    </View>
  );
}

/**
 * The microphone's level, so a too-quiet or clipping take shows while it records. While it has been
 * too loud lately (src/core/levels.ts `heardLevel`), a line under it says so.
 */
export function Meter({ level, tooLoud, inputs }: { level: number; tooLoud: boolean; inputs?: { label: string; short: string; level: number }[] }) {
  const c = useColors();
  const shown = Math.min(1, Math.sqrt(level));
  return (
    <View style={{ alignItems: 'center', gap: space.xs }}>
      {inputs && inputs.length > 0 ? (
        <InputMeters meters={inputs} />
      ) : (
        <View style={{ width: 200, height: 6, borderRadius: radius.pill, backgroundColor: c.fill, overflow: 'hidden' }}>
          <View style={{ width: `${shown * 100}%`, height: 6, backgroundColor: level > 0.95 ? c.record : c.accent }} />
        </View>
      )}
      {tooLoud ? (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.xs, paddingHorizontal: space.lg }}>
          <Icon name="exclamationmark.triangle.fill" color={c.record} size={13} fallback="!" />
          <Text style={{ flexShrink: 1, color: c.record, fontSize: size.small, fontWeight: weight.medium }}>Too loud. Move back from the microphone or sing softer.</Text>
        </View>
      ) : null}
    </View>
  );
}
