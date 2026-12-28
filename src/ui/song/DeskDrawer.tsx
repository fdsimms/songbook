import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Animated, PanResponder, Platform, ScrollView, Text, useWindowDimensions, View } from 'react-native';
import { clampDock, DOCK_STEP, dockDrag, dockDrop, drawerPane, drawerSizeKey, drawerWithEffects, type DrawerTab } from '../../core/layout';
import type { LoopRange } from '../../core/loopRange';
import type { Settings, Song, Track } from '../../core/types';
import type { KeysPlayback, KeysRecorder } from '../../state/useRecordKeys';
import type { Storage } from '../../state/storage';
import type { Change } from '../../state/useSong';
import type { Transport } from '../../state/useTransport';
import { Segmented } from '../kit';
import { PaneContext, radius, size, space, useColors, useWideScale, weight } from '../theme';
import { BeatTab } from './BeatTab';
import { EffectsTab } from './EffectsTab';
import { Mixer, useMixerButtons, type MixerOpen, type MixerSelected } from './Mixer';
import { MixerButtons } from './MixerButtons';
import { NoteEntryTab } from './NoteEntryTab';
import { useReportDrawerHeight } from './DeskReports';
import type { PluginPlayback } from './Plugins';
import { SendDragHint, useSendDragHint } from './SendDrag';
import { TrackAccent } from './TrackAccent';
import { TrackTile } from './TrackTile';
import { useTrackColor } from './trackColor';
import type { NoteView } from './useNoteEntry';

/** Narrower than this and the notes' tab leaves out the track's name. */
const NAMED_FROM = 1180;

/** The part of a track the drawer can show: a Drums track's beat or a Keys track's notes. */
const partOf = (track: Track) => (track.drums ? 'Beat' : track.notes ? 'Notes' : null);

/** What the drawer is on for a track: a track with no beat or notes shows its effects where another's would be. */
export const drawerTabFor = (tab: DrawerTab, track: Track): DrawerTab => (tab === 'part' && !partOf(track) ? 'effects' : tab);

/** Whether the drawer is there, whether it's on the mixer, and showing it on a tab. A phone has none. */
export function useDrawer(split: boolean, settings: Settings, updateSettings: (changes: Partial<Settings>) => Promise<void>) {
  const shown = split && settings.deskDrawer;
  return { shown, mixing: shown && settings.drawerTab === 'mixer', show: (drawerTab: DrawerTab) => void updateSettings({ deskDrawer: true, drawerTab }) };
}

/**
 * The drawer along the bottom of Tracks in a roomy window (`Settings.deskDrawer`, shown and hidden from the toolbar):
 * the mixer, the picked track's effects, and its beat or notes, under the timeline and the inspector. It follows the
 * track picked in the timeline, so it's never empty. Its top edge drags to make it taller or shorter.
 */
export function DeskDrawer({ song, track, change, transport, storage, settings, updateSettings, selected, onOpen, playing, playback, recording, loopRange, onLoop, noteView, onNoteView, onSeek, keys, onRecorder }: {
  song: Song;
  /** The track it's about: the one picked, or the last one that was. */
  track: Track;
  change: Change;
  transport: Transport;
  storage: Storage | null;
  settings: Settings;
  updateSettings(changes: Partial<Settings>): Promise<void>;
  /** What's open in the inspector, and opening something there from the mixer. */
  selected: MixerSelected | null;
  onOpen: (open: MixerOpen) => void;
  playing: boolean;
  playback: PluginPlayback;
  recording: boolean;
  /** The loop over the ruler, which a beat's or some notes' own Loop sets. */
  loopRange: LoopRange | null;
  onLoop: (range: LoopRange | null) => void;
  /** The view a Keys track's notes are in, moving the playhead from them, and the song to record along with. */
  noteView: NoteView;
  onNoteView: (view: NoteView) => void;
  onSeek: (t: number) => void;
  keys: KeysPlayback;
  onRecorder: (recorder: KeysRecorder | null) => void;
}) {
  const c = useColors();
  const { height: windowHeight } = useWindowDimensions();
  const [width, setWidth] = useState(0);
  const tab = drawerTabFor(settings.drawerTab, track);
  const pane = drawerPane(windowHeight, tab, settings.drawerSizes);
  // Taller while the keys have their effects over them, until it's dragged: the height saved is left as it was.
  const [withEffects, setWithEffects] = useState(false);
  const height = withEffects ? drawerWithEffects(windowHeight, pane.size) : pane.size;
  useReportDrawerHeight(height);
  const part = partOf(track);
  const tabs = (
    <Segmented
      compact
      options={[
        { value: 'mixer' as const, label: 'Mixer' },
        { value: 'effects' as const, label: 'Effects' },
        ...(part ? [{ value: 'part' as const, label: part }] : []),
      ]}
      value={tab}
      onChange={(drawerTab) => void updateSettings({ drawerTab })}
    />
  );
  const color = useTrackColor()(song, track).block;
  const head = (
    <>
      {tabs}
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm, maxWidth: 220 }}>
        <TrackTile track={track} color={color} side={26} />
        {/* The notes' own buttons need the row where it's narrow: the tile's color still says whose they are. */}
        {tab === 'part' && track.notes && width < NAMED_FROM ? null : <Text numberOfLines={1} style={{ flexShrink: 1, color: c.ink, fontSize: size.small, fontWeight: weight.semibold }}>{track.name}</Text>}
      </View>
    </>
  );
  return (
    <DrawerFrame
      onWidth={setWidth}
      height={height}
      range={pane.range}
      onResize={(to) => {
        setWithEffects(false);
        void updateSettings({ drawerSizes: { ...settings.drawerSizes, [drawerSizeKey(tab)]: to } });
      }}
      onHide={() => void updateSettings({ deskDrawer: false })}
    >
      {tab === 'mixer' ? (
        <MixerTab song={song} change={change} transport={transport} selected={selected} onOpen={onOpen} tabs={tabs} />
      ) : (
        <TrackAccent song={song} track={track}>
          {tab === 'part' && track.drums ? (
            <BeatTab key={track.id} head={head} song={song} storage={storage} track={track} color={color} change={change} transport={transport} disabled={recording} loopRange={loopRange} onLoop={onLoop} />
          ) : tab === 'part' ? (
            <NoteEntryTab key={track.id} head={head} song={song} storage={storage} track={track} color={color} change={change} transport={transport} loopRange={loopRange} onLoop={onLoop} view={noteView} onView={onNoteView} onSeek={onSeek} keys={keys} onRecorder={onRecorder} pluginPlayback={playback} onEffects={setWithEffects} />
          ) : (
            <EffectsTab key={track.id} song={song} track={track} storage={storage} change={change} playing={playing} playback={playback} head={head} />
          )}
        </TrackAccent>
      )}
    </DrawerFrame>
  );
}

/** The mixer in the drawer: the buttons that act on the whole mix are up beside the tabs, so the strips have the height. */
function MixerTab({ song, change, transport, selected, onOpen, tabs }: { song: Song; change: Change; transport: Transport; selected: MixerSelected | null; onOpen: (open: MixerOpen) => void; tabs: React.ReactNode }) {
  const [room, setRoom] = useState(0);
  const buttons = useMixerButtons({ song, selected, onOpen, comparing: transport.comparing, raw: transport.raw, onRaw: transport.setRaw });
  const hint = useSendDragHint(song.tracks.some((t) => !t.reference));
  return (
    <>
      {/* The strips need the drawer's height, so the hint is up here. */}
      <DrawerBar head={tabs} middle={hint.show ? <View style={{ flexShrink: 1, maxWidth: 300 }}><SendDragHint onDismiss={hint.dismiss} /></View> : null}>
        <MixerButtons buttons={buttons} layout="bar" />
      </DrawerBar>
      <ScrollView style={{ flex: 1 }} onLayout={(e) => setRoom(e.nativeEvent.layout.height)}>
        {room > 0 ? <Mixer song={song} change={change} selected={selected} onOpen={onOpen} mono={transport.mono} onMono={transport.setMono} room={room} /> : null}
      </ScrollView>
    </>
  );
}

/** The drawer's top row: its tabs and the track it's about, then what the tab itself has to press. */
export function DrawerBar({ head, middle, children }: { head: React.ReactNode; /** Beside the track's name. */ middle?: React.ReactNode; /** At the right. */ children?: React.ReactNode }) {
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', columnGap: space.md, rowGap: space.sm, paddingHorizontal: space.lg, paddingTop: space.md, paddingBottom: space.smd }}>
      {head}
      {middle}
      <View style={{ flexGrow: 1 }} />
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm }}>{children}</View>
    </View>
  );
}

const SETTLE_MS = 180;

/** The drawer itself and the handle on its top edge: it follows the finger, stays where it's let go, and dragged well past its least it hides. A tap on the handle makes it as tall as it goes, and back. */
function DrawerFrame({ height, range, onWidth, onResize, onHide, children }: { height: number; onWidth: (width: number) => void; range: ReturnType<typeof drawerPane>['range']; onResize: (height: number) => void; onHide: () => void; children: React.ReactNode }) {
  const c = useColors();
  const wide = useWideScale();
  const drawn = useRef(new Animated.Value(height)).current;
  useEffect(() => drawn.setValue(height), [height, drawn]);
  const live = useRef({ height, range, onResize, onHide });
  live.current = { height, range, onResize, onHide };
  const drag = useMemo(() => {
    const settle = (to: number, then?: () => void) => Animated.timing(drawn, { toValue: to, duration: SETTLE_MS, useNativeDriver: false }).start(({ finished }) => void (finished && then?.()));
    return PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onPanResponderTerminationRequest: () => false,
      onPanResponderMove: (_e, g) => {
        // On the web a drag also selects the text it passes over.
        if (Platform.OS === 'web') window.getSelection?.()?.removeAllRanges();
        const l = live.current;
        drawn.setValue(dockDrag('bottom', l.height, g.dx, g.dy, l.range));
      },
      onPanResponderRelease: (_e, g) => {
        const l = live.current;
        const drop = dockDrop('bottom', l.height, g.dx, g.dy, l.range);
        if (drop.kind === 'close') settle(0, l.onHide);
        else settle(drop.size, () => l.onResize(drop.size));
      },
      onPanResponderTerminate: () => settle(live.current.height),
    });
  }, [drawn]);
  const onAction = (name: string) => {
    if (name === 'hide') return onHide();
    onResize(clampDock(height + (name === 'increment' ? DOCK_STEP : -DOCK_STEP), range));
  };
  return (
    <Animated.View onLayout={(e) => onWidth(e.nativeEvent.layout.width)} style={{ height: drawn, borderTopLeftRadius: radius.lg, borderTopRightRadius: radius.lg, borderTopWidth: 1, borderColor: c.border, backgroundColor: c.pane, overflow: 'hidden' }}>
      <PaneContext.Provider value>{children}</PaneContext.Provider>
      <View
        {...drag.panHandlers}
        accessible
        accessibilityRole="adjustable"
        accessibilityLabel="Drawer handle. Drag up or down to change its height, or all the way down to hide it."
        accessibilityActions={[{ name: 'increment', label: 'Make the drawer taller' }, { name: 'decrement', label: 'Make the drawer shorter' }, { name: 'hide', label: 'Hide the drawer' }]}
        onAccessibilityAction={(e) => onAction(e.nativeEvent.actionName)}
        style={{ position: 'absolute', top: 0, left: 0, right: 0, height: space.lg, alignItems: 'center', paddingTop: space.xs, cursor: 'row-resize' as never }}
      >
        <View style={{ width: Math.round(40 * wide), height: 4, borderRadius: radius.pill, backgroundColor: c.inkFaint }} />
      </View>
    </Animated.View>
  );
}
