import { Stack, useIsFocused, useRouter } from 'expo-router';
import React, { useCallback, useContext, useEffect, useRef, useState } from 'react';
import { armedOn } from '../../core/arming';
import { Alert, Platform, ScrollView, useWindowDimensions, View, type HostInstance, type ScrollViewInstance } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useApp } from '../../state/AppState';
import { useShakeToUndo } from '../../state/useShakeToUndo';
import { useTapToUndo } from '../../state/useTapToUndo';
import { useKeyCommands } from '../../state/keyCommands';
import { useDiscardUntouched } from '../../state/useDiscardUntouched';
import { useSong } from '../../state/useSong';
import { useSongCommands } from '../../state/songCommands';
import { isCover } from '../../core/cover';
import { NAME_THIS_SONG, needsName, UNTITLED } from '../../core/song';
import { useDrums } from '../../state/useDrums';
import { useNoteSound } from '../../state/useNoteSound';
import { useClean } from '../../state/useClean';
import { useTune } from '../../state/useTune';
import { usePluginFiles } from '../../state/plugins';
import { useLoopRange } from '../../state/useLoopRange';
import { useTransport } from '../../state/useTransport';
import { useHeldPeakFor } from '../../state/meters';
import { Button, Gone, Notice, UnreadSong } from '../kit';
import { useBandFold } from '../../state/useBandFold';
import { LayersPane, type LayerControls } from '../song/LayersPane';
import { DeskFrame, DeskStatus, DeskToolbar } from '../song/DeskTransport';
import { deskPanes } from '../../core/layout';
import { DeskDivider } from '../song/DeskDivider';
import { rangeLoop } from '../../core/loopRange';
import type { MenuItem } from '../MoreMenu';
import { LayerTransport } from '../song/LayerTransport';
import { LyricsDock, LyricsDockProvider } from '../song/LyricsDock';
import { LyricsPill } from '../song/LyricsPill';
import { useTypingHeld } from '../song/useLineTyping';
import { ChordDragProvider, ChordDrawer, DragScrollView } from '../song/ChordDrag';
import { LyricsPane } from '../song/LyricsPane';
import { PracticeBadge, PracticePanel } from '../song/Practice';
import { TunerPanel } from '../song/Tuner';
import { TakesPane } from '../song/TakesPane';
import { whereDeletedGo } from '../../core/deleted';
import { errorDetail } from '../../core/failure';
import { songColorOf } from '../../core/songColor';
import { HeaderButton, HeaderMenu, SongHeader, SongTabs } from '../ScreenHeader';
import { SongPageSkeleton } from '../skeletons/SongPage';
import { SongLyricsFont } from '../AppFont';
import { space, SongColorContext, useColors, useSongLayout, useTracksChrome } from '../theme';
import { PanelLayer, PanelsProvider } from '../FloatingPanel';
import { DeskReportsProvider, useDeskReports } from '../song/DeskReports';
import { SongUndoContext } from '../song/SongUndo';
import { HeardToasts } from '../song/HeardToasts';
import { TakenOutToast } from '../song/TakenOutToast';
import { UndoToast } from '../song/UndoToast';
import { openSpotlight } from '../Spotlight';
import type { SheetTarget, SongTarget } from '../../core/songSearch';
import { useSaidRecording } from '../song/useSaidRecording';
import { SongDetailsContext, SongDetailsSheet, SongSummary, type DetailsAt } from '../song/SongDetails';
import { useShareSong } from '../song/ShareSong';
import { songToastLift } from '../Toast';
import { NO_OTHER_PLAYING, OtherPlayingContext, OtherPlayingLine, useOtherPlayingLift } from '../OtherPlayingLine';

type Tab = 'lyrics' | 'takes' | 'layers';

/**
 * One song: its lyrics, its takes and its layers. On a phone, upright or sideways, they're three tabs;
 * in a roomy window (the Mac, an iPad; `songLayout`, src/core/layout.ts) it is laid out like a desktop
 * DAW: a toolbar with the transport, the lyrics in a sidebar on the left so the words are in view while
 * recording, Takes or Tracks beside them with an inspector at the right, and a status bar. A phone turned
 * sideways keeps the tabs, but its Lyrics tab shows Takes beside the words when it is wide enough (`lyricsBeside`).
 */
export function SongScreen({ id, startTab, startTake, mergedFrom }: { id: string; startTab?: 'takes' | 'layers'; /** The take whose row opens on the Takes tab (a job's bar or Activity entry opens it). */ startTake?: string; /** The title of a song just merged into this one (MergePicker), said at the top until dismissed. */ mergedFrom?: string }) {
  const c = useColors();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { split, slimBand, lyricsBeside } = useSongLayout();
  const win = useWindowDimensions();
  const chrome = useTracksChrome();
  const otherLift = useOtherPlayingLift(useContext(OtherPlayingContext));
  const { storage, songs, settings, updateSettings, refresh } = useApp();
  const known = songs.find((s) => s.id === id);
  const { song, missing, unread, saveError, saves, arrived, change, undo, redo, canUndo, canRedo, next, lastStep, flush, reload } = useSong(id);
  const focused = useIsFocused();
  // Coming back from the performance view shows what was added to To work on there.
  const wasFocused = useRef(focused);
  useEffect(() => {
    if (focused && !wasFocused.current) void reload();
    wasFocused.current = focused;
  }, [focused, reload]);
  const transport = useTransport({ song, change, storage, settings });
  useHeldPeakFor(id);
  // Leaving stops a recording, which is put in the song before anything decides the song was never
  // touched. The song or a take playing goes on (src/state/carried.ts).
  const stopNow = useRef(transport.leave);
  stopNow.current = transport.leave;
  const settled = useCallback(async () => {
    await stopNow.current();
    return flush();
  }, [flush]);
  useDiscardUntouched(id, storage, settled, refresh);
  useDrums(song, change, storage, transport.mode === 'recording');
  useNoteSound(song, change, storage, transport.mode === 'recording');
  useClean(song, change, storage, transport.mode !== 'stopped');
  useTune(song, change, storage, transport.mode === 'recording');
  usePluginFiles(song, storage);
  const [tab, setTabNow] = useState<Tab>(startTab ?? 'lyrics');
  // The lyrics draft being written in. Held here because leaving the Lyrics tab closes its pane.
  const [draftId, setDraftId] = useState<string | null>(null);
  const deskReports = useDeskReports();
  const [merged, setMerged] = useState(mergedFrom ?? null);
  // Scrolling a pane down folds the band's title into its button row; a pane just opened starts at its top.
  const bandFold = useBandFold();
  const setTab = (t: Tab) => {
    bandFold.reset();
    setTabNow(t);
  };
  // A part of the song picked in Spotlight (src/core/songSearch.ts): its tab, and what opens on it. `n`
  // counts the picks, so picking the same part again opens it again.
  const [focus, setFocus] = useState<{ target: Exclude<SongTarget, SheetTarget>; n: number } | null>(null);
  // Song details, a sheet over whichever tab shows (src/ui/song/SongDetails.tsx), and where it opened.
  const [details, setDetails] = useState<{ open: boolean; at: DetailsAt | null }>({ open: false, at: null });
  const openDetails = useCallback((at?: DetailsAt) => setDetails({ open: true, at: at ?? null }), []);
  const openPart = (target: SongTarget) => {
    if ('sheet' in target) {
      openDetails();
      return;
    }
    // A roomy window shows the lyrics in their sidebar beside Takes or Tracks, so a part of them leaves the
    // other side as it is, and shows the sidebar if it was hidden.
    if (split && target.tab === 'lyrics') {
      if (!settings.deskLyrics) void updateSettings({ deskLyrics: true });
    } else setTab(target.tab);
    setFocus((f) => ({ target, n: (f?.n ?? 0) + 1 }));
  };
  // The to-work-on list is at the end of the Lyrics tab, once it has drawn.
  useEffect(() => {
    // The lyrics font is in View, which the pane opens itself (`fontAt`).
    if (focus?.target.tab !== 'lyrics' || focus.target.at === 'font') return;
    const end = focus.target.at === 'workOn';
    const t = setTimeout(() => (end ? lyricsScroll.current?.scrollToEnd({ animated: true }) : lyricsScroll.current?.scrollTo({ y: 0, animated: true })), 100);
    return () => clearTimeout(t);
  }, [focus]);
  // Where a recording goes (a track, or a new one) and where it began: set on Layers, used by the record button on Lyrics too.
  const [armed, setArmed] = useState<string | 'new'>('new');
  const recordFrom = useRef(0);
  // The section Play and Record go round on Tracks (src/core/loop.ts): kept here, so a roomy window's toolbar plays it too.
  const [loopRange, setLoopRange] = useLoopRange(song, transport);
  // Tracks' own Record and Back to the start, for the toolbar of a roomy window (`LayerControls`).
  const layerControls = useRef<LayerControls | null>(null);
  // Whether the Tracks timeline is scrolled to its start, for the desk toolbar's Back to the start (LayersPane reports it).
  const [timelineAtStart, setTimelineAtStart] = useState(true);
  // Whether the Tracks keyboard or pads are recording, for the toolbar's Record.
  const [handRecording, setHandRecording] = useState(false);
  // Whether what was just played can be seen in its lane on Tracks (LayersPane reports it); a message offers it otherwise.
  const [heardLane, setHeardLane] = useState(false);
  const [practiceOpen, setPracticeOpen] = useState(false);
  const [tunerOpen, setTunerOpen] = useState(false);
  const lyricsScroll = useRef<ScrollViewInstance>(null);
  // Whether the lyrics are being typed on. Held here since the band and the transport make room for it, and so turning the phone, which moves the pane, leaves the cursor where it was.
  const typing = useTypingHeld();
  const lyricsContent = useRef<HostInstance>(null);
  // Scrolls the lyrics so a part that's started playing is in view, a little below the top.
  const reveal = useCallback((node: HostInstance) => {
    const content = lyricsContent.current;
    if (!content) return;
    node.measureLayout(content, (_x, y) => lyricsScroll.current?.scrollTo({ y: Math.max(0, y - space.xxl), animated: true }), () => undefined);
  }, []);

  // Running, or still saving a recording that just stopped: neither is a moment to leave or undo in.
  const busy = transport.busy;
  const running = transport.mode !== 'stopped';
  useSaidRecording(song, transport.mode);
  // Leaving mid-recording would cut the take short, and leaving while a take is still being saved would
  // leave a song that looks untouched; stop first. Playing goes on after leaving (src/state/carried.ts).
  // Undo and redo wait for the same moments, not for playback: edits made while the song plays (the
  // over-volume fix, a mixer slider) are undone while it plays too.
  const locked = transport.busy && transport.mode !== 'playing';
  // A shake offers undo and redo only while this song is showing and nothing is recording or saving.
  useShakeToUndo(settings.shakeToUndo && focused && !!song && !locked && (canUndo || canRedo), { undo: next.undo, redo: next.redo, onUndo: undo, onRedo: redo });

  // A two-finger tap undoes and a three-finger tap redoes, except while a recording runs or saves, where a touch is not one to act on.
  const tapUndo = useTapToUndo(settings.tapToUndo && focused && !!song && !locked && transport.mode !== 'recording', { canUndo, canRedo, onUndo: undo, onRedo: redo });

  const playOrStop = () => void (transport.mode === 'stopped' && !transport.stream.playing ? transport.playSong() : transport.stop());
  const recordTake = () => void (transport.mode === 'recording' ? transport.stop() : transport.recordTake());
  const switchMetronome = () => void updateSettings({ metronome: !settings.metronome });
  // Its key does what its button does (`useMetronomeButton`): with no tempo there's nothing to click, so it asks for one.
  const toggleMetronome = () => (song && !song.bpm ? openDetails('tempo') : switchMetronome());
  const undoKey = typing.on ? { beforeTyping: true } : { unlessTyping: true };
  // The Layers pane registers its own Space, R and ⌘R (looping, the armed track), which win while it shows.
  useKeyCommands(
    [
      { input: ' ', title: 'Play or stop', unlessTyping: true, run: playOrStop },
      { input: 'r', modifiers: ['command'], title: 'Record a take', run: recordTake },
      { input: 'escape', title: 'Stop', unlessTyping: true, run: () => void transport.stop() },
      { input: 'r', title: 'Record a take', unlessTyping: true, run: recordTake },
      { input: 'k', title: 'Metronome on or off', unlessTyping: true, run: toggleMetronome },
      // F for the flag it puts there: M mutes on the Tracks tab (src/ui/song/useTrackKeys.ts).
      { input: 'f', title: 'Mark this moment', unlessTyping: true, run: transport.mark },
      // In a text field, its own undo answers instead, except on the lyrics, which only the song's undo knows all of.
      { input: 'z', modifiers: ['command'], title: 'Undo', ...undoKey, run: () => !locked && undo() },
      { input: 'z', modifiers: ['command', 'shift'], title: 'Redo', ...undoKey, run: () => !locked && redo() },
      // The app's own Command-K, held back while recording as the search button is.
      { input: 'k', modifiers: ['command'], title: 'Search', run: () => !locked && openSpotlight() },
    ],
    // Not while another song is on top of this one ("Record an idea" opens one over it).
    { active: focused && !!song },
  );

  const share = useShareSong({ song, storage, settings, stop: transport.stop });

  function confirmDelete() {
    if (!song || !storage) return;
    const remove = async () => {
      await transport.stop();
      await flush();
      try {
        await storage.library.deleteSong(song.id);
      } catch (e) {
        Alert.alert("Couldn't delete the song", errorDetail(e));
        return;
      }
      await refresh();
      router.back();
    };
    if (Platform.OS === 'web') {
      void remove();
      return;
    }
    Alert.alert(`Delete "${song.title.trim() || UNTITLED}"?`, whereDeletedGo(1), [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Delete', style: 'destructive', onPress: () => void remove() },
    ]);
  }

  // Saved and stopped first: the merge reads this song from its file, then moves it to Recently Deleted.
  async function openMerge() {
    if (!song) return;
    await transport.stop();
    if (!(await flush())) return;
    router.push({ pathname: '/merge', params: { id: song.id } });
  }

  const lock = <Stack.Screen options={{ gestureEnabled: !locked }} />;
  // Saves first: the performance view reads the song from its file.
  const perform = () => song && void flush().then(() => router.push({ pathname: '/perform/[id]', params: { id: song.id } }));
  useSongCommands({ song, change, active: focused && !locked, playing: running, playOrStop, recordTake, openPractice: () => setPracticeOpen(true), openTuner: () => setTunerOpen(true), perform, print: () => void share.print(), share: share.open, merge: () => void openMerge(), playFrom: (at) => void transport.playSong(at, null), open: openPart });
  // The More menu, on the band on a phone and in the toolbar in a roomy window.
  const moreItems: MenuItem[] = song
    ? [
        { title: 'Share', icon: 'square.and.arrow.up' as const, disabled: locked, onPress: share.open },
        { title: 'Song details', icon: 'info.circle' as const, group: true, onPress: () => openDetails() },
        { title: 'Speed and key', icon: 'speedometer' as const, onPress: () => setPracticeOpen((o) => !o) },
        { title: 'Tuner', icon: 'tuningfork' as const, onPress: () => setTunerOpen(true) },
        { title: 'Perform', icon: 'music.mic' as const, onPress: perform },
        { title: 'Merge into another song', icon: 'arrow.triangle.merge' as const, group: true, disabled: busy, onPress: () => void openMerge() },
        { title: 'Delete song', icon: 'trash' as const, destructive: true, disabled: busy, onPress: confirmDelete },
      ]
    : [];
  const undoRedo = (
    <>
      <HeaderButton icon="arrow.uturn.backward" label="Undo" disabled={locked || !canUndo} onPress={undo} fallback="↶" />
      <HeaderButton icon="arrow.uturn.forward" label="Redo" disabled={locked || !canRedo} onPress={redo} fallback="↷" />
    </>
  );
  // While the lyrics are typed on, a phone gives them the band's height: only the way back, the title, Undo and Redo, and Done.
  const typingHere = typing.on && !split && tab === 'lyrics';
  const actions = !song ? null : typingHere ? (
    <>
      {undoRedo}
      <LyricsPill main title="Done" hint="Stops typing" onPress={() => typing.set(false)} />
    </>
  ) : (
    <>
      {/* Not while recording: a result would leave the screen, as Back would, which is hidden then too. */}
      <HeaderButton icon="magnifyingglass" label="Search" disabled={locked} onPress={openSpotlight} fallback="⌕" />
      {undoRedo}
      <HeaderMenu label="More" items={moreItems} />
    </>
  );
  // Folded on the Tracks tab on a phone, giving the timeline the height of the big title (src/core/layout.ts).
  const band = (tabs?: React.ReactNode) => (
    <SongHeader song={song} known={known} slim={slimBand} folded={!split && (typingHere || bandFold.folded || (tab === 'layers' && chrome.foldedBand))} title={!song ? '' : needsName(song) ? NAME_THIS_SONG : song.title.trim() || UNTITLED} onTitle={song && needsName(song) ? () => openDetails('title') : undefined} subtitle={(song && isCover(song) && song.artist?.trim()) || undefined} facts={song ? <SongSummary song={song} /> : undefined} art={song && isCover(song) && settings.appleMusic ? song.original?.artwork : undefined} actions={actions} lockBack={locked}>
      {typingHere ? null : tabs}
    </SongHeader>
  );

  const gone = unread ? (
    <UnreadSong why={unread} onRetry={() => void reload()} />
  ) : (
    <Gone what="song">
      <Button title="Open Recently Deleted" onPress={() => router.push('/deleted')} />
    </Gone>
  );
  if (missing || unread) {
    if (split) return <DeskFrame top={insets.top} bottom={insets.bottom}>{gone}</DeskFrame>;
    return (
      <View style={{ flex: 1 }}>
        {band()}
        {gone}
      </View>
    );
  }
  if (!song) return <SongPageSkeleton id={id} tab={tab} onTab={setTab} transport={transport} />;

  const { track: armedTrack, audio: audioTrack } = armedOn(song.tracks, armed);
  const loopSection = rangeLoop(loopRange);

  // A recording's message first; a save that keeps failing stays up until a save succeeds.
  const notice = transport.message ?? saveError ?? (merged ? `"${merged}" was merged into this song.` : null);
  // Above the transport: the bar under the tabs on a phone, the status bar in a roomy window.
  const toastBottom = insets.bottom + songToastLift(split) + otherLift;
  const toasts = (
    <>
      <HeardToasts songId={song.id} transport={transport} inLane={tab === 'layers' && heardLane} bottom={toastBottom} step={lastStep?.n} undoTop={next.top} disabled={locked} onKeep={() => void transport.listening.keep(audioTrack?.id ?? null)} onUndo={undo} />
      <UndoToast step={lastStep} bottom={toastBottom} disabled={locked} onUndo={undo} onRedo={redo} />
      <TakenOutToast songId={song.id} step={lastStep?.n} bottom={toastBottom} disabled={locked} recording={transport.mode === 'recording'} change={change} />
    </>
  );
  const message = notice ? <Notice text={notice} done={!transport.message && !saveError} onDismiss={transport.message ? transport.clearMessage : !saveError && merged ? () => setMerged(null) : undefined} style={{ marginHorizontal: space.lg, marginTop: space.sm }} /> : null;

  const practice = (
    <>
      {tunerOpen ? <TunerPanel busy={running} tuning={song.tuning} onDone={() => setTunerOpen(false)} /> : null}
      {practiceOpen ? (
        <PracticePanel transport={transport} songKey={song.key} onDone={() => setPracticeOpen(false)} />
      ) : (
        <PracticeBadge transport={transport} onPress={() => setPracticeOpen(true)} />
      )}
    </>
  );

  const detailsSheet = <>{share.sheet}<SongDetailsSheet open={details.open} at={details.at} onClose={() => setDetails((d) => ({ ...d, open: false }))} song={song} change={change} transport={transport} /></>;

  const lyrics = (
    <LyricsDockProvider>
    <ChordDragProvider change={change}>
    <DragScrollView
      ref={lyricsScroll}
      contentInsetAdjustmentBehavior="automatic"
      automaticallyAdjustKeyboardInsets
      onScroll={bandFold.onScroll}
      keyboardDismissMode="interactive"
      keyboardShouldPersistTaps="handled"
      contentContainerStyle={{ padding: space.lg, paddingBottom: space.xxl + insets.bottom }}
    >
      <View ref={lyricsContent} collapsable={false}>
        <LyricsPane song={song} change={change} draftId={draftId} setDraftId={setDraftId} saves={saves} arrived={arrived} settings={settings} updateSettings={updateSettings} transport={transport} reveal={reveal} fontAt={focus?.target.tab === 'lyrics' && focus.target.at === 'font' ? focus.n : undefined}
          showClip={(clip, at) => {
            transport.setPosition(at);
            openPart({ tab: 'layers', open: { kind: 'clip', id: clip, at } });
          }}
          onFontShown={() => setFocus(null)}
          held={typing}
        />
      </View>
    </DragScrollView>
    <ChordDrawer song={song} shown={settings.chordTray && !typing.on} />
    </ChordDragProvider>
    <LyricsDock />
    </LyricsDockProvider>
  );

  const recordingSide = (which: 'takes' | 'layers') =>
    which === 'takes' ? (
      <TakesPane song={song} change={change} flush={flush} transport={transport} storage={storage} startOpen={focus?.target.tab === 'takes' ? focus.target.take : startTake} onScroll={bandFold.onScroll} onShowClip={(id) => openPart({ tab: 'layers', open: { kind: 'clip', id, at: 0 } })} />
    ) : (
      <SongUndoContext.Provider value={locked || !canUndo ? null : undo}>
        <LayersPane song={song} change={change} transport={transport} storage={storage} settings={settings} updateSettings={updateSettings} armed={armed} setArmed={setArmed} recordFrom={recordFrom} loopRange={loopRange} setLoopRange={setLoopRange} controls={layerControls} onAtStart={setTimelineAtStart} onHandRecording={setHandRecording} onHeardLane={setHeardLane} onScroll={bandFold.onScroll} focus={focus?.target.tab === 'layers' ? { open: focus.target.open, n: focus.n } : null} />
      </SongUndoContext.Provider>
    );

  // A roomy window is laid out like a desktop DAW: the toolbar with the transport, the lyrics in a sidebar, Takes or
  // Tracks (each with its inspector) beside them, and the status bar (src/ui/song/DeskTransport.tsx).
  if (split) {
    const side: 'takes' | 'layers' = tab === 'layers' ? 'layers' : 'takes';
    const loop = side === 'layers' ? loopSection : null;
    const widths = deskPanes(win.width, { lyrics: settings.deskLyrics, inspector: settings.deskInspector }, settings.deskWidths);
    return (
      <SongColorContext.Provider value={songColorOf(song)}>
      <SongDetailsContext.Provider value={openDetails}>
      <DeskReportsProvider value={deskReports}>
      <PanelsProvider>
      <SongLyricsFont font={song.lyricsFont}>
        <View style={{ flex: 1 }} {...tapUndo} onMagicTap={playOrStop}>
          {lock}
          <View style={{ paddingTop: insets.top, backgroundColor: c.surface }}>
            <DeskToolbar
              song={song}
              known={known}
              transport={transport}
              view={side}
              onView={setTab}
              viewLocked={locked}
              lyricsShown={settings.deskLyrics}
              onLyrics={() => void updateSettings({ deskLyrics: !settings.deskLyrics })}
              inspectorShown={settings.deskInspector}
              onInspector={() => void updateSettings({ deskInspector: !settings.deskInspector })}
              drawerShown={settings.deskDrawer}
              onDrawer={() => void updateSettings({ deskDrawer: !settings.deskDrawer })}
              canUndo={!locked && canUndo}
              onUndo={undo}
              canRedo={!locked && canRedo}
              onRedo={redo}
              more={moreItems}
              lockBack={locked}
              loop={loop}
              metronome={settings.metronome}
              onMetronome={switchMetronome}
              onRecord={() => {
                if (side === 'takes') return void transport.recordTake();
                if (layerControls.current) return layerControls.current.record();
                recordFrom.current = transport.position;
                void transport.recordLayer(audioTrack ? audioTrack.id : null, loop);
              }}
              onBackToStart={() => layerControls.current?.toStart()}
              timelineAtStart={timelineAtStart}
              handRecording={handRecording}
            />
          </View>
          {message}
          {practice}
          <View style={{ flex: 1, flexDirection: 'row', position: 'relative' }}>
            {settings.deskLyrics ? <View style={{ width: widths.lyrics.size, borderRightWidth: 1, borderRightColor: c.border }}>{lyrics}</View> : null}
            <View style={{ flex: 1, minWidth: 0 }}>{recordingSide(side)}</View>
            {settings.deskLyrics ? <DeskDivider pane="lyrics" width={widths.lyrics.size} range={widths.lyrics.range} onResize={(w) => void updateSettings({ deskWidths: { ...settings.deskWidths, lyrics: w } })} onReset={() => void updateSettings({ deskWidths: { ...settings.deskWidths, lyrics: null } })} /> : null}
            {deskReports.inspectorShown ? <DeskDivider pane="inspector" bottom={deskReports.drawerHeight} width={widths.inspector.size} range={widths.inspector.range} onResize={(w) => void updateSettings({ deskWidths: { ...settings.deskWidths, inspector: w } })} onReset={() => void updateSettings({ deskWidths: { ...settings.deskWidths, inspector: null } })} /> : null}
          </View>
          <OtherPlayingLine background={c.surface} />
          <View style={{ paddingBottom: insets.bottom, backgroundColor: c.surface }}>
            <DeskStatus song={song} change={change} transport={transport} view={side} armedName={armedTrack ? armedTrack.name : 'a new track'} />
          </View>
          {toasts}
          {detailsSheet}
          <PanelLayer />
        </View>
      </SongLyricsFont>
      </PanelsProvider>
      </DeskReportsProvider>
      </SongDetailsContext.Provider>
      </SongColorContext.Provider>
    );
  }

  return (
    <SongColorContext.Provider value={songColorOf(song)}>
      <SongDetailsContext.Provider value={openDetails}>
      <SongLyricsFont font={song.lyricsFont}>
      <View style={{ flex: 1 }} {...tapUndo} onMagicTap={playOrStop}>
        {lock}
        {band(
          <SongTabs
            options={[
              { value: 'lyrics', label: 'Lyrics' },
              { value: 'takes', label: 'Takes' },
              { value: 'layers', label: 'Tracks' },
            ]}
            value={tab}
            onChange={setTab}
          />,
        )}
        {message}
        {practice}
        {tab !== 'lyrics' ? (
          recordingSide(tab)
        ) : lyricsBeside ? (
          <View style={{ flex: 1, flexDirection: 'row' }}>
            <View style={{ flex: 1, borderRightWidth: 1, borderRightColor: c.border }}>{lyrics}</View>
            {/* What else is playing shows once, over the transport under both. */}
            <OtherPlayingContext.Provider value={NO_OTHER_PLAYING}>
              <View style={{ flex: 1, paddingTop: space.sm }}>{recordingSide('takes')}</View>
            </OtherPlayingContext.Provider>
          </View>
        ) : (
          lyrics
        )}
        {/* Play and record from the words, the same bar as Layers; it records onto the track Layers has armed. */}
        {tab === 'lyrics' && !typing.on ? (
          <LayerTransport
            compact
            song={song}
            change={change}
            transport={transport}
            bottom={insets.bottom}
            armedName={audioTrack ? audioTrack.name : 'a new track'}
            loop={null}
            onBackToStart={() => undefined}
            timelineAtStart
            metronome={settings.metronome}
            onMetronome={switchMetronome}
            onRecord={() => {
              recordFrom.current = transport.position;
              void transport.recordLayer(audioTrack ? audioTrack.id : null, null);
            }}
            keys={null}
          />
        ) : null}
        {toasts}
        {detailsSheet}
      </View>
    </SongLyricsFont>
      </SongDetailsContext.Provider>
      </SongColorContext.Provider>
  );
}
