import type { SFSymbol } from 'expo-symbols';
import { useRouter } from 'expo-router';
import React, { useContext, useEffect, useState } from 'react';
import { Text, View } from 'react-native';
import { NoTextScale } from '../AppFont';
import { deskShowsSongReadout } from '../../core/layout';
import { isCover } from '../../core/cover';
import { NAME_THIS_SONG, needsName, UNTITLED } from '../../core/song';
import { barBeat, formatTenths, tempoText } from '../../core/timeline';
import { signatureLabel } from '../../core/timeSignature';
import type { Section, Song, SongSummary } from '../../core/types';
import type { Change } from '../../state/useSong';
import type { Transport } from '../../state/useTransport';
import { Icon, IconButton, Segmented, tap } from '../kit';
import { ListeningMark } from './HeardClip';
import { SongDetailsContext } from './SongDetails';
import { MoreMenu, type MenuItem } from '../MoreMenu';
import { GhostText, Skeleton } from '../Skeleton';
import { openSpotlight } from '../Spotlight';
import { OpenSongTile } from '../SongTile';
import { radius, size, space, tabular, useColors, useWideScale, weight } from '../theme';
import { ABButton, HearingReference } from './ComparePanel';
import { backToStart, backToStartDisabled, PlayheadSteps } from './LayerTransport';
import { PlayStopButton, RecordButton } from './TransportButtons';
import { MixMeter } from './LayerMeters';
import { Meter } from './Meter';
import { useMetronomeButton } from './useMetronomeButton';

/**
 * The song screen's toolbar and status bar in a roomy window (`songLayout().split`, src/core/layout.ts),
 * laid out the way a desktop DAW is: one slim row at the top with the transport and a readout of the
 * time, tempo, time signature and key in the middle, and a status bar along the bottom with what a
 * recording goes onto, the loop, the meters and the playhead's steps. On a phone the same controls are
 * the header (`SongHeader`) and the bar under the pane (`LayerTransport`, the Takes tab's record button).
 */

/**
 * The toolbar's height, so the panes under it start in the same place on every song. This and the sizes below are at
 * phone scale: a roomy window draws its text `WIDE_SCALE` larger (src/core/layout.ts), so each is multiplied by
 * `useWideScale()` where it's used, or the larger text fills boxes drawn for the smaller.
 */
export const DESK_TOOLBAR_H = 52;
/** The status bar's least height, which `DeskFrame` holds: the playhead's steps set it, and they go while recording. */
const DESK_STATUS_MIN_H = 36;
const BUTTON = 32;
/** The song's tile beside its name. */
const TILE = 28;

/** A square button in the toolbar: an icon, tinted and washed when it's on. */
function ToolButton({ icon, fallback, label, onPress, disabled, on, color, background }: { icon: SFSymbol; fallback: string; label: string; onPress: () => void; disabled?: boolean; /** A toggle that's on: the accent on its pale wash. */ on?: boolean; color?: string; background?: string }) {
  const c = useColors();
  return (
    <IconButton
      square
      icon={icon}
      fallback={fallback}
      label={label}
      on={on}
      disabled={disabled}
      hitSlop={4}
      diameter={BUTTON}
      color={color ?? c.inkSoft}
      background={background ?? (on ? c.accentSoft : undefined)}
      onPress={() => {
        tap();
        onPress();
      }}
    />
  );
}


/** One cell of the readout: a value over what it is. Gray (`waiting`) while the song that says is read. */
function Readout({ value, caption, wide, color, mark, waiting }: { value: string; caption: string; waiting?: boolean; wide?: boolean; color?: string; /** Beside the caption, which stays where it is as this comes and goes. */ mark?: React.ReactNode }) {
  const c = useColors();
  const scale = useWideScale();
  const valueStyle = { fontSize: (wide ? size.lead : size.small) * scale, fontWeight: weight.semibold, ...tabular };
  // The toolbar's height follows the window and not the text size, so these do too: two larger lines were cut off in it.
  return (
    <View style={{ paddingHorizontal: space.md, alignItems: 'center', justifyContent: 'center', minWidth: wide ? Math.round(104 * scale) : undefined }}>
      <NoTextScale>
        {waiting ? (
          <Skeleton>
            <GhostText style={valueStyle}>{value}</GhostText>
          </Skeleton>
        ) : (
          <Text numberOfLines={1} style={[valueStyle, { color: color ?? c.ink }]}>
            {value}
          </Text>
        )}
        <View>
          <Text numberOfLines={1} style={{ color: c.inkSoft, fontSize: size.micro * scale, ...tabular }}>
            {caption}
          </Text>
          {mark ? <View style={{ position: 'absolute', left: '100%', top: 0, bottom: 0, paddingLeft: space.xs, justifyContent: 'center' }}>{mark}</View> : null}
        </View>
      </NoTextScale>
    </View>
  );
}

/** What a roomy window shows when the song isn't there: the toolbar's and status bar's frame with only Back in it. `children` is the body. */
export function DeskFrame({ top, bottom, children }: { top: number; bottom: number; children?: React.ReactNode }) {
  const c = useColors();
  const router = useRouter();
  const wide = useWideScale();
  return (
    <View style={{ flex: 1 }}>
      <View style={{ paddingTop: top, backgroundColor: c.surface }}>
        <View style={{ height: Math.round(DESK_TOOLBAR_H * wide), flexDirection: 'row', alignItems: 'center', paddingHorizontal: space.md, backgroundColor: c.surface, borderBottomWidth: 1, borderBottomColor: c.border }}>
          <ToolButton icon="chevron.left" fallback="‹" label="Back" onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))} />
        </View>
      </View>
      <View style={{ flex: 1 }}>{children}</View>
      <View style={{ paddingBottom: bottom, backgroundColor: c.surface }}>
        <View style={{ minHeight: Math.round(DESK_STATUS_MIN_H * wide), borderTopWidth: 1, borderTopColor: c.border }} />
      </View>
    </View>
  );
}

/**
 * The widths a toolbar was last drawn with (`toolbarW` and the rest in `DeskToolbar`). The next one starts from them, so the
 * song's takes over from its skeleton's, and the next song's from this one's, with no frame of nothing between them.
 */
let lastDrawn = { toolbar: 0, center: 0, actions: 0, songReadout: 0, readoutShown: true };

export function DeskToolbar({
  song,
  known,
  waiting,
  transport,
  view,
  onView,
  viewLocked,
  lyricsShown,
  onLyrics,
  inspectorShown,
  onInspector,
  drawerShown,
  onDrawer,
  canUndo,
  onUndo,
  canRedo,
  onRedo,
  more,
  lockBack,
  loop,
  metronome,
  onMetronome,
  onRecord,
  onBackToStart,
  timelineAtStart,
  handRecording,
}: {
  song: Song;
  /** The song as the song list has it, for its tile until its own is ready. */
  known?: SongSummary;
  /** The song is still being read (src/ui/skeletons/SongPage.tsx), and `song` is only what's known of it: what plays, records or changes it can't be used yet. */
  waiting?: boolean;
  transport: Transport;
  view: 'takes' | 'layers';
  onView: (v: 'takes' | 'layers') => void;
  /** Switching between Takes and Tracks waits while recording or saving a take, not while playing. */
  viewLocked: boolean;
  lyricsShown: boolean;
  onLyrics: () => void;
  inspectorShown: boolean;
  onInspector: () => void;
  /** The drawer along the bottom of Tracks (DeskDrawer.tsx), which Takes doesn't have. */
  drawerShown: boolean;
  onDrawer: () => void;
  canUndo: boolean;
  onUndo: () => void;
  canRedo: boolean;
  onRedo: () => void;
  more: MenuItem[];
  /** Recording: no way back until it stops. */
  lockBack: boolean;
  /** The section looping on Tracks, which Play loops. */
  loop: Section | null;
  metronome: boolean;
  onMetronome: () => void;
  /** Record: a take on Takes, the armed track on Tracks. */
  onRecord: () => void;
  /** Back to the start also brings the timeline's scroll back to the beginning. */
  onBackToStart: () => void;
  /** The Tracks timeline is scrolled to its start (true where it isn't shown): with the playhead at 0, Back to the start has nothing to do. */
  timelineAtStart: boolean;
  /** The Tracks keyboard or pads are recording, so Record stops it. */
  handRecording: boolean;
}) {
  const c = useColors();
  const router = useRouter();
  const wide = useWideScale();
  const click = useMetronomeButton(song, metronome, onMetronome);
  // Widths as drawn, for what the toolbar has room for (`deskShowsSongReadout`).
  const [toolbarW, setToolbarW] = useState(lastDrawn.toolbar);
  const [centerW, setCenterW] = useState(lastDrawn.center);
  const [actionsW, setActionsW] = useState(lastDrawn.actions);
  const [songReadoutW, setSongReadoutW] = useState(lastDrawn.songReadout);
  const [songReadout, setSongReadout] = useState(lastDrawn.readoutShown);
  // Back and the song's tile stay while the readout is whole; the name gives up its room first. Once the readout is
  // cut down, the tile goes too, which leaves room for the A/B button in the narrowest window.
  const songMin = Math.round(BUTTON * wide) + space.sm + Math.round(TILE * wide);
  const room = toolbarW - 2 * space.smd * space.md - songMin;
  const fits = deskShowsSongReadout({ room, center: centerW, actions: actionsW, songReadout: songReadoutW, showing: songReadout });
  if (toolbarW > 0 && actionsW > 0 && centerW > 0 && fits !== songReadout) setSongReadout(fits);
  // The first frame is drawn before any of those widths are known, and lays the title and the right-hand buttons out
  // wrongly (the transport lands over Takes and Tracks) until they are. Everything but Back stays invisible until the
  // widths are in and the readout has settled, once: a later resize adjusts in place. The first toolbar since the app opened
  // is the only one to wait for them (`lastDrawn`).
  const [ready, setReady] = useState(false);
  if (!ready && toolbarW > 0 && actionsW > 0 && centerW > 0 && fits === songReadout) setReady(true);
  const hold = ready ? null : ({ opacity: 0 } as const);
  useEffect(() => {
    if (ready) lastDrawn = { toolbar: toolbarW, center: centerW, actions: actionsW, songReadout: songReadoutW, readoutShown: songReadout };
  }, [ready, toolbarW, centerW, actionsW, songReadoutW, songReadout]);
  const running = transport.mode !== 'stopped';
  const recording = transport.mode === 'recording';
  const counting = transport.countingIn;
  // A take playing on its own has its own clock, and no bar or beat.
  const position = transport.playingTakeId ? transport.takePosition : transport.position;
  const bb = transport.playingTakeId ? null : barBeat(position, song);
  const sub = counting ? 'Count-in' : transport.looping && transport.pass > 0 ? `Loop ${transport.pass}` : bb ? `Bar ${bb.replace('.', ', beat ')}` : 'Time';
  const naming = needsName(song);
  const openDetails = useContext(SongDetailsContext);
  const title = naming ? NAME_THIS_SONG : song.title.trim() || UNTITLED;
  const artist = isCover(song) ? song.artist?.trim() : '';
  return (
    <View onLayout={(e) => setToolbarW(e.nativeEvent.layout.width)} style={{ height: Math.round(DESK_TOOLBAR_H * wide), flexDirection: 'row', alignItems: 'center', gap: space.md, paddingHorizontal: space.md, backgroundColor: c.surface, borderBottomWidth: 1, borderBottomColor: c.border }}>
      {/* The song: back, its tile and its name. Takes the room the right-hand side doesn't, so the transport stays centered while it can. */}
      <View style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: space.sm, minWidth: songReadout ? songMin : Math.round(BUTTON * wide) }}>
        <View style={{ opacity: lockBack ? 0 : 1 }} pointerEvents={lockBack ? 'none' : 'auto'}>
          <ToolButton icon="chevron.left" fallback="‹" label="Back" onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))} />
        </View>
        {songReadout ? (
          <View style={hold}>
            <OpenSongTile song={waiting ? null : song} known={known} side={TILE} />
          </View>
        ) : null}
        <View style={[{ flexShrink: 1, minWidth: 0 }, hold]}>
          {waiting && !known ? (
            <Skeleton>
              <GhostText style={{ fontSize: size.body, fontWeight: weight.semibold }}>Song title</GhostText>
            </Skeleton>
          ) : (
            <Text accessibilityRole={naming ? 'button' : 'header'} onPress={naming ? () => openDetails?.('title') : undefined} numberOfLines={1} style={{ color: naming ? c.inkSoft : c.ink, fontSize: size.body, fontWeight: weight.semibold }}>
              {title}
            </Text>
          )}
          {artist ? (
            <Text numberOfLines={1} style={{ color: c.inkSoft, fontSize: size.tiny }}>
              {artist}
            </Text>
          ) : null}
        </View>
      </View>

      {/* The transport, and the readout beside it. */}
      <View onLayout={(e) => setCenterW(Math.ceil(e.nativeEvent.layout.width))} pointerEvents={ready ? 'auto' : 'none'} style={[{ flexDirection: 'row', alignItems: 'center', gap: space.sm }, hold]}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.xsm }}>
          {recording ? (
            <ToolButton
              icon={transport.marksMade > 0 ? 'flag.fill' : 'flag'}
              fallback="⚑"
              label={transport.marksMade > 0 ? `Mark this moment. ${transport.marksMade} marked so far.` : 'Mark this moment'}
              color={c.accent}
              onPress={transport.mark}
            />
          ) : (
            <ToolButton
              icon="backward.end.fill"
              fallback="⏮"
              label="Back to the start"
              disabled={backToStartDisabled(transport, timelineAtStart)}
              onPress={() => {
                onBackToStart();
                backToStart(transport, loop);
              }}
            />
          )}
          <PlayStopButton
            wide
            playing={(running && !recording) || transport.stream.playing}
            starting={transport.starting === 'song'}
            diameter={BUTTON}
            label={(running && !recording) || transport.stream.playing ? 'Stop' : loop ? `Play ${loop.name} on a loop` : 'Play'}
            disabled={waiting || recording}
            onPress={() => (running || transport.stream.playing ? void transport.stop() : void transport.playSong(undefined, loop))}
          />
          <RecordButton
            recording={recording || handRecording}
            starting={transport.starting === 'recording'}
            saving={transport.saving}
            diameter={BUTTON}
            label={recording || handRecording ? 'Stop recording' : view === 'takes' ? 'Record a take' : 'Record'}
            disabled={waiting || !transport.available}
            onPress={() => (recording ? void transport.stop() : onRecord())}
          />
          <ToolButton
            icon="metronome"
            fallback="♩"
            label={click.label}
            on={click.on}
            disabled={waiting}
            onPress={click.onPress}
          />
        </View>
        <View style={{ flexDirection: 'row', alignItems: 'stretch', height: Math.round(BUTTON * wide) + 6, borderRadius: radius.sm, borderWidth: 1, borderColor: c.border, backgroundColor: c.bg }}>
          <Readout wide value={counting ? 'Count-in' : formatTenths(Math.max(0, position))} caption={counting ? ' ' : sub} color={recording ? c.record : undefined} mark={<ListeningMark transport={transport} scale={wide} />} />
          {songReadout ? (
            <View onLayout={(e) => setSongReadoutW(Math.ceil(e.nativeEvent.layout.width))} style={{ flexDirection: 'row', alignItems: 'stretch' }}>
              {song.bpm || waiting ? (
                <>
                  <View style={{ width: 1, backgroundColor: c.border }} />
                  <Readout value={waiting ? '120' : tempoText(song)} caption="BPM" waiting={waiting} />
                  <Readout value={signatureLabel(song)} caption="Time" waiting={waiting} />
                </>
              ) : null}
              {song.key.trim() || waiting ? <Readout value={waiting ? 'G' : song.key.trim()} caption="Key" waiting={waiting} /> : null}
            </View>
          ) : null}
        </View>
        <ABButton song={song} transport={transport} diameter={BUTTON} />
      </View>

      {/* What's shown, and what to do to the song. */}
      <View pointerEvents={ready ? 'auto' : 'none'} style={[{ flex: 1, minWidth: actionsW, flexDirection: 'row', justifyContent: 'flex-end' }, hold]}>
      <View onLayout={(e) => setActionsW(Math.ceil(e.nativeEvent.layout.width))} style={{ flexDirection: 'row', alignItems: 'center', gap: space.xs }}>
        <Segmented
          compact
          height={Math.round((BUTTON - 4) * wide)}
          options={[
            { value: 'takes', label: 'Takes' },
            { value: 'layers', label: 'Tracks' },
          ]}
          value={view}
          disabled={viewLocked}
          onChange={(v) => !viewLocked && onView(v)}
        />
        <View style={{ width: space.sm }} />
        <ToolButton icon="sidebar.left" fallback="◧" label={lyricsShown ? 'Hide the lyrics' : 'Show the lyrics'} on={lyricsShown} onPress={onLyrics} />
        <ToolButton icon="rectangle.bottomthird.inset.filled" fallback="⬓" label={drawerShown ? 'Hide the drawer' : 'Show the drawer'} disabled={view !== 'layers'} on={drawerShown && view === 'layers'} onPress={onDrawer} />
        <ToolButton icon="sidebar.right" fallback="◨" label={inspectorShown ? 'Hide the inspector' : 'Show the inspector'} on={inspectorShown} onPress={onInspector} />
        {/* Not while recording: a result would leave the screen, as Back would, which is hidden then too. */}
        <ToolButton icon="magnifyingglass" fallback="⌕" label="Search" disabled={lockBack} onPress={openSpotlight} />
        <ToolButton icon="arrow.uturn.backward" fallback="↶" label="Undo" disabled={!canUndo} onPress={onUndo} />
        <ToolButton icon="arrow.uturn.forward" fallback="↷" label="Redo" disabled={!canRedo} onPress={onRedo} />
        {waiting ? (
          <ToolButton icon="ellipsis" fallback="⋯" label="More" disabled onPress={() => undefined} />
        ) : (
          <MoreMenu items={more} label="More" icon="ellipsis" fallback="⋯" diameter={BUTTON} color={c.inkSoft} />
        )}
      </View>
      </View>
    </View>
  );
}

/**
 * The status bar along the bottom: what a recording goes onto and the loop, with the steps that move the
 * playhead a beat or a bar (`canMovePlayhead`); the level meter while recording, the mix's while playing.
 */
export function DeskStatus({ song, change, transport, view, armedName }: { song: Song; change: Change; transport: Transport; view: 'takes' | 'layers'; armedName: string }) {
  const c = useColors();
  const wide = useWideScale();
  const running = transport.mode !== 'stopped';
  const recording = transport.mode === 'recording';
  return (
    <View style={{ minHeight: Math.round(DESK_STATUS_MIN_H * wide), flexDirection: 'row', alignItems: 'center', gap: space.md, paddingHorizontal: space.md, paddingVertical: space.xs, backgroundColor: c.surface, borderTopWidth: 1, borderTopColor: c.border }}>
      <View style={{ flex: 1, gap: space.xs, justifyContent: 'center' }}>
        {recording ? (
          <View style={{ alignItems: 'flex-start' }}>
            <Meter level={transport.level} tooLoud={transport.tooLoud} inputs={transport.inputMeters} />
          </View>
        ) : running && view === 'layers' ? (
          <View style={{ maxWidth: 420 }}>
            <MixMeter song={song} change={change} />
          </View>
        ) : null}
        <HearingReference song={song} transport={transport} />
        {!running && !transport.available ? (
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.xs }}>
            <Icon name="info.circle" color={c.inkFaint} size={12} fallback="i" />
            <Text numberOfLines={1} style={{ flex: 1, color: c.inkSoft, fontSize: size.tiny }}>Recording works in the iPhone and Mac app.</Text>
          </View>
        ) : !running && view === 'layers' ? (
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.xs }}>
            <Icon name="record.circle" color={c.record} size={12} fallback="●" />
            <Text numberOfLines={1} style={{ flexShrink: 1, color: c.inkSoft, fontSize: size.tiny }}>Records on {armedName}</Text>
          </View>
        ) : null}
      </View>
      {view === 'layers' ? <PlayheadSteps song={song} transport={transport} /> : null}
    </View>
  );
}
