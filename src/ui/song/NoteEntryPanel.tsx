import React, { useState } from 'react';
import { View } from 'react-native';
import type { KeysRecorder } from '../../state/useRecordKeys';
import { useTextScale } from '../AppFont';
import { IconButton, Body } from '../kit';
import { MoreMenu } from '../MoreMenu';
import { size, space, useColors } from '../theme';
import { CopiedNote } from './ClipPicking';
import { EffectsButton, KeysEffects } from './KeysEffects';
import { GridMoveKnobs, GridMoveStrip, GridPill, MoveEnds } from './GridMovePanel';
import { hintOf, LongerNotes, ModeSwitch, NoTempo, NoteStage, OctaveRows, PickedNote, pickedRowH, SnapPill, ViewSwitch, type PickedRow, type StageSize } from './NoteEntryParts';
import { NotesStrip } from './NotesPicking';
import { PlayKeys } from './PlayKeys';
import { KnobScrollView } from './ScrollHold';
import { TrackSoundButton } from './TrackSound';
import { useNoteEntry, type NoteEntry, type NoteEntryProps } from './useNoteEntry';

const PHONE: StageSize = { keysW: 48, rowH: 22, loudness: 44, squares: { least: 30, most: 40 }, tabH: 38 };
/** Shorter than this (a small phone) and what's round the notes is closer together, so they keep room, and loudness is a knob and not bars. */
const ROOMY_FROM = 480;
const SHORT: StageSize = { ...PHONE, rowH: 19, loudness: 0, squares: { least: 26, most: 40 }, tabH: 30 };
/** As wide as this and the header has the sound too. Where it's short as well (a phone turned sideways), what's under the notes goes beside them, so they keep the height. */
const WIDE_FROM = 600;
const SIDEWAYS: StageSize = { ...PHONE, loudness: 0 };
const SIDE_W = 200;
/** Text larger than this and the picked note's settings take two rows. */
const ONE_ROW_TO = 1.2;
/** Narrower than this, in the size text is on a phone, and More goes down beside the sound, so the views keep their words. */
const MORE_UP_FROM = 360;
/** With larger text on a small phone there isn't room for all of it: the notes keep this much, and what's under them scrolls. */
const NOTES_LEAST = 110;
const ALL_IN_MORE = { zoom: true, grid: true };

/**
 * A Keys track's notes on a phone, under the timeline (useNoteEntry.ts): the step grid, the piano roll or the keyboard,
 * with the tools for each under it. The switch between them is its title, and the sound is on a row of its own, with the
 * keyboard's octave. It fills the dock and has no scroll of its own round it (PanelDock.tsx `fill`). Back
 * goes to the track's other settings (TrackPanel.tsx). A wide window has it in its drawer (NoteEntryTab.tsx).
 */
export function NoteEntryPanel({ onBack, onClose, onRecorder, ...props }: NoteEntryProps & { onBack: () => void; onClose: () => void; /** The keyboard, while it's open, for the transport's Record (PlayKeys.tsx). */ onRecorder: (recorder: KeysRecorder | null) => void }) {
  const c = useColors();
  const e = useNoteEntry(props);
  const [{ width, height }, setRoom] = useState({ width: 0, height: 0 });
  const [playing, setPlaying] = useState(false);
  const [effects, setEffects] = useState(false);
  const scale = useTextScale();
  const wide = width >= WIDE_FROM;
  const moreUp = width / scale >= MORE_UP_FROM;
  const short = height < ROOMY_FROM;
  const beside = wide && short;
  const gap = short ? space.xsm : space.smd;
  const row: PickedRow = beside ? 'knob' : short ? 'short' : 'number';
  const sound = <TrackSoundButton song={e.song} storage={e.storage} track={e.track} change={e.change} quiet={e.recording} disabled={playing} />;
  const effectsButton = e.view === 'play' ? <EffectsButton on={effects} words={moreUp} onPress={() => setEffects(!effects)} /> : null;
  const more = <MoreMenu items={e.actions(ALL_IN_MORE)} label="More for these notes" icon="ellipsis" fallback="⋯" diameter={36} color={c.ink} background={c.fill} />;
  const header = (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm, paddingHorizontal: space.lg }}>
      <IconButton icon="chevron.left" label={`${e.track.name} settings`} color={c.ink} background={c.fill} diameter={36} fallback="‹" onPress={onBack} />
      <View style={{ flex: 1 }}>
        {width === 0 ? null : wide ? (
          <PickedBar entry={e}>
            <View style={{ flexDirection: 'row' }}>
              <ViewSwitch entry={e} compact disabled={playing} />
            </View>
          </PickedBar>
        ) : (
          <ViewSwitch entry={e} snug={!moreUp} disabled={playing} />
        )}
      </View>
      {wide ? sound : null}
      {wide ? effectsButton : null}
      {moreUp ? more : null}
      <IconButton icon="xmark" label="Close" color={c.ink} background={c.fill} diameter={36} fallback="×" onPress={onClose} />
    </View>
  );
  const inset = { paddingHorizontal: space.lg } as const;
  /** Under the switch: the sound, and the keyboard's octave (`end`). While notes are picked, what can be done with them. */
  const soundRow = (end: React.ReactNode) => (
    <View style={[inset, { flexDirection: 'row', alignItems: 'center', gap: space.sm }]}>
      {/* It has nothing for notes being moved onto the grid, whose title needs the room. */}
      {moreUp || e.gridMove.open ? null : more}
      <View style={{ flex: 1 }}>
        <PickedBar entry={e}>
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: space.sm, minHeight: 36 }}>
            {sound}
            {effectsButton}
            {end}
          </View>
        </PickedBar>
      </View>
    </View>
  );
  return (
    <View
      onLayout={(ev) => {
        const { width: w, height: h } = ev.nativeEvent.layout;
        setRoom((r) => (r.width === w && r.height === h ? r : { width: w, height: h }));
      }}
      style={{ flex: 1, gap, paddingTop: space.xs }}
    >
      {header}
      {width === 0 ? null : e.view === 'play' ? (
        <PlayKeys
          song={e.song}
          storage={e.storage}
          track={e.track}
          change={e.change}
          playback={e.keys}
          color={e.color}
          sounding={e.sounding}
          onRecorder={(r) => {
            setPlaying(!!r?.recording);
            onRecorder(r);
          }}
        >
          {(k) => (
            <View style={{ flex: 1, gap }}>
              {wide ? null : soundRow(k.octave(true))}
              <View style={[inset, { flexDirection: 'row', alignItems: 'center', gap: wide ? space.md : space.sm }]}>
                {wide ? k.octave(true) : null}
                <View style={{ flex: 1 }}>{k.status(wide ? 1 : 2)}</View>
                {k.keep}
              </View>
              {effects ? <KeysEffects song={e.song} track={e.track} storage={e.storage} change={e.change} playing={e.keys.playing} playback={props.pluginPlayback} /> : null}
              <View style={{ flex: effects ? 2 : 1 }}>{k.keys}</View>
            </View>
          )}
        </PlayKeys>
      ) : (
        <View style={{ flex: 1, gap }}>
          {wide ? null : soundRow(null)}
          <View style={[inset, { flex: 1, flexDirection: beside ? 'row' : 'column', gap: beside ? space.lg : gap, paddingBottom: gap }]}>
            {beside ? null : <NoTempo entry={e} />}
            <View style={{ flex: 1, minHeight: NOTES_LEAST }}>
              <NoteStage entry={e} sizes={beside ? SIDEWAYS : short ? SHORT : PHONE} />
            </View>
            <Under scrolls={!beside && short && scale > ONE_ROW_TO} width={beside ? SIDE_W : undefined}>
              {beside ? <NoTempo entry={e} /> : null}
              {e.view === 'roll' && e.gridMove.open ? (
                <>
                  <GridMoveKnobs entry={e} diameter={pickedRowH(row)} stacked={beside} />
                  <Tools>
                    <MoveEnds entry={e} />
                    <GridPill entry={e} />
                  </Tools>
                </>
              ) : e.view === 'roll' ? (
                <>
                  <PickedNote entry={e} stacked={beside || scale > ONE_ROW_TO} row={row} />
                  <Tools>
                    <ModeSwitch entry={e} />
                    <SnapPill entry={e} />
                  </Tools>
                </>
              ) : (
                <>
                  <Body soft style={{ fontSize: size.caption }}>{hintOf(e)}</Body>
                  <Tools>
                    <LongerNotes entry={e} />
                    <OctaveRows entry={e} />
                  </Tools>
                </>
              )}
            </Under>
          </View>
        </View>
      )}
      <CopiedNote copied={e.copied} />
    </View>
  );
}

/** What's in it, and in its place, while notes are picked, what can be done with them, or while they're moved onto the grid its Cancel and Done. It keeps its room, so nothing under it moves. */
function PickedBar({ entry: e, children }: { entry: NoteEntry; children: React.ReactNode }) {
  const away = e.picking || e.gridMove.open;
  return (
    <View style={{ justifyContent: 'center' }}>
      <View pointerEvents={away ? 'none' : 'auto'} accessibilityElementsHidden={away} importantForAccessibility={away ? 'no-hide-descendants' : 'auto'} style={{ opacity: away ? 0 : 1 }}>
        {children}
      </View>
      {away ? (
        <View style={{ position: 'absolute', left: 0, right: 0, top: 0, bottom: 0 }}>
          {e.gridMove.open ? <GridMoveStrip entry={e} /> : <NotesStrip entry={e} />}
        </View>
      ) : null}
    </View>
  );
}

/** What's under the notes, or beside them. It only scrolls where there isn't room for it: a scroll view cuts off the number a knob shows over itself as it turns. */
function Under({ scrolls, width, children }: { scrolls: boolean; width: number | undefined; children: React.ReactNode }) {
  if (!scrolls) return <View style={{ width, gap: space.sm }}>{children}</View>;
  return (
    <KnobScrollView alwaysBounceVertical={false} style={{ flexGrow: 0, flexShrink: 1 }} contentContainerStyle={{ gap: space.sm }}>
      {children}
    </KnobScrollView>
  );
}

/** The bottom row: one at each end, or the second under the first where they don't both fit. */
function Tools({ children }: { children: React.ReactNode }) {
  return <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: space.sm }}>{children}</View>;
}
