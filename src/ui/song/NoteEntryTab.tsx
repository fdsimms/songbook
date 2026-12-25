import React, { useState } from 'react';
import { Text, View } from 'react-native';
import { useTextScale } from '../AppFont';
import { Body, Button } from '../kit';
import { MoreMenu } from '../MoreMenu';
import { radius, size, space, useColors, useWideScale, weight } from '../theme';
import { CopiedNote } from './ClipPicking';
import { DrawerBar } from './DeskDrawer';
import { GridMoveCard, GridMoveEnd, GridPill } from './GridMovePanel';
import { hintOf, LongerNotes, ModeSwitch, NoTempo, NoteStage, OctaveRows, PickedNote, SnapPill, ViewSwitch, ZoomButtons } from './NoteEntryParts';
import { PlayKeys, type KeysParts } from './PlayKeys';
import { KnobScrollView } from './ScrollHold';
import { TrackSoundButton } from './TrackSound';
import { useNoteEntry, type NoteEntryProps } from './useNoteEntry';

/** The picked note's column, and how tall the row of loudness bars is. */
const SIDE_W = 190;
const LOUDNESS_H = 52;
/** Narrower than this and the bar keeps to one row: what the keys already show isn't said again. */
const WORDS_FROM = 1200;
/** As wide as this, in the size text is on a phone, and the roll's bar has room for the zoom, and as wide as the second for Move notes onto the grid as well. Otherwise they're in More. */
const ZOOM_FROM = 1080;
const GRID_FROM = 1260;

/**
 * A Keys track's notes in the drawer of a wide window (DeskDrawer.tsx): the piano roll with each note's loudness under it
 * and the picked note's settings at the right, the step grid, or the keyboard across the whole width. A phone has them
 * in NoteEntryPanel.tsx, from the same pieces.
 */
export function NoteEntryTab({ head, ...props }: NoteEntryProps & { head: React.ReactNode }) {
  const c = useColors();
  const scale = useWideScale();
  const e = useNoteEntry(props);
  const [width, setWidth] = useState(0);
  const [playing, setPlaying] = useState(false);
  const words = width >= WORDS_FROM;
  const room = width / useTextScale();
  const fold = { zoom: room < ZOOM_FROM, grid: room < GRID_FROM };
  const bar = (tools: React.ReactNode) => (
    <DrawerBar
      head={head}
      middle={
        <>
          <TrackSoundButton song={e.song} storage={e.storage} track={e.track} change={e.change} quiet={e.recording} disabled={playing} />
          <ViewSwitch entry={e} compact disabled={playing} />
        </>
      }
    >
      {tools}
      <MoreMenu items={e.actions(fold)} label="More for these notes" icon="ellipsis" fallback="⋯" diameter={32} color={c.ink} background={c.fill} />
    </DrawerBar>
  );
  const keyboard = (k: KeysParts) => (
    <>
      {bar(
        <>
          {k.record(words)}
          {k.keep}
          {k.lower}
          {words ? <Text style={{ color: c.ink, fontSize: size.small, fontWeight: weight.semibold }}>{k.range}</Text> : null}
          {k.higher}
        </>,
      )}
      <View style={{ paddingHorizontal: space.lg, paddingBottom: space.sm }}>{k.status}</View>
      {k.keys}
    </>
  );
  return (
    <View onLayout={(ev) => setWidth(ev.nativeEvent.layout.width)} style={{ flex: 1 }}>
      {e.view === 'play' ? (
        <PlayKeys song={e.song} storage={e.storage} track={e.track} change={e.change} playback={e.keys} color={e.color} sounding={e.sounding} onRecording={setPlaying}>
          {keyboard}
        </PlayKeys>
      ) : (
        <>
          {bar(
            e.view === 'roll' ? (
              <>
                <ModeSwitch entry={e} />
                {e.gridMove.open ? <GridPill entry={e} /> : <SnapPill entry={e} />}
                {fold.grid ? null : <Button title="Move notes onto the grid" small on={e.gridMove.open} disabled={!e.canMoveOntoGrid && !e.gridMove.open} onPress={e.gridMove.open ? e.gridMove.done : e.moveOntoGrid} />}
                {fold.zoom ? null : <ZoomButtons entry={e} />}
              </>
            ) : (
              <>
                <LongerNotes entry={e} />
                <OctaveRows entry={e} diameter={30} />
              </>
            ),
          )}
          <View style={{ flex: 1, gap: space.sm, paddingHorizontal: space.lg, paddingBottom: space.md }}>
            <NoTempo entry={e} />
            <View style={{ flex: 1, flexDirection: 'row', gap: space.lg }}>
              <NoteStage entry={e} sizes={{ keysW: Math.round(56 * scale), rowH: 16, loudness: LOUDNESS_H, squares: { least: 24, most: 34 }, tabH: 30 }} />
              {e.view === 'roll' ? (
                <View style={{ width: Math.round(SIDE_W * scale), borderRadius: radius.lg, backgroundColor: c.surface, overflow: 'hidden' }}>
                  <KnobScrollView contentContainerStyle={{ padding: space.md }}>{e.gridMove.open ? <GridMoveCard entry={e} /> : <PickedNote entry={e} card />}</KnobScrollView>
                  {e.gridMove.open ? (
                    <View style={{ padding: space.md, paddingTop: 0 }}>
                      <GridMoveEnd entry={e} />
                    </View>
                  ) : null}
                </View>
              ) : null}
            </View>
            {e.view === 'grid' ? <Body soft style={{ fontSize: size.caption }}>{hintOf(e)}</Body> : null}
          </View>
        </>
      )}
      <CopiedNote copied={e.copied} />
    </View>
  );
}
