import React from 'react';
import { useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { deskMiddle, deskPanes, drawerPane, trackColumn, tracksChrome, WIDE_SCALE, type TrackColumn } from '../../core/layout';
import { CHIP_GAP, mixerParts, stripWidth } from '../../core/mixerLayout';
import { TRACK_HEIGHTS, trackRowHeight } from '../../core/trackHeight';
import type { Song, SongSummary } from '../../core/types';
import { useApp } from '../../state/AppState';
import { canPickAudioFiles } from '../../state/pickAudio';
import type { Transport } from '../../state/useTransport';
import { useTextScale } from '../AppFont';
import { Button, Segmented, Stepper } from '../kit';
import { GhostBlock, GhostPill, GhostText, GhostWave, NotYet, Skeleton } from '../Skeleton';
import { CLIP_CORNER } from '../song/ClipFace';
import { SMALL_KNOB } from '../song/Knob';
import { LaneToggle } from '../song/LaneToggle';
import { RANGE_STRIP_H, RULER_H } from '../song/LayersPane';
import { LayerTransport } from '../song/LayerTransport';
import { STRIP_GAP, STRIP_PAD } from '../song/Mixer';
import { MixerButtonsToCome } from '../song/MixerButtons';
import { EmptyInspector, INSPECTOR_SAYS } from '../song/PanelDock';
import { SECTION_H, SectionLaneHeader } from '../song/Sections';
import { STRIP_W } from '../song/EffectChain';
import { DOCK_H } from '../song/TrackDock';
import { FADER_W, SLIDE_H } from '../song/TrackFader';
import { headerWidths, NARROW_TILE, NARROW_TOGGLE, NEW_ROW_H, NewTrackHeader, TILE, tileOnlySide, TOGGLE } from '../song/TrackHeader';
import { wordsLaneToCome, WordsLaneHeader } from '../song/WordsLane';
import { radius, size, space, useColors, useRoomy, useSongLayout, useWideScale, weight } from '../theme';

const nothing = () => undefined;
/** The most tracks drawn: about what a window shows. */
const MOST = 6;
/** How many are drawn for a song the song list doesn't have yet. */
const USUAL = 3;
/** Tracks of nothing in particular: a name, and where its clip starts and ends across the timeline. */
const TRACKS = [
  { name: 'Guitar', from: '0%', to: '6%' },
  { name: 'Vocals', from: '14%', to: '0%' },
  { name: 'Harmony', from: '46%', to: '0%' },
  { name: 'Drums', from: '0%', to: '0%' },
  { name: 'Bass', from: '14%', to: '22%' },
  { name: 'Piano', from: '30%', to: '0%' },
] as const;

/**
 * The Tracks tab (src/ui/song/LayersPane.tsx) while the song is read: as many tracks as the song list says it has, up to a
 * screenful, in the view, column and row height last used, with the inspector and the drawer where those are open.
 * `song` is only what's known of it, for the transport to draw from.
 */
export function TracksSkeleton({ song, known, fresh, transport }: { song: Song; known: SongSummary | undefined; /** A song with nothing in it yet. */ fresh: boolean; transport: Transport }) {
  const c = useColors();
  const insets = useSafeAreaInsets();
  const win = useWindowDimensions();
  const { split } = useSongLayout();
  const { settings } = useApp();
  const scale = useTextScale();
  const widths = headerWidths(scale);
  const count = known?.trackCount ?? (fresh ? 0 : USUAL);
  const tracks = TRACKS.slice(0, Math.min(count, MOST));
  const rowH = trackRowHeight(settings.trackHeight);
  const panes = { lyrics: settings.deskLyrics, inspector: settings.deskInspector };
  const width = split ? deskMiddle(win.width, panes, settings.deskWidths) : win.width;
  const column = trackColumn(settings.trackWidth, rowH < TRACK_HEIGHTS.normal, win.width, win.height, width);
  const phone = tracksChrome(win.width, win.height).oneRowToolbar;
  const mixing = !split && settings.tracksView === 'mixer' && tracks.length > 0;
  const words = settings.wordsLane && tracks.length > 0 && known?.lyricLines.length ? wordsLaneToCome(scale) : null;
  const drawer = split && settings.deskDrawer && tracks.length > 0;
  return (
    <View style={{ flex: 1 }}>
      <View style={{ flex: 1, flexDirection: 'row' }}>
        <View style={{ flex: 1, overflow: 'hidden' }}>
          <Toolbar tracks={count} phone={phone} mixing={mixing} split={split} />
          {mixing ? (
            <View style={{ gap: space.sm }}>
              <MixerButtonsToCome />
              <GhostStrips names={tracks.map((t) => t.name)} room={null} />
            </View>
          ) : (
            <View style={{ flexDirection: 'row', borderTopWidth: 1, borderBottomWidth: 1, borderColor: c.border }}>
              <View style={{ width: widths[column], borderRightWidth: 1, borderRightColor: c.border, backgroundColor: c.surface }}>
                <View style={{ height: RULER_H, borderBottomWidth: 1, borderBottomColor: c.border }} />
                <View pointerEvents="none">
                  <SectionLaneHeader column={column} disabled onAdd={nothing} words={phone ? null : { on: settings.wordsLane, disabled: true, onPress: nothing }} />
                </View>
                {words ? <WordsLaneHeader shape={words} narrow={column !== 'wide'} /> : null}
                <Skeleton>
                  {tracks.map((t) => (
                    <GhostHeader key={t.name} name={t.name} column={column} rowH={rowH} />
                  ))}
                </Skeleton>
                <View pointerEvents="none">
                  <NewTrackHeader armed={false} disabled narrow={column !== 'wide'} items={[]} onArm={nothing} />
                </View>
              </View>
              <Skeleton label="Loading the tracks" style={{ flex: 1, overflow: 'hidden', backgroundColor: c.surface }}>
                <View style={{ height: RULER_H, paddingTop: RANGE_STRIP_H, borderBottomWidth: 1, borderBottomColor: c.border, flexDirection: 'row' }}>
                  {tracks.length > 0
                    ? ['1', '2', '3', '4', '5'].map((bar) => (
                        <View key={bar} style={{ flex: 1, justifyContent: 'center', paddingLeft: space.xxs }}>
                          <GhostText style={{ fontSize: size.tiny }}>{bar}</GhostText>
                        </View>
                      ))
                    : null}
                </View>
                <View style={{ height: SECTION_H, borderBottomWidth: 1, borderBottomColor: c.border, flexDirection: 'row', gap: 1, paddingVertical: space.xxs }}>
                  {tracks.length > 0 ? (
                    <>
                      <GhostBlock style={{ flex: 3, borderRadius: radius.xs }} />
                      <GhostBlock style={{ flex: 2, borderRadius: radius.xs }} />
                    </>
                  ) : null}
                </View>
                {words ? (
                  <View style={{ height: words.height, flexDirection: 'row', gap: space.xl, alignItems: 'center', overflow: 'hidden', paddingHorizontal: space.lg, borderBottomWidth: 1, borderBottomColor: c.border }}>
                    {known?.lyricLines.slice(0, 5).map((line, i) => (
                      <View key={i} style={{ flexShrink: 0 }}>
                        <GhostText style={{ fontSize: size.tiny, fontWeight: weight.bold }}>G</GhostText>
                        <GhostText style={{ fontSize: size.small }}>{line}</GhostText>
                      </View>
                    ))}
                  </View>
                ) : null}
                {tracks.map((t) => (
                  <View key={t.name} style={{ height: rowH, borderBottomWidth: 1, borderBottomColor: c.border }}>
                    <View style={{ position: 'absolute', top: 4, bottom: 4, left: t.from, right: t.to, borderRadius: CLIP_CORNER, overflow: 'hidden', backgroundColor: c.fill, justifyContent: 'center', paddingHorizontal: space.xs }}>
                      <GhostWave height={Math.round((rowH - 8) * 0.6)} />
                    </View>
                  </View>
                ))}
                <View style={{ height: NEW_ROW_H, borderBottomWidth: 1, borderBottomColor: c.border }} />
              </Skeleton>
            </View>
          )}
        </View>
        {split && settings.deskInspector ? (
          <EmptyInspector width={deskPanes(win.width, panes, settings.deskWidths).inspector.size} text={count === 0 ? INSPECTOR_SAYS.noTracks : drawer && settings.drawerTab === 'mixer' ? INSPECTOR_SAYS.mixer : INSPECTOR_SAYS.timeline} />
        ) : null}
      </View>
      {drawer ? <GhostDrawer names={tracks.map((t) => t.name)} /> : null}
      {column === 'tiles' && tracks.length > 0 && !mixing ? <GhostDock name={tracks[0].name} /> : null}
      {split ? null : (
        <LayerTransport
          waiting
          song={song}
          change={nothing}
          transport={transport}
          bottom={insets.bottom}
          armedName="a new track"
          loop={null}
          onBackToStart={nothing}
          timelineAtStart
          metronome={settings.metronome}
          onMetronome={nothing}
          onRecord={nothing}
          keys={null}
        />
      )}
    </View>
  );
}

/** The buttons over the timeline that every song has. */
function Toolbar({ tracks, phone, mixing, split }: { tracks: number; phone: boolean; mixing: boolean; split: boolean }) {
  return (
    <NotYet style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: space.lg, paddingTop: space.md, paddingBottom: space.sm }}>
      <View style={{ flex: 1, flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: space.sm }}>
        {tracks === 0 || split ? null : phone ? (
          <Button icon="slider.vertical.3" small on={mixing} accessibilityLabel="Show the mixer" onPress={nothing} />
        ) : (
          <View style={{ width: 180 }}>
            <Segmented
              options={[
                { value: 'timeline', label: 'Timeline' },
                { value: 'mixer', label: 'Mixer' },
              ]}
              value={mixing ? 'mixer' : 'timeline'}
              onChange={nothing}
            />
          </View>
        )}
        {phone ? (
          <>
            <Button icon="plus" small accessibilityLabel="Add a track" onPress={nothing} />
            {mixing ? null : <Button icon="square.grid.3x3" small accessibilityLabel="Snap" onPress={nothing} />}
            <Button icon="repeat" small accessibilityLabel="Loop" onPress={nothing} />
            <Button icon="ellipsis" small accessibilityLabel="More track controls" onPress={nothing} />
          </>
        ) : (
          <>
            <Button title="Add audio track" icon="plus" small onPress={nothing} />
            {tracks > 1 ? <Button title="Group tracks" icon="square.stack.3d.up" small onPress={nothing} /> : null}
            {tracks === 0 ? <Button title="Add drums" icon="square.grid.3x3.fill" small onPress={nothing} /> : null}
            <Button title="Add synth track" icon="pianokeys" small onPress={nothing} />
            {canPickAudioFiles ? <Button title="Add from files" icon="square.and.arrow.down" small onPress={nothing} /> : null}
            {mixing ? null : <Button title="Snap" icon="square.grid.3x3" small onPress={nothing} />}
            {mixing ? null : <Button title="Bars" icon="rectangle.split.3x1" small onPress={nothing} />}
            <Button title="Loop" icon="repeat" small onPress={nothing} />
            <Button title="Share" icon="square.and.arrow.up" small onPress={nothing} />
          </>
        )}
      </View>
      {phone || mixing ? null : (
        <Stepper
          compact
          buttons={[
            { title: '−', label: 'Zoom out', onPress: nothing },
            { title: '+', label: 'Zoom in', onPress: nothing },
          ]}
        />
      )}
    </NotYet>
  );
}

/** A `TrackTile`, before the track's color and kind are known. */
function GhostTrackTile({ side }: { side: number }) {
  return <GhostBlock style={{ width: side, height: side, borderRadius: Math.round(side * 0.3) }} />;
}

/** Mute, solo and record. */
function Toggles({ width, height }: { width: number; height: number }) {
  return (
    <>
      <LaneToggle letter="M" label="Mute" on={false} kind="mute" disabled onPress={nothing} width={width} height={height} />
      <LaneToggle letter="S" label="Solo" on={false} kind="solo" disabled onPress={nothing} width={width} height={height} />
      <LaneToggle label="Record" on={false} kind="record" disabled onPress={nothing} width={width} height={height} />
    </>
  );
}

/** A `TrackHeader` in the column's three widths. */
function GhostHeader({ name, column, rowH }: { name: string; column: TrackColumn; rowH: number }) {
  const c = useColors();
  const row = { height: rowH, borderBottomWidth: 1, borderBottomColor: c.border, justifyContent: 'center' } as const;
  if (column === 'tiles') {
    return (
      <View style={{ ...row, paddingLeft: space.sm }}>
        <GhostTrackTile side={tileOnlySide(rowH)} />
      </View>
    );
  }
  if (column === 'narrow') {
    return (
      <View style={{ ...row, gap: space.xsm, paddingLeft: space.xsm, paddingRight: space.xs }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.xsm }}>
          <GhostTrackTile side={NARROW_TILE} />
          <GhostText style={{ fontSize: size.tiny, fontWeight: weight.semibold }}>{name}</GhostText>
        </View>
        <View style={{ flexDirection: 'row', gap: space.xxs }}>
          <Toggles {...NARROW_TOGGLE} />
        </View>
      </View>
    );
  }
  return (
    <View style={{ ...row, gap: rowH > 100 ? space.md : space.xsm, paddingHorizontal: space.smd }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm }}>
        <GhostTrackTile side={TILE} />
        <View style={{ flex: 1, gap: space.xs }}>
          <GhostText style={{ fontSize: size.small, fontWeight: weight.semibold }}>{name}</GhostText>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.xs }}>
            <Toggles {...TOGGLE} />
            <View style={{ marginLeft: 'auto' }}>
              <GhostBlock style={{ width: SMALL_KNOB, height: SMALL_KNOB, borderRadius: radius.pill }} />
            </View>
          </View>
        </View>
      </View>
      <View style={{ height: SLIDE_H, justifyContent: 'center' }}>
        <GhostBlock style={{ height: 10, borderRadius: radius.pill }} />
      </View>
    </View>
  );
}

/** `TrackDock`, over the transport where the column has only tiles. */
function GhostDock({ name }: { name: string }) {
  const c = useColors();
  return (
    <Skeleton style={{ flexDirection: 'row', alignItems: 'center', gap: space.xsm, paddingHorizontal: space.md, paddingVertical: space.sm, borderTopWidth: 1, borderTopColor: c.border, backgroundColor: c.surface }}>
      <View style={{ flex: 1, height: DOCK_H, borderRadius: radius.md, backgroundColor: c.well, justifyContent: 'center', paddingHorizontal: space.md }}>
        <GhostText style={{ fontSize: size.small, fontWeight: weight.semibold }}>{name}</GhostText>
      </View>
      <Toggles width={DOCK_H} height={DOCK_H} />
      <Button title="Sound" small disabled onPress={nothing} />
    </Skeleton>
  );
}

/** The mixer's strips (src/ui/song/Mixer.tsx), as tall as a phone's or as the drawer has `room` for. */
function GhostStrips({ names, room }: { names: readonly string[]; room: number | null }) {
  const c = useColors();
  const scale = useTextScale();
  const width = stripWidth(scale, useRoomy(), 0, names.length);
  const parts = mixerParts(scale, room);
  const toggle = (width - 2 * STRIP_GAP - 2 * STRIP_PAD - space.xs) / 2;
  return (
    <Skeleton label="Loading the mixer" style={{ flexDirection: 'row', overflow: 'hidden', paddingVertical: space.sm, ...(room === null ? { borderTopWidth: 1, borderBottomWidth: 1, borderColor: c.border } : null) }}>
      {names.map((name) => (
        <View key={name} style={{ width: width - 2 * STRIP_GAP, marginHorizontal: STRIP_GAP, paddingVertical: space.smd, paddingHorizontal: STRIP_PAD, gap: space.sm, borderRadius: radius.lg, backgroundColor: c.surface }}>
          <View style={{ height: parts.name, flexDirection: 'row', gap: space.xsm }}>
            <GhostTrackTile side={NARROW_TILE} />
            <View style={{ flex: 1 }}>
              <GhostText style={{ fontSize: size.tiny, lineHeight: 15, fontWeight: weight.semibold }}>{name}</GhostText>
            </View>
          </View>
          <View style={{ height: parts.effects, gap: CHIP_GAP }}>
            <GhostBlock style={{ height: parts.chip, borderRadius: radius.xs }} />
            <GhostBlock style={{ height: parts.chip, borderRadius: radius.xs }} />
          </View>
          <View style={{ height: parts.fader, flexDirection: 'row', gap: space.xsm }}>
            <GhostBlock style={{ width: FADER_W, height: parts.fader, borderRadius: radius.sm }} />
            <View style={{ flex: 1, justifyContent: 'space-around', alignItems: 'center' }}>
              {['Pan', 'Reverb', 'Echo'].map((knob) => (
                <GhostBlock key={knob} style={{ width: 34, height: 34, borderRadius: radius.pill }} />
              ))}
            </View>
          </View>
          <View style={{ height: parts.buttons, flexDirection: 'row', justifyContent: 'center', gap: space.xs }}>
            <LaneToggle letter="M" label="Mute" on={false} kind="mute" disabled onPress={nothing} width={toggle} />
            <LaneToggle letter="S" label="Solo" on={false} kind="solo" disabled onPress={nothing} width={toggle} />
          </View>
        </View>
      ))}
    </Skeleton>
  );
}

/** The drawer along the bottom in a roomy window (src/ui/song/DeskDrawer.tsx): the mixer, or the picked track's effects. */
function GhostDrawer({ names }: { names: readonly string[] }) {
  const c = useColors();
  const wide = useWideScale();
  const scale = useTextScale();
  const { height } = useWindowDimensions();
  const { settings } = useApp();
  const mixer = settings.drawerTab === 'mixer';
  const tall = drawerPane(height, mixer ? 'mixer' : 'effects', settings.drawerSizes).size;
  return (
    <View style={{ height: tall, borderTopLeftRadius: radius.lg, borderTopRightRadius: radius.lg, borderTopWidth: 1, borderColor: c.border, backgroundColor: c.pane, overflow: 'hidden' }}>
      <View style={{ position: 'absolute', top: space.xs, left: 0, right: 0, alignItems: 'center' }}>
        <View style={{ width: Math.round(40 * wide), height: 4, borderRadius: radius.pill, backgroundColor: c.inkFaint }} />
      </View>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.md, paddingHorizontal: space.lg, paddingTop: space.md, paddingBottom: space.smd }}>
        <NotYet>
          <Segmented
            compact
            options={[
              { value: 'mixer', label: 'Mixer' },
              { value: 'effects', label: 'Effects' },
            ]}
            value={mixer ? 'mixer' : 'effects'}
            onChange={nothing}
          />
        </NotYet>
        {mixer ? null : (
          <Skeleton style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm }}>
            <GhostTrackTile side={26} />
            <GhostText style={{ fontSize: size.small, fontWeight: weight.semibold }}>{names[0]}</GhostText>
          </Skeleton>
        )}
      </View>
      {mixer ? (
        <GhostStrips names={names} room={tall - HEAD_ROOM * wide} />
      ) : (
        <Skeleton label="Loading the effects" style={{ flex: 1, flexDirection: 'row', gap: space.sm, paddingHorizontal: space.lg, paddingBottom: space.md }}>
          {EFFECTS.map(({ name, effect }) => (
            <View key={name} style={{ width: STRIP_W[effect] * Math.max(1, scale / WIDE_SCALE), borderRadius: radius.lg, padding: space.md, gap: space.md, backgroundColor: c.surface }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
                <GhostText style={{ fontSize: size.body, fontWeight: weight.semibold }}>{name}</GhostText>
                <GhostPill style={{ width: 40, height: 24, borderRadius: radius.pill }}>on</GhostPill>
              </View>
              <GhostWave height={56} />
              <View style={{ flexDirection: 'row', justifyContent: 'space-around' }}>
                {['Amount', 'Tone', 'Mix'].map((knob) => (
                  <View key={knob} style={{ alignItems: 'center', gap: space.xs }}>
                    <GhostBlock style={{ width: 44, height: 44, borderRadius: radius.pill }} />
                    <GhostText style={{ fontSize: size.tiny }}>{knob}</GhostText>
                  </View>
                ))}
              </View>
            </View>
          ))}
        </Skeleton>
      )}
    </View>
  );
}

/** What the drawer's top row takes of its height. */
const HEAD_ROOM = 56;
const EFFECTS = [
  { name: 'Compression', effect: 'compression' },
  { name: 'Reverb', effect: 'reverb' },
  { name: 'Echo', effect: 'echo' },
  { name: 'EQ', effect: 'eq' },
] as const;
