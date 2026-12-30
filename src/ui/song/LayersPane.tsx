import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { armedOn, recordWith } from '../../core/arming';
import { useTextScale } from '../AppFont';
import { SongHint } from '../HintNote';
import { useIsFocused } from 'expo-router';
import { PanResponder, Pressable, Text, useWindowDimensions, View, type HostInstance, type LayoutChangeEvent, type NativeScrollEvent, type NativeSyntheticEvent, type ScrollViewInstance } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { addSection, editSection, mixLoop, newSection } from '../../core/loop';
import { dragRange, grabRange, rangeIsOn, rangeLoop, rangeOver, type LoopRange, type RangeGrab } from '../../core/loopRange';
import { deskMiddle, deskPanes, editorLeaves, panelShare, panelSizeKey, sheetPlacement, trackColumn, trackColumns, tracksChrome, trackWidthOf, type TrackColumn } from '../../core/layout';
import { newDrumTrack } from '../../core/drums';
import { keysName } from '../../core/noteEntry';
import { newNoteTrack } from '../../core/noteTrack';
import { BeatPanel } from './BeatPanel';
import { NoteEntryPanel } from './NoteEntryPanel';
import { useTracksFromFiles } from './AddTracksFromFiles';
import { useMidiFile } from './MidiFileSheet';
import { NoteVoice } from './NoteVoice';
import { addTrack, editTrack, newTrack, nextTrackName } from '../../core/song';
import { steppedOn } from '../../core/detents';
import { snapToBar } from '../../core/loopFingers';
import { isSilenced } from '../../core/volume';
import { placeTop, rowPlace, rowTop, type RowPlace } from '../../core/trackRows';
import { pinchedHeight, pinchIsUpDown, trackRowHeight, TRACK_HEIGHTS, type TrackHeight } from '../../core/trackHeight';
import { useLoopFingers } from '../../state/useLoopFingers';
import { formatTime, gridLines, pinchedPps, playheadAt, rulerStep, scrollToKeep, songLength, stepPlayhead } from '../../core/timeline';
import type { Settings, Song, Track } from '../../core/types';
import { MergePanel } from './MergePanel';
import { AirPlayButton } from './AirPlayButton';
import { SharePanel } from './SharePanel';
import { SongReverbPanel } from './SongReverbPanel';
import { SongEchoPanel } from './SongEchoPanel';
import { WholeMixPanel } from './WholeMixPanel';
import { MixVersionsPanel } from './MixVersions';
import { MixCheckPanel } from './MixCheck';
import type { OpenFromCheck } from './MixFixes';
import { tracksViewFor } from '../../core/mixer';
import { ComparePanel } from './ComparePanel';
import { PhoneMixer, type MixerOpen } from './Mixer';
import { LineLanes, withPointAdded } from './OverTheSong';
import { shownLineKind, type LineKind } from '../../core/lines';
import { useClipBoard } from '../../state/clipboard';
import { useKeyCommands } from '../../state/keyCommands';
import type { Storage } from '../../state/storage';
import { stretchClip } from '../../state/stretch';
import type { Transport } from '../../state/useTransport';
import { Body, Button, Icon, pressPosition, Segmented, SMALL_BUTTON, Stepper, tap } from '../kit';
import { radius, size, space, tabular, useColors, useSongLayout } from '../theme';
import { ScopeSwitch, type PanelScope } from './ClipTrackScope';
import { TrackPanel } from './TrackPanel';
import type { PluginPlayback } from './Plugins';
import type { KeysPlayback, KeysRecorder } from '../../state/useRecordKeys';
import { EmptyInspector, INSPECTOR_SAYS, PanelDock } from './PanelDock';
import { useReportInspectorShown } from './DeskReports';
import { MoreMenu, type MenuItem } from '../MoreMenu';
import { linesMenuItem, snapMenuItems, SnapButton, snapValueOf } from './SnapButton';
import { snapGridFor } from '../../core/grid';
import { useLaneInView } from './useLaneInView';
import { useRowInView } from './useRowInView';
import { NotesLaneHeader, NotesLaneRow, NOTES_H, showsNotes } from './NotesLane';
import { TabLaneHeader, TabLaneRow, TAB_H, showsTab } from './TabLane';
import { DuckLane } from './Duck';
import { GroupLane } from './Groups';
import { NEW_ROW, TrackDragLayer, useTrackDrag } from './TrackDrag';
import { useGroupTracks } from './GroupTracksSheet';
import { groupOf, layerRows, membersOf } from '../../core/groups';
import { dropTrack } from '../../core/trackOrder';
import { ClipStrip, deleteClip, splitClipAt } from './ClipStrip';
import { ClipBlock, justDragged, type ClipMode } from './ClipBlock';
import { dropClips, duplicateOneClip, moveOneClip, trimClip } from './clipEdits';
import { ClipLiftHeader, ClipLiftLayer, useClipLift } from './ClipLift';
import { ColumnDrag } from './ColumnDrag';
import { ClipPanel } from './ClipPanel';
import { ClipsStrip, CopiedNote, copyToBoard, deletePicked, duplicatePicked, PasteButton, pasteFromBoard, PICKING_HINT } from './ClipPicking';
import { canPickClip, groupShift, moveClips, pickedClips, togglePicked } from '../../core/clipGroup';
import { useDuckLevels } from '../../state/levels';
import { moveSectionTo } from '../../core/arrange';
import { newId } from '../../core/id';
import { isMadeTrack } from '../../core/madeClips';
import { BarsPanel } from './BarsPanel';
import { SECTION_H, SectionLane, SectionLaneHeader, SectionPanel } from './Sections';
import { Playhead } from './Playhead';
import { SectionBar } from './SectionHandles';
import { useWordsLane, WordsLane, WordsLaneHeader } from './WordsLane';
import { useTrackColor } from './trackColor';
import { TrackAccent } from './TrackAccent';
import { TrackDock } from './TrackDock';
import { NewTrackSlot } from './NewTrackSlot';
import { headerWidths, NEW_ROW_H, NewTrackHeader, TrackHeader } from './TrackHeader';
import { HeardButtons, HeardClip, heardShown, offerShown } from './HeardClip';
import { backToStart, backToStartDisabled, carryOnWithLoop, LayerTransport, movePlayhead, PlayheadSteps, songIsPlaying } from './LayerTransport';
import { LANE_H, LaneHeaders, LaneRows } from './TakeLanes';
import { HeldScrollView, ScrollHoldContext, TimelineScrollContext, useHoldFlag, useScrollHold, type ScrollHolds, type TimelineScroll } from './ScrollHold';
import { lanesOf } from '../../core/comp';
import type { Change } from '../../state/useSong';
import type { LayersTarget } from '../../core/songSearch';
import { useLayersFocus, useTrackCommands } from './TrackCommands';
import { useTrackKeys } from './useTrackKeys';
import { DeskDrawer, useDrawer } from './DeskDrawer';
import type { NoteView } from './useNoteEntry';
import { EffectPanel } from './EffectPanel';
import { EffectsPanel } from './EffectsPanel';
import { RoomPanel } from './RoomPanel';
import type { ControlStep } from '../../core/effectOrder';
import { reopenSpotlight } from '../Spotlight';

/** What the song screen's toolbar does on Tracks in a roomy window: the same Record and Back to the start as `LayerTransport`. */
export type LayerControls = { record: () => void; toStart: () => void };

type Selection =
  | { kind: 'clip'; id: string }
  /** Several clips picked with Select, to copy, delete or move together (src/core/clipGroup.ts). */
  | { kind: 'clips'; ids: string[] }
  | { kind: 'track'; id: string }
  /** One of a track's effects alone (EffectPanel.tsx), or its Real room (RoomPanel.tsx), as Spotlight opens it. */
  | { kind: 'effect'; track: string; effect: ControlStep }
  | { kind: 'section'; id: string }
  | { kind: 'merge'; id: string }
  | { kind: 'songReverb' }
  | { kind: 'songEcho' }
  | { kind: 'wholeMix' }
  | { kind: 'compare' }
  | { kind: 'mixVersions' }
  | { kind: 'mixCheck' }
  | { kind: 'bars' }
  | null;

/** A track's name tapped: its panel, or shut again; with one effect open alone, that effect on the tapped track instead. */
function pickTrack(selection: Selection, id: string): Selection {
  if (selection?.kind === 'effect') return selection.track === id ? null : { ...selection, track: id };
  return selection?.kind === 'track' && selection.id === id ? null : { kind: 'track', id };
}

/** The loop strip along the top of the ruler, where the loop range is drawn and dragged, and the ruler's numbers below it. */
export const RANGE_STRIP_H = 12;
export const RULER_H = 28 + RANGE_STRIP_H;
/** How close to an end of the loop range (in points) a touch on the strip takes hold of it, wider than the bar is tall so a finger finds it. */
const RANGE_REACH = 16;
const MIN_PPS = 4;
const MAX_PPS = 200;

/**
 * The layered arrangement: one row per track, each clip drawn where it plays, a playhead, and the
 * transport. Recording goes onto the track whose record button is on (or a new track), from the
 * playhead, after the count-in. Tap the ruler or an empty spot to move the playhead (while the song plays,
 * it goes on from there); tap a clip, a track's name or a section for its controls below. With a section looping, Play and Record go round
 * it (src/core/loop.ts).
 */
export function LayersPane({
  song,
  change,
  transport,
  storage,
  settings,
  updateSettings,
  armed,
  setArmed,
  recordFrom,
  loopRange,
  setLoopRange,
  controls,
  onAtStart,
  onHandRecording,
  onHeardLane,
  onScroll,
  focus,
}: {
  song: Song;
  change: Change;
  transport: Transport;
  storage: Storage | null;
  settings: Settings;
  updateSettings(changes: Partial<Settings>): Promise<void>;
  /** The track a recording goes onto, or 'new'. Kept by the song screen, so the Lyrics tab's record button goes where this one does. */
  armed: string | 'new';
  setArmed: (armed: string | 'new') => void;
  /** Where the recording now under way began, for drawing it as it grows. Set by whichever tab started it. */
  recordFrom: { current: number };
  /** The section Play and Record go round, or null. Kept by the song screen, whose toolbar plays it in a roomy window. */
  /** The loop on the Tracks tab (`LoopRange`): a range Play and Record go round while it is on. Kept by the song screen too. */
  loopRange: LoopRange | null;
  setLoopRange: (range: LoopRange | null) => void;
  /** Filled in with this pane's Record and Back to the start, for the song screen's toolbar in a roomy window (`DeskToolbar`). */
  controls: { current: LayerControls | null };
  /** Told when the timeline's scroll reaches or leaves its start, so the desk toolbar's Back to the start can dim. Back at true when the pane goes. */
  onAtStart: (atStart: boolean) => void;
  /** Told whether the keyboard or the pads are recording, so the desk toolbar's Record reads and works as Stop. */
  onHandRecording: (recording: boolean) => void;
  /** Told whether the lane what was just played is offered in can be seen (`useLaneInView`). */
  onHeardLane: (shown: boolean) => void;
  /** The page's scroll, for the song's band to fold by (`useBandFold`). */
  onScroll: (e: NativeSyntheticEvent<NativeScrollEvent>) => void;
  /** What Spotlight picked to open here (src/ui/song/TrackCommands.ts); `n` changes with each pick. */
  focus?: { open: LayersTarget; n: number } | null;
}) {
  const c = useColors();
  const textScale = useTextScale();
  const insets = useSafeAreaInsets();
  const [pps, setPps] = useState(24);
  // The recordings' levels a track turned down under another draws its dips from (src/core/duck.ts).
  const levels = useDuckLevels(song, storage);
  const [selection, setSelection] = useState<Selection>(null);
  const [viewW, setViewW] = useState(300);
  // The size of the area the panel shares with the timeline (the transport is outside it, so a tall panel can't reach under it) and the window's decide where a panel sits (`sheetPlacement`); the track controls' width follows the window until chosen.
  const [pane, setPane] = useState({ width: 0, height: 0 });
  const win = useWindowDimensions();
  // How wide the toolbar's row is, kept from before a clip is opened, so the clip's buttons fit it the moment they show.
  const [barW, setBarW] = useState(win.width - 2 * space.lg);
  const sizeBar = useCallback((e: LayoutChangeEvent) => setBarW(e.nativeEvent.layout.width), []);
  const inspectorW = deskPanes(win.width, { lyrics: settings.deskLyrics, inspector: settings.deskInspector }, settings.deskWidths).inspector.size;
  // A roomy window: the transport is in the song screen's toolbar, and the inspector, while shown, stays at the right with or without a panel in it.
  const { split } = useSongLayout();
  const drawer = useDrawer(split, settings, updateSettings);
  const inspector = split && settings.deskInspector;
  const tracksW = split ? deskMiddle(win.width, { lyrics: settings.deskLyrics, inspector: settings.deskInspector }, settings.deskWidths) : win.width;
  // Rows set by a pinch up and down (src/core/trackHeight.ts).
  const rowH = trackRowHeight(settings.trackHeight);
  // The words and chords along the top, with the ball (WordsLane.tsx).
  const wordsLane = useWordsLane(song);
  /** Where the tracks' rows start, under the ruler, the sections and the words. */
  const lanesTop = RULER_H + SECTION_H + wordsLane.height;
  const column = trackColumn(settings.trackWidth, rowH < TRACK_HEIGHTS.normal, win.width, win.height, tracksW);
  const columnWidths = headerWidths(textScale);
  // The shortest rows have no room for every control, so showing them all makes the rows taller too.
  const showColumn = (to: TrackColumn) => void updateSettings({ trackWidth: trackWidthOf(to, win.width, win.height), ...(to === 'wide' && rowH < TRACK_HEIGHTS.normal ? { trackHeight: 'normal' as const } : null) });
  // The track whose controls are above the transport, where the column has only tiles (TrackDock.tsx).
  const [docked, setDocked] = useState<string | null>(null);
  const chrome = tracksChrome(win.width, win.height);
  const page = useRef<ScrollViewInstance>(null);
  const scroll = useRef<ScrollViewInstance>(null);
  // Drags inside the page and the timeline that go the way they scroll hold them still (ScrollHold.tsx).
  const pageHeld = useHoldFlag();
  const timelineHeld = useHoldFlag();
  // A selected section shows handles and a small bar on the timeline; its full panel opens from the bar's More.
  const [sectionPanel, setSectionPanel] = useState(false);
  const [sectionDragging, setSectionDragging] = useState(false);
  useEffect(() => setSectionPanel(false), [selection?.kind === 'section' ? selection.id : null]);
  const holds = useMemo<ScrollHolds>(() => ({ down: pageHeld.set, across: timelineHeld.set }), [pageHeld, timelineHeld]);
  const scrollX = useRef(0);
  const [atStart, setAtStart] = useState(true);
  useEffect(() => onAtStart(atStart), [atStart, onAtStart]);
  useEffect(() => () => onAtStart(true), [onAtStart]);
  const [sharing, setSharing] = useState(false);
  // The line picked under Over the song, and the point picked on it (src/ui/song/OverTheSong.tsx).
  const [lineKind, setLineKind] = useState<LineKind>('volume');
  const [point, setPoint] = useState<number | null>(null);
  // The track whose recordings to comp from are shown under it (src/ui/song/TakeLanes.tsx).
  const [lanesOpen, setLanesOpen] = useState<string | null>(null);
  // Groups folded away on this screen, so their tracks' rows are hidden. Not saved with the song.
  const [folded, setFolded] = useState<string[]>([]);

  const fromFiles = useTracksFromFiles({ song, storage, change });
  const fromMidi = useMidiFile({ song, track: null, change });
  const grouping = useGroupTracks({ song, change });
  function addPlainTrack() {
    const track = newTrack(nextTrackName(song), new Date());
    change((s) => addTrack(s, track, new Date()), { now: true });
    // The next recording goes on it: adding a track is how a recording is given a place to go.
    setArmed(track.id);
  }
  function addDrums() {
    const track = newDrumTrack(song, new Date());
    change((s) => addTrack(s, track, new Date()), { now: true });
    openPart(track.id);
  }
  // Which view a Keys track's notes are in (src/ui/song/useNoteEntry.ts), the same for every Keys track.
  const usualNotes: NoteView = split ? 'roll' : 'grid';
  const [noteView, setNoteView] = useState<NoteView>(usualNotes);
  function addKeys() {
    const track = newNoteTrack(keysName(song), new Date());
    change((s) => addTrack(s, track, new Date()), { now: true });
    openPart(track.id);
  }
  const toggleWords = () => void updateSettings({ wordsLane: !settings.wordsLane });
  const wordsTitle = settings.wordsLane ? 'Hide the words and chords' : 'Show the words and chords';

  const recording = transport.mode === 'recording';
  /** Every kind of track there is to add: under a phone's + and on a tap on the New track row. */
  const addItems: MenuItem[] = [
    { title: 'Add audio track', icon: 'waveform', disabled: recording, onPress: addPlainTrack },
    ...(fromFiles.offered ? [{ title: 'Add tracks from files', icon: 'folder' as const, disabled: recording || fromFiles.busy, onPress: fromFiles.pick }] : []),
    { title: 'Add synth track', icon: 'pianokeys', disabled: recording, onPress: addKeys },
    { title: 'Add tracks from a MIDI file', icon: 'square.and.arrow.down', disabled: recording || fromMidi.busy, onPress: fromMidi.pick },
    ...(song.tracks.some((t) => t.drums) ? [] : [{ title: 'Add drums', icon: 'square.grid.3x3.fill' as const, disabled: recording, onPress: addDrums }]),
  ];
  const running = transport.mode !== 'stopped';
  // The song itself playing (not a take on its own or the click), for an EQ's spectrum.
  const songPlaying = running && transport.playingTakeId === null && !transport.clicking;
  const end = songLength(song);
  const shownEnd = Math.max(end, recording ? transport.position : 0);
  const width = Math.max(viewW, (shownEnd + 30) * pps);
  const extent = useRef({ width, viewW });
  extent.current = { width, viewW };
  const timelineScroll = useMemo<TimelineScroll>(
    () => ({
      get: () => ({ x: scrollX.current, viewW: extent.current.viewW, max: Math.max(0, extent.current.width - extent.current.viewW) }),
      to: (x) => {
        scrollX.current = x;
        scroll.current?.scrollTo({ x, animated: false });
      },
    }),
    [],
  );
  const { track: armedTrack, audio: audioTrack, keys: keysTrack, drums: drumsTrack } = armedOn(song.tracks, armed);
  // Where the red over the armed lane starts: where recording did, and the loop's start from its second pass on.
  const recordedFrom = transport.looping && transport.pass > 1 ? transport.looping.start : recordFrom.current;
  const loopSection = rangeLoop(loopRange);
  const loopRangeNow = useRef(loopRange);
  loopRangeNow.current = loopRange;
  // The loop can be switched while the song plays, which carries on from the playhead; any other run (a recording, a take, the click) keeps it as it is.
  const loopLocked = running && !songIsPlaying(transport);
  const setLoop = (range: LoopRange | null) => {
    setLoopRange(range);
    carryOnWithLoop(transport, rangeLoop(range));
  };
  // The Loop button, a clip's or a section's own, and the menu all end up here: what to go round, or the range kept and switched off.
  const loopOver = (start: number, end: number) => setLoop(rangeOver(start, end));
  // The section the range is exactly over, which its row in the section lane shows as looping.
  const loopedSection = loopRange ? song.sections.find((s) => rangeIsOn(loopRange, s.start, s.end)) ?? null : null;
  const loopOff = () => setLoop(loopRange ? { ...loopRange, on: false } : null);
  // The Loop button over the timeline and its key: the range kept, or the whole mix when there is none.
  const canLoop = !loopLocked && (!!loopRange || !!mixLoop(song));
  const toggleLoop = () => {
    const mix = mixLoop(song);
    if (loopRange) setLoop({ ...loopRange, on: !loopRange.on });
    else if (mix) loopOver(mix.start, mix.end);
  };
  // Record over a stretch of the armed track, a section or the loop range, replacing just that part of it (src/core/punch.ts).
  const punch = (range: { start: number; end: number }) => {
    if (!audioTrack) return;
    recordFrom.current = range.start;
    setSelection(null);
    void transport.recordPunch(audioTrack.id, range);
  };
  // Dragging the loop strip changes the range as the finger moves; playback carries on round it once the finger is let go.
  const rangeDone = () => carryOnWithLoop(transport, rangeLoop(loopRangeNow.current));
  const rangeMinLength = song.bpm ? 60 / song.bpm : 0.5;
  // What Snap puts things on now (src/core/grid.ts): the picked value on the song's grid, or none while it's off.
  const snapGrid = snapGridFor(song, settings);
  const rangeSnap = (t: number) => playheadAt(t, snapGrid);
  // Two fingers held still on the timeline and then spread make the range, on the bar lines (src/core/loopFingers.ts).
  const loopFingers = useLoopFingers({
    enabled: !loopLocked,
    timeAt: (pageX) => (scrollX.current + pageX - timelineLeft.current) / pps,
    snap: (t) => snapToBar(t, song, rangeSnap),
    minLength: rangeMinLength,
    onRange: setLoopRange,
    onDone: rangeDone,
  });

  // Play and Stop for a plugin's controls sheet and the Notes editor; from a moment given, the section looped is let go.
  const playback: PluginPlayback = {
    // From a moment given (the Notes editor's Play), even over a note's loop going round; from the playhead only when stopped.
    play: (from?: number) => void (from !== undefined ? transport.playSong(from, null) : running || transport.playSong(undefined, loopSection)),
    loop: (section, alone) => void transport.playSong(section.start, section, undefined, alone),
    stop: () => void transport.stop(),
    looping: songPlaying && transport.looping ? { section: transport.looping, alone: transport.playingAlone } : null,
    at: songPlaying ? transport.position : null,
  };
  // The song's playback for a Keys track's keyboard to record along with (src/state/useRecordKeys.ts).
  const keysPlayback: KeysPlayback = {
    available: transport.available,
    playing: songPlaying,
    playhead: transport.position,
    clock: transport.songClock,
    runOn: transport.runOn,
    start: () => void transport.playSong(undefined, loopSection, undefined, null, false, true),
    stop: () => void transport.stop(),
  };

  // Picking a track's clip, or a track to record on, picks the track.
  const dockTrack = song.tracks.find((t) => t.id === docked) ?? armedTrack ?? layerRows(song.tracks)[0] ?? null;
  const clipOn = selection?.kind === 'clip' ? song.tracks.find((t) => t.clips.some((k) => k.id === selection.id))?.id : undefined;
  useEffect(() => {
    if (clipOn) setDocked(clipOn);
  }, [clipOn]);
  useEffect(() => {
    if (armed !== 'new') setDocked(armed);
  }, [armed]);
  // A deleted track can't stay armed.
  useEffect(() => {
    if (armed !== 'new' && !song.tracks.some((t) => t.id === armed)) setArmed('new');
  }, [armed, song.tracks]);

  // Where the playhead is shown while a finger drags it along the ruler during playback (`seek` below).
  const [scrubbing, setScrubbingState] = useState<number | null>(null);
  const scrubbed = useRef<number | null>(null);
  const setScrubbing = (t: number | null) => {
    scrubbed.current = t;
    setScrubbingState(t);
  };

  // Keep the playhead in view while it runs, until the timeline is dragged. Following starts again with the next play, or from the Follow button.
  // Not while the ruler is being dragged, which would scroll the timeline out from under the finger.
  const [following, setFollowing] = useState(true);
  useEffect(() => {
    if (!running) setFollowing(true);
  }, [running]);
  useEffect(() => {
    if (!running || !following || scrubbing !== null) return;
    const x = transport.position * pps;
    if (x > scrollX.current + viewW * 0.85 || x < scrollX.current) {
      scroll.current?.scrollTo({ x: Math.max(0, x - viewW * 0.2), animated: false });
    }
  }, [running, following, scrubbing, transport.position, pps, viewW]);
  // Back to the start also brings the timeline's scroll back to the beginning, and follows the playhead again.
  function scrollToStart() {
    setFollowing(true);
    scroll.current?.scrollTo({ x: 0, animated: false });
  }
  function followPlayhead() {
    setFollowing(true);
    scroll.current?.scrollTo({ x: Math.max(0, transport.position * pps - viewW * 0.2), animated: true });
  }

  const selectedClip = selection?.kind === 'clip' ? song.tracks.flatMap((t) => t.clips).find((cl) => cl.id === selection.id) ?? null : null;
  // A tap picks a clip without opening its panel, which its strip's Settings opens, as a section's More does.
  // A roomy window's inspector is always there, so there it opens with the tap.
  const [clipPanel, setClipPanel] = useState(false);
  // The clip (`selectedKey`) a double tap is selecting to open its panel, when its first tap put the clip away.
  const panelFor = useRef<string | null>(null);
  const clipPanelShown = clipPanel || inspector;
  // Slide the sound or Stretch, in the open clip's panel: what dragging the clip does.
  const [pickedMode, setClipMode] = useState<ClipMode | null>(null);
  // The clips picked with Select, and how far the others go while one of them is dragged (seconds, held by `groupShift`).
  const picking = selection?.kind === 'clips' ? selection.ids : null;
  const setPicked = (ids: string[]) => setSelection({ kind: 'clips', ids });
  const [groupDrag, setGroupDrag] = useState<number | null>(null);
  // The clipboard (src/core/clipboard.ts): Copy puts clips on it and says how many ("3 clips copied"), and Paste
  // puts them at the playhead, on the tapped track, the open clip's, or the picked clips' when they're on one.
  const board = useClipBoard();
  const [copied, setCopied] = useState<{ text: string; n: number } | null>(null);
  const copy = (ids: readonly string[]) => {
    const count = copyToBoard(song, ids);
    if (count > 0) setCopied((p) => ({ text: count === 1 ? '1 clip copied' : `${count} clips copied`, n: (p?.n ?? 0) + 1 }));
    return count;
  };
  const pickedTracks = picking ? song.tracks.filter((t) => t.clips.some((cl) => picking.includes(cl.id))) : [];
  const pasteOnto =
    selection?.kind === 'track' ? selection.id
    : selection?.kind === 'clip' ? song.tracks.find((t) => t.clips.some((cl) => cl.id === selection.id))?.id ?? null
    : pickedTracks.length === 1 ? pickedTracks[0].id
    : null;
  // What Copy and Cut take: the picked clips, or the open clip when it's one that can be pasted.
  const copyable = picking ?? (selectedClip && canPickClip(song, selectedClip.id) ? [selectedClip.id] : null);
  // Putting a clip's panel away leaves the clip picked, as its Settings opened it; any other panel goes with what it's for.
  const closePanel = () => (selection?.kind === 'clip' && !inspector ? setClipPanel(false) : setSelection(null));
  const selectedTrack = selection?.kind === 'track' ? song.tracks.find((t) => t.id === selection.id) ?? null : null;
  // One effect opened alone (EffectPanel.tsx): its track is the picked one, for Spotlight and the lane's highlight.
  const effectTrack = selection?.kind === 'effect' ? song.tracks.find((t) => t.id === selection.track) ?? null : null;
  // A selected clip's panel has two levels, the clip's own controls and its track's (ClipTrackScope.tsx).
  const clipTrack = selectedClip ? song.tracks.find((t) => t.clips.some((cl) => cl.id === selectedClip.id)) ?? null : null;
  const [scope, setScope] = useState<PanelScope>('clip');
  const showTrack = selectedClip && clipTrack && scope === 'track' ? clipTrack : selectedClip ? null : selectedTrack;
  useReportInspectorShown(inspector);
  const scopeSwitch = selectedClip && clipTrack ? <ScopeSwitch scope={scope} onChange={setScope} /> : null;
  const selectedSection = selection?.kind === 'section' ? song.sections.find((s) => s.id === selection.id) ?? null : null;
  useEffect(() => setPoint(null), [selectedTrack?.id]);
  // Spotlight: what it picked opens here, and a picked track's commands are offered there.
  useLayersFocus(focus, song, { select: open, loop: (section) => {
    setLoopRange(rangeOver(section.start, section.end));
    void transport.playSong(section.start, section);
  } });
  // A clip opened from a lyric line (Show on Tracks) is scrolled into view where the line is, a moment
  // later, so a tab just switched to has its width.
  useEffect(() => {
    const open = focus?.open;
    if (open?.kind !== 'clip') return;
    const timer = setTimeout(() => {
      const at = open.at ?? song.tracks.flatMap((t) => t.clips).find((cl) => cl.id === open.id)?.start;
      if (at !== undefined) scroll.current?.scrollTo({ x: Math.max(0, at * pps - viewW * 0.2), animated: true });
    }, 100);
    return () => clearTimeout(timer);
  }, [focus?.n]);
  useTrackCommands({ song, track: selectedTrack ?? effectTrack, change, armed, onArm: arm, onMerge: (t) => setSelection({ kind: 'merge', id: t.id }), onDuplicated: (id) => setSelection({ kind: 'track', id }), onDone: () => setSelection(null), active: useIsFocused(), running, recording });

  // Zooms around the playhead while it's in view, otherwise around the middle, so what you were looking at stays put.
  function zoomBy(factor: number) {
    const next = Math.min(MAX_PPS, Math.max(MIN_PPS, pps * factor));
    if (next === pps) return;
    const head = transport.position * pps - scrollX.current;
    const anchor = head >= 0 && head <= viewW ? head : viewW / 2;
    const at = (scrollX.current + anchor) / pps;
    setPps(next);
    scroll.current?.scrollTo({ x: scrollToKeep(at, anchor, next), animated: false });
  }

  // Two fingers on the timeline zoom it around the point between them (touch events, since the scroll view's own drag is one finger).
  const [pinching, setPinching] = useState(false);
  const timelineBox = useRef<HostInstance>(null);
  const timelineLeft = useRef(0);
  const pinch = useRef<{ dist: number; pps: number; seconds: number; upDown: boolean; height: TrackHeight; last: TrackHeight } | null>(null);
  const gap = (t: readonly { pageX: number; pageY: number }[]) => Math.hypot(t[0].pageX - t[1].pageX, t[0].pageY - t[1].pageY);
  function pinchStart(t: readonly { pageX: number; pageY: number }[]) {
    if (t.length === 1) timelineBox.current?.measureInWindow((x) => (timelineLeft.current = x));
    if (t.length !== 2) return;
    const mid = (t[0].pageX + t[1].pageX) / 2 - timelineLeft.current;
    // Fingers more up and down than sideways change the rows' height instead of zooming (src/core/trackHeight.ts).
    const upDown = pinchIsUpDown({ x: t[0].pageX, y: t[0].pageY }, { x: t[1].pageX, y: t[1].pageY });
    if (upDown) {
      // Where the fingers are on the page, and which row is there, so the row can be kept there as the rows change height.
      const midY = (t[0].pageY + t[1].pageY) / 2;
      page.current?.measureInWindow((_x, top) => {
        const screenY = midY - top;
        heightAnchor.current = { place: rowPlace(latestRows.current, pageY.current + screenY - rowsTop.current - lanesTop), screenY };
      });
    }
    pinch.current = { dist: upDown ? Math.abs(t[0].pageY - t[1].pageY) : gap(t), pps, seconds: (scrollX.current + mid) / pps, upDown, height: settings.trackHeight, last: settings.trackHeight };
    setPinching(true);
  }
  function pinchMove(t: readonly { pageX: number; pageY: number }[]) {
    const p = pinch.current;
    if (!p || t.length !== 2 || loopFingers.blocks()) return;
    if (p.upDown) {
      const next = pinchedHeight(p.height, p.dist, Math.abs(t[0].pageY - t[1].pageY));
      if (next !== p.last) {
        p.last = next;
        tap();
        void updateSettings({ trackHeight: next });
      }
      return;
    }
    const next = pinchedPps(p.pps, p.dist, gap(t), MIN_PPS, MAX_PPS);
    const mid = (t[0].pageX + t[1].pageX) / 2 - timelineLeft.current;
    setPps(next);
    scroll.current?.scrollTo({ x: scrollToKeep(p.seconds, mid, next), animated: false });
  }
  function pinchEnd(t: readonly unknown[]) {
    if (t.length >= 2) return;
    pinch.current = null;
    heightAnchor.current = null;
    setPinching(false);
  }

  // Timeline or Mixer on a phone (Mixer.tsx), and the drawer's Mixer in a roomy window, with one selection for both. Opening something only one of them shows
  // switches to it, and switching puts away what only the other showed (`tracksViewFor`).
  const mixing = !split && settings.tracksView === 'mixer' && song.tracks.length > 0;
  function showView(view: Settings['tracksView']) {
    if (selection && tracksViewFor(selection.kind, view) !== view) setSelection(null);
    void updateSettings({ tracksView: view });
  }
  function open(target: NonNullable<Selection>) {
    setSelection(target);
    if (split) return void (tracksViewFor(target.kind, 'timeline') === 'mixer' && drawer.show('mixer'));
    const view = tracksViewFor(target.kind, settings.tracksView);
    if (view !== settings.tracksView) void updateSettings({ tracksView: view });
  }
  // A track's effects: a panel of their own on a phone (EffectsPanel.tsx), the drawer in a roomy window, whose own panel at the bottom makes way for it.
  function openEffects(id: string) {
    showTrackIn('effects', id);
    if (!split) void updateSettings({ trackPanel: 'effects' });
  }
  // A Drums track's beat or a Keys track's notes: in the drawer of a roomy window. On a phone the beat is at the top of the track's panel, and the notes have the panel to themselves (NoteEntryPanel.tsx).
  function openPart(id: string, notes?: NoteView) {
    showTrackIn('part', id);
    if (notes) setNoteView(notes);
    // A beat is there whichever section is open, as long as it isn't the effects in its place.
    if (!split) void updateSettings({ trackPanel: 'notes' });
  }
  function showTrackIn(tab: 'effects' | 'part', id: string) {
    setDocked(id);
    if (split && !inspector) setSelection(null);
    else if (showTrack?.id !== id) setSelection({ kind: 'track', id });
    if (split) drawer.show(tab);
  }
  // A tap in the mixer opens what it names, or closes it when it's already open, as a tap on a track's name does.
  function openFromMixer(target: MixerOpen) {
    if (target.kind === 'trackEffects') openEffects(target.id);
    else if (target.kind === 'track') setSelection(pickTrack(selection, target.id));
    else if (target.kind === 'effect') setSelection(selection?.kind === 'effect' && selection.track === target.track && selection.effect === target.effect ? null : target);
    else setSelection(selection?.kind === target.kind ? null : target);
  }

  function toggleBars() {
    setSelection(selection?.kind === 'bars' ? null : { kind: 'bars' });
  }

  // Open EQ, Open a track or Open Whole mix from a fix Check the mix made in its own panel (MixFixes.tsx).
  function openFromCheck(target: OpenFromCheck) {
    open(target.kind === 'wholeMix' ? { kind: 'wholeMix' } : { kind: 'track', id: target.id });
  }

  // The keyboard, while it's open: what Record records when a Keys track is armed, or on a phone (src/core/arming.ts).
  const [keysRecorder, setKeysRecorder] = useState<KeysRecorder | null>(null);
  // Record tapped with the armed track's keyboard shut: it starts once the keyboard is up.
  const [keysWanted, setKeysWanted] = useState<string | null>(null);
  useEffect(() => {
    if (keysWanted === null) return;
    if (armed !== keysWanted) return setKeysWanted(null);
    if (keysRecorder?.trackId !== keysWanted) return;
    setKeysWanted(null);
    keysRecorder.start();
  }, [keysWanted, keysRecorder, armed]);
  /** A track's red dot, on or off again. A Keys track's brings up its keyboard and a Drums track's its pads, and letting it go puts that away (the owner's choice, 28 December 2026: the dot opens the keyboard, not Record). */
  function arm(id: string) {
    const on = armed === id ? 'new' : id;
    setArmed(on);
    const next = armedOn(song.tracks, on);
    transport.showPads(next.drums?.id ?? null);
    if (next.keys) return openPart(on, 'play');
    if (next.drums) return openPart(on);
    if (keysTrack) {
      setNoteView(usualNotes);
      if (notesShown) setSelection(null);
    }
    if (drumsTrack && showTrack?.id === drumsTrack.id) setSelection(null);
  }
  function startRecording() {
    if (drumsTrack) {
      transport.showPads(drumsTrack.id);
      openPart(drumsTrack.id);
      return transport.recordHits(drumsTrack.id, loopSection);
    }
    const by = recordWith(keysTrack, keysRecorder?.trackId ?? null, split);
    if (by === 'keyboard') return keysRecorder?.start();
    if (by === 'open keyboard' && keysTrack) {
      setKeysWanted(keysTrack.id);
      return openPart(keysTrack.id, 'play');
    }
    // While the song plays, recording joins in where it is.
    recordFrom.current = loopSection && !songPlaying ? loopSection.start : transport.position;
    setSelection(null);
    void transport.recordLayer(audioTrack ? audioTrack.id : null, loopSection);
  }
  // The toolbar's Record and Back to the start act through these, current on every render; gone once the pane is.
  useEffect(() => {
    controls.current = { record: () => (keysRecorder?.recording ? keysRecorder.stop() : transport.drumTake ? void transport.stop() : startRecording()), toStart: scrollToStart };
  });
  useEffect(() => () => void (controls.current = null), [controls]);
  const handRecording = !!keysRecorder?.recording || !!transport.drumTake;
  useEffect(() => {
    onHandRecording(handRecording);
    return () => onHandRecording(false);
  }, [handRecording]);

  // A tap or drag on the ruler or a lane puts the playhead on the nearest beat while Snap is on. While the song
  // plays, the playhead follows the finger and playback goes on from where it's let go (`movePlayhead`), like the
  // scrubber, so a drag doesn't restart playback at every point it passes.
  const jumps = songIsPlaying(transport);
  const seek = (t: number, done = true) => {
    if (!Number.isFinite(t)) return;
    const at = playheadAt(t, snapGrid);
    if (!running) return transport.setPosition(at);
    if (!jumps) return;
    if (!done) {
      transport.scrubTo(at);
      return setScrubbing(at);
    }
    transport.scrubEnd();
    setScrubbing(null);
    void movePlayhead(transport, at);
  };
  // The finger is let go of the ruler: playback goes on from there.
  const seekDone = () => {
    const at = scrubbed.current;
    transport.scrubEnd();
    if (at === null) return;
    setScrubbing(null);
    if (jumps) void movePlayhead(transport, at);
  };
  // Playback stopped mid-drag: the rest of the drag moves the playhead itself, as while stopped.
  useEffect(() => {
    if (!jumps) {
      transport.scrubEnd();
      setScrubbing(null);
    }
  }, [jumps]);
  // A beat or a bar along the grid; while the song plays, it goes on from there.
  const stepBy = (direction: 1 | -1, unit: 'beat' | 'bar') => seek(stepPlayhead(transport.position, song, direction, unit));

  const recordOrStop = () => (recording ? void transport.stop() : keysRecorder?.recording ? keysRecorder.stop() : transport.drumTake ? void transport.stop() : startRecording());
  useKeyCommands(
    [
      { input: ' ', title: loopSection ? `Play ${loopSection.name} on a loop, or stop` : 'Play or stop', unlessTyping: true, run: () => void (running || transport.stream.playing ? transport.stop() : transport.playSong(undefined, loopSection)) },
      { input: 'r', modifiers: ['command'], title: 'Record a track', run: recordOrStop },
    ],
    { priority: 1, active: useIsFocused() },
  );

  // Mute and solo go to what's picked, and with nothing picked to the track recording goes on.
  useTrackKeys({ track: selectedTrack ?? effectTrack ?? clipTrack ?? armedTrack, change, onRecord: recordOrStop, onLoop: canLoop ? toggleLoop : null, active: useIsFocused() });

  // The editing keys of a DAW, on the clip that's open.
  useKeyCommands(
    [
      { input: 'return', title: 'Back to the start', unlessTyping: true, run: () => {
          if (backToStartDisabled(transport, atStart)) return;
          scrollToStart();
          backToStart(transport, loopSection);
        } },
      { input: 'left', title: 'Playhead back a beat', unlessTyping: true, run: () => stepBy(-1, 'beat') },
      { input: 'right', title: 'Playhead forward a beat', unlessTyping: true, run: () => stepBy(1, 'beat') },
      { input: 'left', modifiers: ['option'], title: 'Playhead back a bar', unlessTyping: true, run: () => stepBy(-1, 'bar') },
      { input: 'right', modifiers: ['option'], title: 'Playhead forward a bar', unlessTyping: true, run: () => stepBy(1, 'bar') },
      { input: '=', modifiers: ['command'], title: 'Zoom in', run: () => zoomBy(1.5) },
      { input: '-', modifiers: ['command'], title: 'Zoom out', run: () => zoomBy(1 / 1.5) },
      {
        input: 's',
        title: 'Split the open clip at the playhead',
        unlessTyping: true,
        run: () => !recording && selectedClip && splitClipAt(change, selectedClip, transport.position),
      },
      {
        input: 'd',
        modifiers: ['command'],
        title: picking ? 'Duplicate the picked clips' : 'Duplicate the open clip',
        run: () => {
          if (recording) return;
          if (picking) return duplicatePicked(change, picking, settings.linesFollowClips, setPicked);
          if (selectedClip && clipTrack && isMadeTrack(clipTrack)) return;
          if (selectedClip) setSelection({ kind: 'clip', id: duplicateOneClip(change, selectedClip, settings.linesFollowClips) });
        },
      },
      {
        input: 'c',
        modifiers: ['command'],
        title: picking ? 'Copy the picked clips' : 'Copy the open clip',
        unlessTyping: true,
        run: () => void (copyable && copy(copyable)),
      },
      {
        input: 'x',
        modifiers: ['command'],
        title: picking ? 'Cut the picked clips' : 'Cut the open clip',
        unlessTyping: true,
        run: () => {
          if (recording || !copyable || copy(copyable) === 0) return;
          deletePicked(change, copyable, () => setSelection(null));
        },
      },
      {
        input: 'v',
        modifiers: ['command'],
        title: 'Paste the copied clips at the playhead',
        unlessTyping: true,
        run: () => void (!recording && board && pasteFromBoard(change, storage, song, board, transport.position, pasteOnto, settings.linesFollowClips, setPicked)),
      },
      {
        input: 'delete',
        title: picking ? 'Delete the picked clips' : 'Delete the open clip',
        unlessTyping: true,
        run: () => {
          if (recording) return;
          if (picking) return deletePicked(change, picking, setPicked);
          if (!selectedClip) return;
          // A Drums or note track keeps one clip: it's what plays its beats or notes.
          if (clipTrack && isMadeTrack(clipTrack) && clipTrack.clips.length === 1) return;
          deleteClip(change, selectedClip);
          setSelection(null);
        },
      },
    ],
    // Over the piano roll's keys (useNoteKeys.ts) while it's clips that are picked.
    { priority: picking ? 3 : 1, active: useIsFocused() },
  );

  function addSectionAtPlayhead() {
    const now = new Date();
    const section = newSection(song, transport.position, now);
    change((s) => addSection(s, section, now), { now: true });
    setSelection({ kind: 'section', id: section.id });
  }

  const trackColor = useTrackColor();
  // In the order Layers shows them, each group with its tracks under it (src/core/groups.ts); a track
  // keeps its color by where it is in the song.
  // A folded group shows only its own row, whose lane carries a block over where its tracks have sound.
  const lanes = [
    ...layerRows(song.tracks)
      .filter((t) => !folded.includes(groupOf(song.tracks, t)?.id ?? ''))
      .map((t) => ({ track: t as Track | null, member: !!groupOf(song.tracks, t) })),
    { track: null, member: false },
  ];
  // How tall each row is with what's shown under it, as drawn below (src/core/trackRows.ts).
  const rows = lanes.map(({ track }) => ({
    height: track ? rowH : NEW_ROW_H,
    under: !track ? 0 : (lanesOpen === track.id && lanesOf(song, track).length > 1 ? lanesOf(song, track).length * LANE_H : 0) + (showsNotes(track) ? NOTES_H : 0) + (showsTab(track) ? TAB_H : 0),
  }));
  // The lane what was just played is drawn in: the armed track's, or its group's while that's folded over it.
  const heardIn = lanes.findIndex(({ track }) => (track ? track.id === audioTrack?.id || (audioTrack !== null && folded.includes(track.id) && groupOf(song.tracks, audioTrack)?.id === track.id) : !audioTrack));
  const latestRows = useRef(rows);
  latestRows.current = rows;
  // Touch and hold a track's name and drag it to another place, or onto a group (src/ui/song/TrackDrag.tsx).
  const trackDrag = useTrackDrag({
    tracks: song.tracks,
    shown: lanes.map(({ track }) => track?.id ?? NEW_ROW),
    folded,
    rowH,
    enabled: !recording,
    hold: holds.down,
    onDrop: (id, drop) => change((s) => dropTrack(s, id, drop, new Date()), { now: true }),
  });

  // A phone shows a track's effects in a panel of their own, in place of its settings.
  const effectsShown = !!showTrack && !split && settings.trackPanel === 'effects';
  // What the drawer is about: the picked track, a picked clip's or effect's, or the last one that was.
  const drawerTrack = selectedTrack ?? effectTrack ?? clipTrack ?? dockTrack;
  // And a Keys track's notes in one of their own. These and a beat need the height more than the timeline does.
  const notesShown = !!showTrack?.notes && !split && settings.trackPanel === 'notes';
  const editorShown = effectsShown || notesShown || (!!showTrack?.drums && !split);
  const dock = sheetPlacement(win, pane, settings.deskInspector, settings.panelSize, inspectorW, editorShown ? editorLeaves(rowH, pane.height) : null, notesShown);
  // Where the panel's handle left it, kept as a share of the pane so it holds its proportion when the window or the phone turns.
  const sizeKey = panelSizeKey(dock.edge, editorShown);
  const onPanelResize = useCallback(
    (size: number) => void updateSettings({ panelSize: { ...settings.panelSize, [sizeKey]: panelShare(size, pane, dock.edge) } }),
    [updateSettings, settings.panelSize, sizeKey, dock.edge, pane],
  );
  const hasPanel = selection ? (selection.kind === 'clip' ? !!selectedClip && clipPanelShown : selection.kind === 'clips' ? false : selection.kind === 'track' ? !!selectedTrack : selection.kind === 'effect' ? !!effectTrack : selection.kind === 'section' ? !!selectedSection && sectionPanel : true) : false;
  // Whether a panel was docked at the last render: one coming into view grows in, one that only changes what it shows stays put.
  const dockWas = useRef(false);
  useEffect(() => {
    dockWas.current = hasPanel;
  });
  // With a panel open the timeline is shorter, so the selected clip's or track's lane scrolls up to the top of it.
  const rowsTop = useRef(0);
  // How far the page is scrolled, and the place in the rows that a height pinch holds under the fingers.
  const pageY = useRef(0);
  const heightAnchor = useRef<{ place: RowPlace; screenY: number } | null>(null);
  useLayoutEffect(() => {
    const a = heightAnchor.current;
    if (!a) return;
    // After the rows have their new height, scroll so the same row is under the fingers again.
    const frame = requestAnimationFrame(() => page.current?.scrollTo({ y: Math.max(0, rowsTop.current + lanesTop + placeTop(latestRows.current, a.place) - a.screenY), animated: false }));
    return () => cancelAnimationFrame(frame);
  }, [rowH]);
  const selectedKey = selection ? `${selection.kind}:${'id' in selection ? selection.id : selection.kind === 'effect' ? `${selection.track}:${selection.effect}` : ''}` : '';
  // A track's editor taking the place of its settings is another panel, as tall as it opens, so the lane is shown again.
  const panelKey = effectsShown ? `${selectedKey} effects` : notesShown ? `${selectedKey} notes` : selectedKey;
  const clipLift = useClipLift({
    song,
    shown: lanes.map((l) => l.track),
    rows,
    rowH,
    lanesTop,
    pps,
    snap: snapGrid,
    timeline: timelineBox,
    across: timelineScroll,
    page,
    pageY,
    rowsTop,
    onLift: () => running && setFollowing(false),
    onDrop: (ids, to, by) => dropClips(change, ids, to, by, settings.linesFollowClips),
  });
  const rowInView = useRowInView(page, panelKey, clipPanel, selection?.kind === 'clip', () => {
    // A clip opened by lifting it is under the finger, so the page stays where it is.
    if (!selection || mixing || clipLift.get() || selection.kind === 'section' || selection.kind === 'merge') return null;
    const trackId = selection.kind === 'clip' ? song.tracks.find((t) => t.clips.some((cl) => cl.id === selection.id))?.id : selection.kind === 'track' ? selection.id : selection.kind === 'effect' ? selection.track : null;
    const lane = lanes.findIndex((l) => l.track?.id === trackId);
    if (lane < 0) return null;
    // Half of the row above it shows too, where the panel leaves room for that.
    const visible = pane.height - (dock.edge === 'bottom' ? dock.size : 0);
    return rowsTop.current + lanesTop + rowTop(rows, lane) - Math.max(0, Math.min(rowH / 2, (visible - rowH) / 2));
  });
  const heardLane = useLaneInView(() => (mixing || heardIn < 0 ? null : { top: rowsTop.current + lanesTop + rowTop(rows, heardIn), height: rows[heardIn].height }), onHeardLane);
  // A newly selected clip opens on its own controls, with its panel put away.
  useEffect(() => {
    setScope('clip');
    setClipPanel(panelFor.current !== null && panelFor.current === selectedKey);
    panelFor.current = null;
  }, [selectedKey]);
  // It goes with the panel its button is in.
  const clipMode = clipPanelShown && !!selectedClip && !showTrack && !recording ? pickedMode : null;
  useEffect(() => setClipMode(null), [selectedKey, clipPanelShown, scope]);
  // A picked clip that's gone (an undo, the other device) drops out of the picked ones.
  useEffect(() => {
    if (!picking) return;
    const kept = pickedClips(song, picking).map((cl) => cl.id);
    if (kept.length !== picking.length) setPicked(kept);
  }, [song, picking]);

  // The panel for what's selected, kept under the timeline in `PanelDock` so the timeline stays in view.
  const panel = (
    <>
          {selection?.kind === 'effect' && effectTrack ? (
            <TrackAccent song={song} track={effectTrack}>
              {selection.effect === 'room' ? (
                <RoomPanel song={song} track={effectTrack} storage={storage} change={change} onDone={() => setSelection(null)} onOpenTrack={() => setSelection({ kind: 'track', id: effectTrack.id })} onSearch={reopenSpotlight} />
              ) : (
              <EffectPanel song={song} track={effectTrack} effect={selection.effect} storage={storage} change={change} playing={songPlaying} onDone={() => setSelection(null)} onOpenTrack={() => setSelection({ kind: 'track', id: effectTrack.id })} onSearch={reopenSpotlight} />
              )}
            </TrackAccent>
          ) : selectedClip && !showTrack ? (
            <TrackAccent song={song} track={clipTrack}>
              <ClipPanel song={song} lines={settings.linesFollowClips} track={clipTrack} scopeSwitch={scopeSwitch} storage={storage} clip={selectedClip} change={change} position={transport.position} mode={clipMode} onMode={setClipMode} onDone={closePanel} disabled={recording} />
            </TrackAccent>
          ) : showTrack && effectsShown ? (
            <TrackAccent song={song} track={showTrack}>
              <EffectsPanel key={showTrack.id} song={song} track={showTrack} storage={storage} change={change} playing={songPlaying} playback={playback} onBack={() => void updateSettings({ trackPanel: null })} onDone={() => setSelection(null)} scopeSwitch={scopeSwitch} />
            </TrackAccent>
          ) : showTrack && notesShown ? (
            <TrackAccent song={song} track={showTrack}>
              <NoteEntryPanel key={showTrack.id} song={song} storage={storage} track={showTrack} color={trackColor(song, showTrack).block} change={change} transport={transport} loopRange={loopRange} onLoop={setLoop} view={noteView} onView={setNoteView} onSeek={seek} keys={keysPlayback} pluginPlayback={playback} onRecorder={setKeysRecorder} onBack={() => void updateSettings({ trackPanel: null })} onClose={() => setSelection(null)} />
            </TrackAccent>
          ) : showTrack ? (
            <TrackAccent song={song} track={showTrack}>
            <View style={{ gap: space.md }}>
            {showTrack.drums && !split ? (
              <BeatPanel
                key={showTrack.id}
                song={song}
                storage={storage}
                track={showTrack}
                color={trackColor(song, showTrack).block}
                change={change}
                transport={transport}
                disabled={recording}
                loopRange={loopRange}
                onLoop={setLoop}
                onClose={() => setSelection(null)}
              />
            ) : null}
            {showTrack.notes ? <NoteVoice song={song} storage={storage} track={showTrack} change={change} disabled={recording} onEdit={() => openPart(showTrack.id, noteView === 'play' ? usualNotes : noteView)} onPlay={() => openPart(showTrack.id, 'play')} /> : null}
            <TrackPanel
              key={showTrack.id}
              song={song}
              storage={storage}
              track={showTrack}
              onDuplicated={(id) => setSelection({ kind: 'track', id })}
              songKey={song.key}
              change={change}
              onDone={() => setSelection(null)}
              onMerge={song.tracks.length > 1 ? () => setSelection({ kind: 'merge', id: showTrack.id }) : undefined}
              disabled={recording}
              playing={songPlaying}
              position={transport.position}
              lineKind={lineKind}
              onLineKind={setLineKind}
              point={point}
              onPoint={setPoint}
              playback={playback}
              onHear={(take) => void transport.playTake(take)}
              startingTakeId={transport.startingTakeId}
              section={settings.trackPanel}
              onSection={(trackPanel) => void updateSettings({ trackPanel })}
              onEffects={() => openEffects(showTrack.id)}
              onPart={split && showTrack.drums ? () => openPart(showTrack.id) : undefined}
              scopeSwitch={scopeSwitch}
            />
            </View>
            </TrackAccent>
          ) : selection?.kind === 'songReverb' ? (
            <SongReverbPanel song={song} change={change} onDone={() => setSelection(null)} />
          ) : selection?.kind === 'songEcho' ? (
            <SongEchoPanel song={song} change={change} onDone={() => setSelection(null)} />
          ) : selection?.kind === 'wholeMix' ? (
            <WholeMixPanel song={song} storage={storage} playback={playback} change={change} mono={transport.mono} onMono={transport.setMono} matched={settings.matchLoudness} onMatched={(matchLoudness) => void updateSettings({ matchLoudness })} playing={songPlaying} onDone={() => setSelection(null)} />
          ) : selection?.kind === 'compare' ? (
            <ComparePanel song={song} storage={storage} change={change} transport={transport} playing={songPlaying} disabled={recording} onDone={() => setSelection(null)} />
          ) : selection?.kind === 'mixVersions' ? (
            <MixVersionsPanel song={song} change={change} disabled={recording} onDone={() => setSelection(null)} />
          ) : selection?.kind === 'mixCheck' ? (
            <MixCheckPanel song={song} storage={storage} settings={settings} disabled={running} recording={recording} change={change} onOpen={openFromCheck} onDone={() => setSelection(null)} />
          ) : selection?.kind === 'merge' ? (
            <MergePanel song={song} from={selection.id} change={change} storage={storage} disabled={running} onDone={() => setSelection(null)} />
          ) : selection?.kind === 'bars' ? (
            <BarsPanel song={song} position={transport.position} change={change} disabled={recording} onDone={() => setSelection(null)} />
          ) : selectedSection && sectionPanel ? (
            <SectionPanel
              song={song}
              section={selectedSection}
              change={change}
              position={transport.position}
              looping={rangeIsOn(loopRange, selectedSection.start, selectedSection.end)}
              onLoop={(on) => (on ? loopOver(selectedSection.start, selectedSection.end) : loopOff())}
              loopDisabled={loopLocked}
              onDone={() => setSelection(null)}
              disabled={recording}
              punchTrack={audioTrack ? audioTrack.name : null}
              onPunch={() => punch({ start: selectedSection.start, end: selectedSection.end })}
            />
          ) : null}
    </>
  );

  // Next to the timeline they act on, last in the toolbar's buttons. A phone's steps are in the ruler's corner instead, since its toolbar row is full; a roomy window's status bar has its own (`DeskStatus`).
  const trailing = split ? null : (
    <>
      {chrome.oneRowToolbar ? null : <PlayheadSteps song={song} transport={transport} />}
    </>
  );
  // A phone's toolbar is one row of round icons (`TracksChrome.oneRowToolbar`), the open clip's too: Share and zoom are in More.
  const words = !chrome.oneRowToolbar;
  // Filled in by a phone's Snap button with what opens its menu, for More's Snap to.

  return (
    <ScrollHoldContext.Provider value={holds}>
    <TimelineScrollContext.Provider value={timelineScroll}>
    <View style={{ flex: 1 }}>
      <View style={{ flex: 1, flexDirection: dock.edge === 'right' && (hasPanel || inspector) ? 'row' : 'column' }} onLayout={(e) => setPane(e.nativeEvent.layout)}>
      <HeldScrollView ref={page} flag={pageHeld} style={{ flex: 1 }} {...rowInView} onLayout={(e) => {
          rowInView.onLayout();
          heardLane.sized(e.nativeEvent.layout.height);
        }} onScroll={(e) => {
          pageY.current = e.nativeEvent.contentOffset.y;
          heardLane.scrolled(pageY.current);
          onScroll(e);
        }} scrollEventThrottle={32} automaticallyAdjustKeyboardInsets keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingBottom: space.lg }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: space.lg, paddingTop: space.md, paddingBottom: space.sm }}>
          {selectedClip ? (
            <ClipStrip
              clip={selectedClip}
              position={transport.position}
              change={change}
              lines={settings.linesFollowClips}
              onOpen={(id) => setSelection(id ? { kind: 'clip', id } : null)}
              disabled={recording}
              looping={rangeIsOn(loopRange, selectedClip.start, selectedClip.start + selectedClip.length)}
              onLoop={(on) => (on ? loopOver(selectedClip.start, selectedClip.start + selectedClip.length) : loopOff())}
              loopDisabled={loopLocked}
              settingsOpen={clipPanelShown}
              onSettings={inspector ? undefined : () => setClipPanel(!clipPanel)}
              onCopy={canPickClip(song, selectedClip.id) ? () => void copy([selectedClip.id]) : undefined}
              onPickSeveral={canPickClip(song, selectedClip.id) ? () => setPicked([selectedClip.id]) : undefined}
              made={clipTrack && isMadeTrack(clipTrack) ? { edit: clipTrack.drums ? 'Edit beats' : 'Edit notes', onEdit: () => openPart(clipTrack.id), onlyClip: clipTrack.clips.length === 1 } : undefined}
              onDone={() => setSelection(null)}
              iconsOnly={!words}
              width={barW}
              onLayout={sizeBar}
            >
              {trailing}
            </ClipStrip>
          ) : picking ? (
            <ClipsStrip ids={picking} change={change} lines={settings.linesFollowClips} onPicked={setPicked} onDone={() => setSelection(null)} onCopy={() => void copy(picking)} disabled={recording} iconsOnly={!words}>
              <PasteButton song={song} storage={storage} board={board} onto={pasteOnto} at={transport.position} change={change} lines={settings.linesFollowClips} onPicked={setPicked} disabled={recording} iconOnly={!words} />
            </ClipsStrip>
          ) : (
          <View onLayout={sizeBar} style={{ flex: 1, flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: space.sm }}>
            {song.tracks.length === 0 || split ? null : chrome.oneRowToolbar ? (
              // A phone's row has room for a round button, not the two words.
              <Button
                icon="slider.vertical.3"
                small
                on={mixing}
                accessibilityLabel={mixing ? 'Showing the mixer. Show the timeline.' : 'Show the mixer'}
                onPress={() => showView(mixing ? 'timeline' : 'mixer')}
              />
            ) : (
              <View style={{ width: 180 }}>
                <Segmented
                  options={[
                    { value: 'timeline', label: 'Timeline' },
                    { value: 'mixer', label: 'Mixer' },
                  ]}
                  value={mixing ? 'mixer' : 'timeline'}
                  onChange={showView}
                />
              </View>
            )}
            {chrome.oneRowToolbar ? (
              // A phone has room for one add button, so it offers every kind of track, audio first and then the ones played from notes or beats.
              <MoreMenu
                label="Add an audio track, synth track, drums or files"
                title="Add"
                items={[
                  ...addItems,
                  ...(grouping.offered ? [{ title: 'Group tracks', icon: 'rectangle.stack' as const, group: true, disabled: recording, onPress: grouping.open }] : []),
                ]}
                trigger={(open) => <Button icon="plus" small accessibilityLabel="Add an audio track, synth track, drums or files" disabled={recording} onPress={open} />}
              />
            ) : (
              <Button title="Add audio track" icon="plus" small disabled={recording} onPress={addPlainTrack} />
            )}
            {chrome.oneRowToolbar || !grouping.offered ? null : <Button title="Group tracks" icon="square.stack.3d.up" small disabled={recording} onPress={grouping.open} />}
            {mixing ? null : <PasteButton song={song} storage={storage} board={board} onto={pasteOnto} at={transport.position} change={change} lines={settings.linesFollowClips} onPicked={setPicked} disabled={recording} iconOnly={!words} />}
            {song.tracks.some((t) => t.drums) || chrome.oneRowToolbar ? null : (
              <Button
                title="Add drums"
                icon="square.grid.3x3.fill"
                small
                disabled={recording}
                onPress={addDrums}
              />
            )}
            {chrome.oneRowToolbar ? null : <Button title="Add synth track" icon="pianokeys" small disabled={recording} onPress={addKeys} />}
            {chrome.oneRowToolbar || !fromFiles.offered ? null : <Button title="Add from files" icon="square.and.arrow.down" small busy={fromFiles.busy} disabled={recording} onPress={fromFiles.pick} />}
            {mixing ? null : <SnapButton tempo={!!song.bpm} settings={settings} words={words} onChange={(changes) => void updateSettings(changes)} />}
            {chrome.oneRowToolbar || mixing ? null : (
              <Button
                title="Bars"
                icon="rectangle.split.3x1"
                small
                on={selection?.kind === 'bars'}
                disabled={recording || song.tracks.length === 0}
                accessibilityLabel="Insert or delete bars at the playhead"
                onPress={toggleBars}
              />
            )}
            <MoreMenu
              label="Loop range"
              title="Loop range"
              disabled={loopLocked}
              onPress={() => {
                const mix = mixLoop(song);
                if (loopRange) setLoop({ ...loopRange, on: !loopRange.on });
                else if (mix) loopOver(mix.start, mix.end);
              }}
              items={[
                ...(selectedSection ? [{ title: 'Loop this section', icon: 'repeat' as const, onPress: () => loopOver(selectedSection.start, selectedSection.end) }] : []),
                ...(mixLoop(song) ? [{ title: 'Loop the whole mix', icon: 'repeat' as const, onPress: () => { const mix = mixLoop(song); if (mix) loopOver(mix.start, mix.end); } }] : []),
                // Punching in over the range replaces just that part of the armed track, as a section's Record over this does.
                ...(loopRange && audioTrack && !recording ? [{ title: `Record over the range on ${audioTrack.name}`, icon: 'record.circle' as const, onPress: () => punch({ start: loopRange.start, end: loopRange.end }) }] : []),
                ...(loopRange ? [{ title: 'Clear the range', icon: 'xmark' as const, group: true, destructive: true, onPress: () => setLoop(null) }] : []),
              ]}
              trigger={(openMenu) => (
                <Button
                  title={words ? 'Loop' : undefined}
                  small
                  // On: washed in the accent, like every button that turns something on. Press and hold for the menu that fills the range in.
                  icon="repeat"
                  on={!!loopSection}
                  disabled={!canLoop}
                  accessibilityLabel={loopSection ? 'Loop is on. Turn it off.' : loopRange ? 'Loop is off. Turn it on.' : 'Play the whole mix on a loop'}
                  onPress={toggleLoop}
                  onLongPress={loopLocked ? undefined : openMenu}
                />
              )}
            />
            {words ? <Button title="Share" icon="square.and.arrow.up" small disabled={song.tracks.length === 0} onPress={() => setSharing((s) => !s)} /> : null}
            <AirPlayButton disabled={recording} iconOnly={!words} />
            {chrome.oneRowToolbar ? (
              <MoreMenu
                label="More track controls"
                icon="ellipsis"
                color={c.ink}
                background={c.fill}
                diameter={SMALL_BUTTON}
                items={[
                  ...(mixing ? [] : [{ title: 'Insert or delete bars', icon: 'plus.forwardslash.minus' as const, disabled: recording || song.tracks.length === 0, onPress: toggleBars }]),
                  // The Snap button's own menu, also on touch and hold, which isn't something a person finds by looking.
                  ...(song.bpm && !mixing ? [{ title: `Snap to: ${snapValueOf(settings).title}`, icon: 'square.grid.3x3' as const, onPress: () => {}, items: snapMenuItems(settings, (changes) => void updateSettings(changes)) }] : []),
                  ...(mixing || song.bpm ? [] : [linesMenuItem(settings, (changes) => void updateSettings(changes))]),
                  { title: 'Share', icon: 'square.and.arrow.up' as const, disabled: song.tracks.length === 0, onPress: () => setSharing((s) => !s) },
                  ...(mixing
                    ? []
                    : [
                        { title: wordsTitle, icon: 'text.quote' as const, group: true, disabled: !wordsLane.any, onPress: toggleWords },
                        { title: 'Zoom in', icon: 'plus.magnifyingglass' as const, onPress: () => zoomBy(1.5) },
                        { title: 'Zoom out', icon: 'minus.magnifyingglass' as const, onPress: () => zoomBy(1 / 1.5) },
                      ]),
                ]}
              />
            ) : null}
            {/* Nothing goes here on a phone, not even an empty box: the row's gap before it would start a second row where the icons just fit. */}
            {words ? trailing : null}
          </View>
          )}
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm }}>
            {running && !following && !mixing ? <Button title="Follow" icon="location.fill" small accessibilityLabel="Follow the playhead again" onPress={followPlayhead} /> : null}
            {words && !mixing ? (
              <Stepper
                compact
                buttons={[
                  { title: '−', label: 'Zoom out', onPress: () => zoomBy(1 / 1.5) },
                  { title: '+', label: 'Zoom in', onPress: () => zoomBy(1.5) },
                ]}
              />
            ) : null}
          </View>
        </View>

        {sharing ? (
          <View style={{ paddingHorizontal: space.lg, paddingBottom: space.sm }}>
            <SharePanel song={song} storage={storage} settings={settings} updateSettings={updateSettings} disabled={running} onClose={() => setSharing(false)} />
          </View>
        ) : null}
        <SongHint tab="tracks" song={song} mixer={mixing} style={{ paddingHorizontal: space.lg, paddingBottom: space.sm }} />
        {mixing ? (
          <PhoneMixer song={song} change={change} transport={transport} selected={selection} onOpen={openFromMixer} />
        ) : (
        <View onLayout={(e) => (rowsTop.current = e.nativeEvent.layout.y)} style={{ flexDirection: 'row', borderTopWidth: 1, borderBottomWidth: 1, borderColor: c.border }}>
          {/* Track names and their buttons, beside the scrolling timeline. */}
          <ColumnDrag column={column} columns={trackColumns(win.width, win.height)} widths={columnWidths} enabled={() => trackDrag.get() === null} onColumn={showColumn}>
            <View style={{ height: RULER_H, borderBottomWidth: 1, borderBottomColor: c.border, alignItems: 'center', justifyContent: 'center' }}>
              {chrome.oneRowToolbar ? <PlayheadSteps song={song} transport={transport} ruler beatsOnly={column !== 'wide'} /> : null}
            </View>
            {/* A phone hides the words row from its More menu; a wider window has no such menu, so its button is here, over the row. */}
            <SectionLaneHeader
              column={column}
              disabled={recording}
              onAdd={addSectionAtPlayhead}
              words={chrome.oneRowToolbar ? null : { on: settings.wordsLane, disabled: !wordsLane.any, onPress: toggleWords }}
            />
            <WordsLaneHeader shape={wordsLane} narrow={column !== 'wide'} />
            {lanes.map(({ track, member }) =>
              track ? (
                <View key={track.id} onLayout={trackDrag.onBox(track.id)}>
                <TrackHeader
                  track={track}
                  member={member}
                  drag={trackDrag.handlers(track.id)}
                  folded={track.isGroup ? folded.includes(track.id) : undefined}
                  onFold={track.isGroup && membersOf(song.tracks, track.id).length > 0 ? () => setFolded((f) => (f.includes(track.id) ? f.filter((id) => id !== track.id) : [...f, track.id])) : undefined}
                  column={column}
                  rowH={rowH}
                  lanes={lanesOf(song, track).length}
                  lanesOpen={lanesOpen === track.id}
                  onLanes={() => setLanesOpen(lanesOpen === track.id ? null : track.id)}
                  color={trackColor(song, track).block}
                  selected={column === 'tiles' && !hasPanel ? dockTrack?.id === track.id : (selection?.kind === 'track' && selection.id === track.id) || effectTrack?.id === track.id}
                  armed={armed === track.id}
                  disabled={recording}
                  onSelect={() => {
                    if (trackDrag.justDropped()) return;
                    // Its controls come up above the transport first; its panel opens from there, or on a second tap.
                    if (column !== 'tiles' || hasPanel || dockTrack?.id === track.id) setSelection(pickTrack(selection, track.id));
                    setDocked(track.id);
                  }}
                  onEffects={() => openEffects(track.id)}
                  onArm={() => arm(track.id)}
                  onMute={() => change((s) => editTrack(s, track.id, { muted: !track.muted }, new Date()))}
                  onSolo={() => change((s) => editTrack(s, track.id, { solo: !track.solo }, new Date()))}
                  onEdit={(changes) => change((s) => editTrack(s, track.id, changes, new Date()))}
                />
                {lanesOpen === track.id && lanesOf(song, track).length > 1 ? <LaneHeaders song={song} track={track} color={trackColor(song, track).block} transport={transport} bare={column === 'tiles'} /> : null}
                {showsNotes(track) ? <NotesLaneHeader color={trackColor(song, track).block} /> : null}
                {showsTab(track) ? <TabLaneHeader song={song} color={trackColor(song, track).block} bare={column === 'tiles'} /> : null}
                </View>
              ) : (
                <View key="new" onLayout={trackDrag.onBox(NEW_ROW)}>
                  <NewTrackHeader armed={armed === 'new'} disabled={recording} narrow={column !== 'wide'} items={addItems} onArm={() => setArmed('new')} />
                </View>
              ),
            )}
            <ClipLiftHeader lift={clipLift} />
            <TrackDragLayer drag={trackDrag} tracks={song.tracks} colorOf={(t) => trackColor(song, t).block} />
          </ColumnDrag>

          <View
            ref={timelineBox}
            style={{ flex: 1 }}
            onTouchStart={(e) => {
              loopFingers.onStart(e.nativeEvent.touches);
              pinchStart(e.nativeEvent.touches);
            }}
            onTouchMove={(e) => {
              loopFingers.onMove(e.nativeEvent.touches);
              pinchMove(e.nativeEvent.touches);
            }}
            onTouchEnd={(e) => {
              loopFingers.onEnd(e.nativeEvent.touches);
              pinchEnd(e.nativeEvent.touches);
            }}
            onTouchCancel={(e) => {
              loopFingers.onEnd(e.nativeEvent.touches);
              pinchEnd(e.nativeEvent.touches);
            }}
          >
          <HeldScrollView
            ref={scroll}
            flag={timelineHeld}
            horizontal
            onLayout={(e) => setViewW(e.nativeEvent.layout.width)}
            onScroll={(e) => {
              scrollX.current = e.nativeEvent.contentOffset.x;
              setAtStart(scrollX.current <= 0);
            }}
            onScrollBeginDrag={() => running && setFollowing(false)}
            scrollEventThrottle={32}
            // A touch on a selected clip (to move or trim it) holds the timeline still until it's let go of, as does a pick across a recording's lane.
            enabled={!pinching}
            style={{ flexGrow: 0 }}
          >
            <View style={{ width, backgroundColor: c.surface }}>
              <Ruler width={width} pps={pps} grid={song} range={loopRange} rangeLocked={loopLocked} onRange={setLoopRange} onRangeToggle={() => loopRange && setLoop({ ...loopRange, on: !loopRange.on })} onRangeDone={rangeDone} snap={rangeSnap} snapping={!!snapGrid} rangeMinLength={rangeMinLength} onSeek={(t) => seek(t, false)} onSeekDone={seekDone} />
              <SectionLane
                song={song}
                pps={pps}
                width={width}
                selectedId={selectedSection?.id ?? null}
                loopId={loopedSection?.id ?? null}
                snap={snapGrid}
                locked={recording}
                onSelect={(id) => setSelection(id ? { kind: 'section', id } : null)}
                onEdit={(id, changes) => change((s) => editSection(s, id, changes, new Date()))}
                onMove={(id, at) => change((s) => moveSectionTo(s, id, at, newId, new Date()), { now: true })}
                onDragging={setSectionDragging}
              />
              <BeatGrid pps={pps} grid={song} width={width} />
              <WordsLane song={song} shape={wordsLane} pps={pps} width={width} onSeek={(t) => !justDragged() && seek(t)} />
              {lanes.map(({ track }, i) => (
                <React.Fragment key={track?.id ?? 'new'}>
                <Pressable
                  accessibilityLabel={track ? `${track.name} timeline` : 'New track timeline'}
                  onPress={(e) => {
                    if (justDragged()) return;
                    const x = pressPosition(e).x;
                    seek(x / pps);
                    // While picking, a tap off the clips only moves the playhead: Done ends it.
                    if (!picking) setSelection(null);
                  }}
                  style={{ height: track ? rowH : NEW_ROW_H, borderBottomWidth: 1, borderBottomColor: c.border }}
                >
                  {track?.isGroup ? <GroupLane song={song} group={track} pps={pps} /> : null}
                  {track
                    ? track.clips.map((clip) => (
                        <ClipBlock
                          key={clip.id}
                          rowH={rowH}
                          song={song}
                          clip={clip}
                          pps={pps}
                          color={trackColor(song, track).block}
                          dim={isSilenced(track, song.tracks)}
                          selected={picking ? picking.includes(clip.id) : selection?.kind === 'clip' && selection.id === clip.id}
                          picking={picking ? !track.drums && !track.notes : false}
                          shift={picking && groupDrag !== null && picking.includes(clip.id) ? groupDrag : 0}
                          storage={storage}
                          // A Drums or note track's clip opens like any other (its strip has Edit beats or Edit notes); while picking, it can't be picked.
                          onPress={() => {
                            if (recording) return;
                            if (picking) return void (canPickClip(song, clip.id) && setPicked(togglePicked(picking, clip.id)));
                            // Tapping the open clip again puts it away.
                            if (selection?.kind === 'clip' && selection.id === clip.id) return void setSelection(null);
                            setSelection({ kind: 'clip', id: clip.id });
                          }}
                          // A double tap opens the clip's panel, as the Settings button does.
                          onSettings={recording ? undefined : () => {
                            if (selection?.kind === 'clip' && selection.id === clip.id) return setClipPanel(true);
                            panelFor.current = `clip:${clip.id}`;
                            setSelection({ kind: 'clip', id: clip.id });
                          }}
                          locked={recording}
                          snap={snapGrid}
                          lift={clipLift}
                          lifts={picking ? (canPickClip(song, clip.id) ? [...picking.filter((id) => id !== clip.id), clip.id] : []) : [clip.id]}
                          mode={selectedClip?.id === clip.id ? clipMode : null}
                          onStretch={(to) => void stretchClip({ song, clip, to, storage, change })}
                          onDrag={picking ? (by) => setGroupDrag(by === null ? null : groupShift(pickedClips(song, picking), by)) : undefined}
                          onMove={(by) => {
                            setGroupDrag(null);
                            if (picking) change((s) => moveClips(s, picking, by, settings.linesFollowClips, newId, new Date()), { now: true });
                            else moveOneClip(change, clip, by, settings.linesFollowClips);
                          }}
                          onTrim={(next) => trimClip(change, next)}
                          onCut={(at) => splitClipAt(change, clip, at)}
                        />
                      ))
                    : null}
                  {/* An empty track has nothing for the dips to turn down, so its lane stays clear. */}
                  {track && track.clips.length > 0 ? <DuckLane song={song} track={track} levels={levels} pps={pps} width={width} height={rowH} color={trackColor(song, track).line} /> : null}
                  {track ? (
                    <LineLanes
                      song={song}
                      track={track}
                      kind={shownLineKind(track, lineKind)}
                      pps={pps}
                      width={width}
                      height={rowH}
                      color={trackColor(song, track).line}
                      editing={selectedTrack?.id === track.id && !recording}
                      picked={selectedTrack?.id === track.id ? point : null}
                      onPick={setPoint}
                      onAdd={(at, value) => {
                        const added = withPointAdded(track, shownLineKind(track, lineKind), at, value);
                        if (!added) return;
                        change((s) => editTrack(s, track.id, added.changes, new Date()), { now: true });
                        setPoint(added.index);
                      }}
                    />
                  ) : null}
                  {recording && (transport.recordingTrack === (track?.id ?? 'new')) ? (
                    <View
                      pointerEvents="none"
                      style={{
                        position: 'absolute',
                        top: 4,
                        bottom: 4,
                        left: recordedFrom * pps,
                        width: Math.max(2, (transport.position - recordedFrom) * pps),
                        borderRadius: radius.md,
                        backgroundColor: c.record,
                        opacity: 0.35,
                      }}
                    />
                  ) : null}
                  {i === heardIn ? <HeardClip transport={transport} pps={pps} height={track ? rowH : NEW_ROW_H} color={trackColor(song, audioTrack).line} /> : null}
                </Pressable>
                {track && lanesOpen === track.id && lanesOf(song, track).length > 1 ? (
                  <LaneRows song={song} track={track} color={trackColor(song, track)} pps={pps} width={width} storage={storage} change={change} locked={recording} />
                ) : null}
                {track && showsNotes(track) ? <NotesLaneRow song={song} track={track} color={trackColor(song, track).line} pps={pps} width={width} storage={storage} change={change} playback={playback} playing={songPlaying} /> : null}
                {track && showsTab(track) ? <TabLaneRow song={song} track={track} color={trackColor(song, track).line} pps={pps} width={width} storage={storage} change={change} /> : null}
                </React.Fragment>
              ))}
              <Playhead transport={transport} held={scrubbing} pps={pps} rulerH={RULER_H} wordsTop={RULER_H + SECTION_H} words={wordsLane} />
              {selectedSection && !sectionPanel && !sectionDragging ? (
                <SectionBar
                  section={selectedSection}
                  top={RULER_H + SECTION_H + 4}
                  pps={pps}
                  width={width}
                  looping={rangeIsOn(loopRange, selectedSection.start, selectedSection.end)}
                  disabled={loopLocked}
                  onLoop={(on) => (on ? loopOver(selectedSection.start, selectedSection.end) : loopOff())}
                  onMore={() => setSectionPanel(true)}
                />
              ) : null}
              <ClipLiftLayer lift={clipLift} colorOf={(t) => trackColor(song, t).block} storage={storage} />
            </View>
          </HeldScrollView>
          {/* Keep and × take the place of the row's Sound button while what was just played is on it. */}
          {!audioTrack && offerShown(transport)?.clip ? null : (
            <NewTrackSlot
              lift={clipLift}
              armed={armed === 'new'}
              growing={(recording && transport.recordingTrack === 'new') || (!audioTrack && heardShown(transport))}
              disabled={recording}
              settings={settings}
              storage={storage}
              onPick={(newTrackSound) => void updateSettings({ newTrackSound })}
            />
          )}
          {heardIn >= 0 ? <HeardButtons transport={transport} top={lanesTop + rowTop(rows, heardIn)} height={rows[heardIn].height} onKeep={() => void transport.listening.keep(audioTrack?.id ?? null)} /> : null}
          </View>
        </View>
        )}

        {song.tracks.length === 0 ? (
          <View style={{ padding: space.lg, gap: space.xs }}>
            <Body>Record the first track, or add a take from the Takes tab.</Body>
            <Body soft>Then record over it: each new track plays along with the ones before it. Use headphones so the microphone only hears you.</Body>
          </View>
        ) : null}

        {!hasPanel && !inspector && song.tracks.length > 0 ? (
          <View style={{ padding: space.lg }}>
            <View style={{ flexDirection: 'row', gap: space.sm, alignItems: 'center', justifyContent: 'center', paddingVertical: space.md }}>
              <Icon name="hand.tap" color={c.inkFaint} size={14} fallback="i" />
              <Text style={{ color: c.inkFaint, fontSize: size.small, flexShrink: 1 }}>
                {mixing
                  ? "Tap a strip's name for its settings, or an effect to change it."
                  : picking
                  ? PICKING_HINT
                  : lanesOpen
                  ? 'Drag across a recording to use it for that stretch. A tap takes the whole bar.'
                  : column === 'tiles'
                  ? "Hold a clip to carry it anywhere, or tap it to trim, fade, split or copy it. Tap a track's picture for its volume, mute, solo and record, then Sound for its effects."
                  : "Hold a clip to carry it anywhere, or tap it to trim, fade, split or copy it. Tap a track's name for its settings and effects."}
              </Text>
            </View>
          </View>
        ) : null}
      </HeldScrollView>
      {hasPanel ? (
        <PanelDock key={panelKey} fill={notesShown} rise={!dockWas.current} edge={dock.edge} extent={dock.size} range={dock.range} fixed={inspector} onResize={onPanelResize} onClose={closePanel}>
          {panel}
        </PanelDock>
      ) : inspector ? (
        <EmptyInspector width={dock.size} text={song.tracks.length === 0 ? INSPECTOR_SAYS.noTracks : drawer.mixing ? INSPECTOR_SAYS.mixer : picking ? PICKING_HINT : lanesOpen ? 'Drag across a recording to use it for that stretch. A tap takes the whole bar.' : INSPECTOR_SAYS.timeline} />
      ) : null}
      <CopiedNote copied={copied} />
      </View>

      {drawer.shown && drawerTrack && (!hasPanel || inspector) ? (
        <DeskDrawer song={song} track={drawerTrack} change={change} transport={transport} storage={storage} settings={settings} updateSettings={updateSettings} selected={selection} onOpen={openFromMixer} playing={songPlaying} playback={playback} recording={recording} loopRange={loopRange} onLoop={setLoop} noteView={noteView} onNoteView={setNoteView} onSeek={seek} keys={keysPlayback} onRecorder={setKeysRecorder} />
      ) : null}

      {column === 'tiles' && dockTrack && !mixing && !hasPanel ? (
        <TrackDock
          track={dockTrack}
          color={trackColor(song, dockTrack).block}
          armed={armed === dockTrack.id}
          disabled={recording}
          onMute={() => change((s) => editTrack(s, dockTrack.id, { muted: !dockTrack.muted }, new Date()))}
          onSolo={() => change((s) => editTrack(s, dockTrack.id, { solo: !dockTrack.solo }, new Date()))}
          onArm={() => arm(dockTrack.id)}
          onSound={() => setSelection({ kind: 'track', id: dockTrack.id })}
          onEdit={(changes) => change((s) => editTrack(s, dockTrack.id, changes, new Date()))}
        />
      ) : null}
      {split ? null : <LayerTransport
        song={song}
        change={change}
        transport={transport}
        bottom={insets.bottom}
        armedName={armedTrack ? armedTrack.name : 'a new track'}
        loop={loopSection}
        onBackToStart={scrollToStart}
        timelineAtStart={atStart}
        metronome={settings.metronome}
        onMetronome={() => void updateSettings({ metronome: !settings.metronome })}
        onRecord={startRecording}
        keys={transport.drumTake ? { trackId: transport.drumTake.trackId, recording: true, start: () => {}, stop: () => void transport.stop() } : keysRecorder}
      />}
      {fromFiles.sheet}
      {fromMidi.sheet}
      {grouping.sheet}
    </View>
    </TimelineScrollContext.Provider>
    </ScrollHoldContext.Provider>
  );
}

/** The beat grid behind the tracks' clips: a faint line on each beat, a stronger one on each bar. One layer under every row, so a long song doesn't need a line in each. */
function BeatGrid({ pps, grid, width }: { pps: number; grid: Pick<Song, 'bpm' | 'beatsPerBar' | 'barOne'>; width: number }) {
  const c = useColors();
  const { bpm, beatsPerBar, barOne } = grid;
  const lines = useMemo(() => gridLines(pps, { bpm, beatsPerBar, barOne }, width), [pps, bpm, beatsPerBar, barOne, width]);
  if (!lines.length) return null;
  return (
    <View pointerEvents="none" style={{ position: 'absolute', top: RULER_H + SECTION_H, bottom: 0, left: 0, right: 0 }}>
      {lines.map((l) => (
        <View key={l.at} style={{ position: 'absolute', top: 0, bottom: 0, left: l.at * pps, width: 1, backgroundColor: c.inkFaint, opacity: l.bar ? 0.28 : 0.12 }} />
      ))}
    </View>
  );
}

function Ruler({
  width,
  pps,
  grid,
  range,
  rangeLocked,
  onRange,
  onRangeToggle,
  onRangeDone,
  snap,
  snapping,
  rangeMinLength,
  onSeek,
  onSeekDone,
}: {
  width: number;
  pps: number;
  /** The song's tempo, time signature and where bar 1 starts, for the bar numbers. */
  grid: Pick<Song, 'bpm' | 'beatsPerBar' | 'barOne'>;
  /** The loop range, drawn on the strip along the top and tinted across the bars it covers. */
  range: LoopRange | null;
  /** Something is recording or playing a take, which the loop can't change under. */
  rangeLocked: boolean;
  /** The range as a drag along the strip changes it. */
  onRange: (range: LoopRange) => void;
  /** A tap on the range switches it on or off. */
  onRangeToggle: () => void;
  /** A drag along the strip is let go. */
  onRangeDone: () => void;
  snap: (t: number) => number;
  /** Whether Snap is on, so `snap` moves on to steps. */
  snapping: boolean;
  rangeMinLength: number;
  onSeek: (t: number) => void;
  /** The finger is let go: while the song plays, it goes on from there. */
  onSeekDone: () => void;
}) {
  const c = useColors();
  const step = rulerStep(pps);
  // With a tempo the ruler counts bars, the way the song is written; without one, seconds.
  const bars = gridLines(pps, grid, width, 14).filter((l) => l.bar);
  const marks: { at: number; label: string }[] = bars.length
    ? bars.map((l) => ({ at: l.at, label: String(l.number) }))
    : (() => {
        const out: { at: number; label: string }[] = [];
        for (let t = 0; t * pps < width; t += step) out.push({ at: t, label: formatTime(t) });
        return out;
      })();
  // A touch on the ruler puts the playhead there and a drag along it carries the playhead with the finger
  // (onSeek snaps it to the beats while Snap is on). Scrolling the timeline is done on the lanes below.
  const holdTimeline = useScrollHold('across');
  const latest = useRef({ pps, onSeek, onSeekDone });
  latest.current = { pps, onSeek, onSeekDone };
  const startX = useRef(0);
  const responder = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onMoveShouldSetPanResponder: () => true,
        onPanResponderTerminationRequest: () => false,
        onPanResponderGrant: (e) => {
          holdTimeline(true);
          startX.current = e.nativeEvent.locationX;
          latest.current.onSeek(startX.current / latest.current.pps);
        },
        onPanResponderMove: (_e, g) => latest.current.onSeek((startX.current + g.dx) / latest.current.pps),
        onPanResponderRelease: () => {
          holdTimeline(false);
          latest.current.onSeekDone();
        },
        onPanResponderTerminate: () => {
          holdTimeline(false);
          latest.current.onSeekDone();
        },
      }),
    [holdTimeline],
  );
  // The loop strip: a drag from an end resizes the range, from its middle moves it, from anywhere else makes a new one, and a tap on it
  // switches it on or off. The strip is its own responder, so the ruler below keeps moving the playhead.
  const latestRange = useRef({ pps, range, rangeLocked, onRange, onRangeToggle, onRangeDone, snap, snapping, rangeMinLength });
  latestRange.current = { pps, range, rangeLocked, onRange, onRangeToggle, onRangeDone, snap, snapping, rangeMinLength };
  const drag = useRef<{ grab: RangeGrab; t0: number; from: LoopRange | null; moved: boolean; /** Where it was at the last move. */ at?: LoopRange }>({ grab: 'new', t0: 0, from: null, moved: false });
  const stripResponder = useMemo(() => {
    const finish = () => {
      holdTimeline(false);
      const { grab, moved } = drag.current;
      if (moved) latestRange.current.onRangeDone();
      else if (grab !== 'new') latestRange.current.onRangeToggle();
    };
    return PanResponder.create({
      onStartShouldSetPanResponder: () => !latestRange.current.rangeLocked,
      onMoveShouldSetPanResponder: () => !latestRange.current.rangeLocked,
      onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: (e) => {
        holdTimeline(true);
        const { pps: p, range: r } = latestRange.current;
        const t0 = e.nativeEvent.locationX / p;
        drag.current = { grab: grabRange(r, t0, p, RANGE_REACH), t0, from: r, moved: false };
      },
      onPanResponderMove: (_e, g) => {
        const d = drag.current;
        if (!d.moved && Math.abs(g.dx) < 4) return;
        d.moved = true;
        const { pps: p, snap: sn, rangeMinLength: min } = latestRange.current;
        const next = dragRange(d.grab, d.from, d.t0, d.t0 + g.dx / p, sn, min);
        // Snapped, it holds still between steps: a tick as either end lands on another one.
        if (latestRange.current.snapping && d.at && (steppedOn(d.at.start, next.start) || steppedOn(d.at.end, next.end))) tap();
        d.at = next;
        latestRange.current.onRange(next);
      },
      onPanResponderRelease: finish,
      onPanResponderTerminate: finish,
    });
  }, [holdTimeline]);
  return (
    <View
      {...responder.panHandlers}
      accessible
      accessibilityLabel="Timeline ruler. Tap or drag to move the playhead."
      style={{ height: RULER_H, borderBottomWidth: 1, borderBottomColor: c.border, backgroundColor: c.surface }}
    >
      {range && range.on ? <View pointerEvents="none" style={{ position: 'absolute', left: range.start * pps, width: (range.end - range.start) * pps, top: RANGE_STRIP_H, bottom: 0, backgroundColor: c.accentSoft }} /> : null}
      {marks.map((m) => (
        <View key={m.at} pointerEvents="none" style={{ position: 'absolute', left: m.at * pps, top: RANGE_STRIP_H, bottom: 0, borderLeftWidth: 1, borderLeftColor: c.border, paddingLeft: space.xxs, justifyContent: 'center' }}>
          <Text style={{ color: c.inkFaint, fontSize: size.tiny, ...tabular }}>{m.label}</Text>
        </View>
      ))}
      <View
        {...stripResponder.panHandlers}
        accessible
        accessibilityLabel={range ? (range.on ? 'Loop range. Drag an end to resize it, the middle to move it, or tap to turn it off.' : 'Loop range, off. Tap to turn it on.') : 'Loop strip. Drag along it to make a loop range.'}
        style={{ position: 'absolute', left: 0, right: 0, top: 0, height: RANGE_STRIP_H }}
      >
        {range ? (
          <View
            pointerEvents="none"
            style={{
              position: 'absolute',
              left: range.start * pps,
              width: (range.end - range.start) * pps,
              top: 1,
              height: RANGE_STRIP_H - 2,
              borderRadius: radius.xxs,
              backgroundColor: range.on ? c.accent : 'transparent',
              borderWidth: range.on ? 0 : 1,
              borderStyle: 'dashed',
              borderColor: c.inkFaint,
            }}
          />
        ) : null}
      </View>
    </View>
  );
}
