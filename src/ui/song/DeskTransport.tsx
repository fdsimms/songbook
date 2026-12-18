import type { SFSymbol } from 'expo-symbols';
import { useRouter } from 'expo-router';
import React, { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { deskShowsSongReadout } from '../../core/layout';
import { isCover } from '../../core/cover';
import { UNTITLED } from '../../core/song';
import { songColorOf } from '../../core/songColor';
import { barBeat, formatTenths, tempoText } from '../../core/timeline';
import { signatureLabel } from '../../core/timeSignature';
import type { Section, Song } from '../../core/types';
import type { Change } from '../../state/useSong';
import type { Transport } from '../../state/useTransport';
import { Icon, tap } from '../kit';
import { MoreMenu, type MenuItem } from '../MoreMenu';
import { openSpotlight } from '../Spotlight';
import { songTileColor } from '../SongTile';
import { radius, size, space, tabular, useColors, useWideScale, weight } from '../theme';
import { ABButton, HearingReference } from './ComparePanel';
import { backToStart, backToStartDisabled, PlayheadSteps } from './LayerTransport';
import { MixMeter } from './LayerMeters';
import { Meter } from './TakesPane';

/**
 * The song screen's toolbar and status bar in a roomy window (`songLayout().split`, src/core/layout.ts),
 * laid out the way a desktop DAW is: one slim row at the top with the transport and a readout of the
 * time, tempo, time signature and key in the middle, and a status bar along the bottom with what a
 * recording goes onto, the loop, the meters and the playhead's steps. On a phone the same controls are
 * the band (`ColorBand`) and the bar under the pane (`LayerTransport`, the Takes tab's record button).
 */

/**
 * The toolbar's height, so the panes under it start in the same place on every song. This and the sizes below are at
 * phone scale: a roomy window draws its text `WIDE_SCALE` larger (src/core/layout.ts), so each is multiplied by
 * `useWideScale()` where it's used, or the larger text fills boxes drawn for the smaller.
 */
export const DESK_TOOLBAR_H = 52;
/** The status bar's least height, which `DeskFrame` holds while the song loads. */
const DESK_STATUS_MIN_H = 34;
const BUTTON = 32;

/** A square button in the toolbar: an icon, tinted and washed when it's on. */
function ToolButton({ icon, fallback, label, onPress, disabled, on, color, background }: { icon: SFSymbol; fallback: string; label: string; onPress: () => void; disabled?: boolean; /** A toggle that's on: the accent on its pale wash. */ on?: boolean; color?: string; background?: string }) {
  const c = useColors();
  const wide = useWideScale();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={on === undefined ? { disabled } : { selected: on, disabled }}
      disabled={disabled}
      hitSlop={4}
      onPress={() => {
        tap();
        onPress();
      }}
      style={({ pressed }) => ({
        width: Math.round(BUTTON * wide),
        height: Math.round(BUTTON * wide),
        borderRadius: radius.xs,
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: background ?? (on ? c.accentSoft : pressed ? c.fill : 'transparent'),
        opacity: disabled ? 0.35 : pressed ? 0.7 : 1,
      })}
    >
      <Icon name={icon} size={Math.round(17 * wide)} color={color ?? (on ? c.accent : c.inkSoft)} fallback={fallback} />
    </Pressable>
  );
}

/** Two choices side by side in the toolbar: Takes and Tracks. */
function ToolTabs<T extends string>({ options, value, onChange, disabled }: { options: { value: T; label: string }[]; value: T; onChange: (v: T) => void; disabled?: boolean }) {
  const c = useColors();
  const wide = useWideScale();
  return (
    <View accessibilityRole="tablist" style={{ flexDirection: 'row', padding: space.xxs, borderRadius: radius.sm, backgroundColor: c.fill }}>
      {options.map((o) => {
        const on = o.value === value;
        return (
          <Pressable
            key={o.value}
            accessibilityRole="tab"
            accessibilityState={{ selected: on, disabled: !!disabled && !on }}
            disabled={disabled && !on}
            onPress={() => {
              if (!on) tap();
              onChange(o.value);
            }}
            style={{ paddingHorizontal: space.md, height: Math.round((BUTTON - 4) * wide), justifyContent: 'center', borderRadius: radius.xs, backgroundColor: on ? c.raised : 'transparent', opacity: disabled && !on ? 0.5 : 1 }}
          >
            <Text style={{ color: on ? c.ink : c.inkSoft, fontSize: size.small, fontWeight: on ? weight.semibold : weight.medium }}>{o.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

/** One cell of the readout: a value over what it is. */
function Readout({ value, caption, wide, color }: { value: string; caption: string; wide?: boolean; color?: string }) {
  const c = useColors();
  const scale = useWideScale();
  return (
    <View style={{ paddingHorizontal: space.md, alignItems: 'center', justifyContent: 'center', minWidth: wide ? Math.round(104 * scale) : undefined }}>
      <Text numberOfLines={1} style={{ color: color ?? c.ink, fontSize: wide ? size.lead : size.small, fontWeight: weight.semibold, ...tabular }}>
        {value}
      </Text>
      <Text numberOfLines={1} style={{ color: c.inkSoft, fontSize: size.micro, ...tabular }}>
        {caption}
      </Text>
    </View>
  );
}

/**
 * What a roomy window shows while the song is still loading, or isn't there: the toolbar's and status bar's
 * frame with only Back in it, so the real toolbar fills in without the panes moving. `children` is the body.
 */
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

export function DeskToolbar({
  song,
  transport,
  view,
  onView,
  viewLocked,
  lyricsShown,
  onLyrics,
  inspectorShown,
  onInspector,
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
}: {
  song: Song;
  transport: Transport;
  view: 'takes' | 'layers';
  onView: (v: 'takes' | 'layers') => void;
  /** Switching between Takes and Tracks waits while recording or saving a take, not while playing. */
  viewLocked: boolean;
  lyricsShown: boolean;
  onLyrics: () => void;
  inspectorShown: boolean;
  onInspector: () => void;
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
}) {
  const c = useColors();
  const router = useRouter();
  const wide = useWideScale();
  // Widths as drawn, for what the toolbar has room for (`deskShowsSongReadout`).
  const [toolbarW, setToolbarW] = useState(0);
  const [centerW, setCenterW] = useState(0);
  const [actionsW, setActionsW] = useState(0);
  const [songReadoutW, setSongReadoutW] = useState(0);
  const [songReadout, setSongReadout] = useState(true);
  // Back and the song's color stay while the readout is whole; the name gives up its room first. Once the readout is
  // cut down, the color goes too, which leaves room for the A/B button in the narrowest window.
  const songMin = Math.round(BUTTON * wide) + space.sm + 12;
  const room = toolbarW - 2 * space.smd * space.md - songMin;
  const fits = deskShowsSongReadout({ room, center: centerW, actions: actionsW, songReadout: songReadoutW, showing: songReadout });
  if (toolbarW > 0 && actionsW > 0 && centerW > 0 && fits !== songReadout) setSongReadout(fits);
  // The first frame is drawn before any of those widths are known, and lays the title and the right-hand buttons out
  // wrongly (the transport lands over Takes and Tracks) until they are. Everything but Back stays invisible until the
  // widths are in and the readout has settled, once: a later resize adjusts in place.
  const [ready, setReady] = useState(false);
  if (!ready && toolbarW > 0 && actionsW > 0 && centerW > 0 && fits === songReadout) setReady(true);
  const hold = ready ? null : ({ opacity: 0 } as const);
  const running = transport.mode !== 'stopped';
  const recording = transport.mode === 'recording';
  const counting = transport.countingIn;
  // A take playing on its own has its own clock, and no bar or beat.
  const position = transport.playingTakeId ? transport.takePosition : transport.position;
  const bb = transport.playingTakeId ? null : barBeat(position, song);
  const sub = counting ? 'Count-in' : transport.looping && transport.pass > 0 ? `Loop ${transport.pass}` : bb ? `Bar ${bb.replace('.', ', beat ')}` : 'Time';
  const title = song.title.trim() || UNTITLED;
  const artist = isCover(song) ? song.artist?.trim() : '';
  return (
    <View onLayout={(e) => setToolbarW(e.nativeEvent.layout.width)} style={{ height: Math.round(DESK_TOOLBAR_H * wide), flexDirection: 'row', alignItems: 'center', gap: space.md, paddingHorizontal: space.md, backgroundColor: c.surface, borderBottomWidth: 1, borderBottomColor: c.border }}>
      {/* The song: back, its color and its name. Takes the room the right-hand side doesn't, so the transport stays centered while it can. */}
      <View style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: space.sm, minWidth: songReadout ? songMin : Math.round(BUTTON * wide) }}>
        <View style={{ opacity: lockBack ? 0 : 1 }} pointerEvents={lockBack ? 'none' : 'auto'}>
          <ToolButton icon="chevron.left" fallback="‹" label="Back" onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))} />
        </View>
        {songReadout ? <View style={[{ width: 12, height: 12, borderRadius: radius.xxs, backgroundColor: songTileColor(songColorOf(song).key) }, hold]} /> : null}
        <View style={[{ flexShrink: 1, minWidth: 0 }, hold]}>
          <Text accessibilityRole="header" numberOfLines={1} style={{ color: c.ink, fontSize: size.body, fontWeight: weight.semibold }}>
            {title}
          </Text>
          {artist ? (
            <Text numberOfLines={1} style={{ color: c.inkSoft, fontSize: size.tiny }}>
              {artist}
            </Text>
          ) : null}
        </View>
      </View>

      {/* The transport, and the readout beside it. */}
      <View onLayout={(e) => setCenterW(Math.ceil(e.nativeEvent.layout.width))} pointerEvents={ready ? 'auto' : 'none'} style={[{ flexDirection: 'row', alignItems: 'center', gap: space.sm }, hold]}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.xs, padding: space.xxs, borderRadius: radius.sm, backgroundColor: c.fill }}>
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
          <ToolButton
            icon={(running && !recording) || transport.stream.playing ? 'stop.fill' : 'play.fill'}
            fallback={(running && !recording) || transport.stream.playing ? '■' : '▶'}
            label={(running && !recording) || transport.stream.playing ? 'Stop' : loop ? `Play ${loop.name} on a loop` : 'Play'}
            disabled={recording}
            color={c.onAccent}
            background={c.accent}
            onPress={() => (running || transport.stream.playing ? void transport.stop() : void transport.playSong(undefined, loop))}
          />
          <ToolButton
            icon={recording ? 'stop.fill' : 'record.circle.fill'}
            fallback={recording ? '■' : '●'}
            label={recording ? 'Stop recording' : view === 'takes' ? 'Record a take' : 'Record'}
            disabled={(running && !recording) || !transport.available}
            color={recording ? c.onRecord : c.record}
            background={recording ? c.record : c.recordSoft}
            onPress={() => (recording ? void transport.stop() : onRecord())}
          />
          <ToolButton
            icon="metronome"
            fallback="♩"
            label={metronome ? 'Turn the metronome off' : 'Turn the metronome on'}
            on={metronome && !!song.bpm}
            onPress={onMetronome}
          />
        </View>
        <View style={{ flexDirection: 'row', alignItems: 'stretch', height: Math.round(BUTTON * wide) + 6, borderRadius: radius.sm, borderWidth: 1, borderColor: c.border, backgroundColor: c.bg }}>
          <Readout wide value={counting ? 'Count-in' : formatTenths(Math.max(0, position))} caption={counting ? ' ' : sub} color={recording ? c.record : undefined} />
          {songReadout ? (
            <View onLayout={(e) => setSongReadoutW(Math.ceil(e.nativeEvent.layout.width))} style={{ flexDirection: 'row', alignItems: 'stretch' }}>
              {song.bpm ? (
                <>
                  <View style={{ width: 1, backgroundColor: c.border }} />
                  <Readout value={tempoText(song)} caption="BPM" />
                  <Readout value={signatureLabel(song)} caption="Time" />
                </>
              ) : null}
              {song.key.trim() ? <Readout value={song.key.trim()} caption="Key" /> : null}
            </View>
          ) : null}
        </View>
        <ABButton song={song} transport={transport} />
      </View>

      {/* What's shown, and what to do to the song. */}
      <View pointerEvents={ready ? 'auto' : 'none'} style={[{ flex: 1, minWidth: actionsW, flexDirection: 'row', justifyContent: 'flex-end' }, hold]}>
      <View onLayout={(e) => setActionsW(Math.ceil(e.nativeEvent.layout.width))} style={{ flexDirection: 'row', alignItems: 'center', gap: space.xs }}>
        <ToolTabs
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
        <ToolButton icon="sidebar.right" fallback="◨" label={inspectorShown ? 'Hide the inspector' : 'Show the inspector'} on={inspectorShown} onPress={onInspector} />
        {/* Not while recording: a result would leave the screen, as Back would, which is hidden then too. */}
        <ToolButton icon="magnifyingglass" fallback="⌕" label="Search" disabled={lockBack} onPress={openSpotlight} />
        <ToolButton icon="arrow.uturn.backward" fallback="↶" label="Undo" disabled={!canUndo} onPress={onUndo} />
        <ToolButton icon="arrow.uturn.forward" fallback="↷" label="Redo" disabled={!canRedo} onPress={onRedo} />
        <MoreMenu items={more} label="More" icon="ellipsis" fallback="⋯" diameter={BUTTON} color={c.inkSoft} />
      </View>
      </View>
    </View>
  );
}

/**
 * The status bar along the bottom: what a recording goes onto and the loop, with the steps that move the
 * playhead a beat or a bar (`canStepPlayhead`); the level meter while recording, the mix's while playing.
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
