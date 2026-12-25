import React, { useMemo, useRef, useState } from 'react';
import { PanResponder, Pressable, Text, View } from 'react-native';
import { snapGridFor } from '../../core/grid';
import { compStretch, lanesOf, pickedStretch, playingStretches, type Lane } from '../../core/comp';
import { newId } from '../../core/id';
import { clipGain } from '../../core/timeline';
import type { Song, Track } from '../../core/types';
import { useApp } from '../../state/AppState';
import { PEAK_BUCKET, usePeaks } from '../../state/peaks';
import type { Storage } from '../../state/storage';
import type { Transport } from '../../state/useTransport';
import type { Change } from '../../state/useSong';
import { Icon, IconButton, tap } from '../kit';
import { dim, radius, size, space, stroke, useColors, weight } from '../theme';
import { useScrollHold } from './ScrollHold';
import type { TrackColor } from './trackColor';
import { Waveform } from '../Waveform';

/**
 * Comping on the Layers tab (src/core/comp.ts): a track's passes and earlier recordings shown as lanes
 * under it, each with its waveform. Dragging across a lane uses it for that stretch (snapped to beats;
 * a tap takes the bar), and the parts of each lane the track plays now are lit in its color.
 */

export const LANE_H = 40;

const noDownload = async () => undefined;

/** The button on a track's header that shows or hides its lanes, with how many there are. */
export function LanesToggle({ count, open, name, onPress }: { count: number; open: boolean; name: string; onPress: () => void }) {
  const c = useColors();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ expanded: open }}
      accessibilityLabel={open ? `Hide the ${count} recordings of ${name}` : `Show the ${count} recordings of ${name} to choose from`}
      hitSlop={6}
      onPress={() => {
        tap();
        onPress();
      }}
      style={({ pressed }) => ({
        flexDirection: 'row',
        alignItems: 'center',
        gap: space.xxs,
        paddingHorizontal: space.xs,
        paddingVertical: 1,
        borderRadius: radius.pill,
        backgroundColor: open ? c.accentSoft : c.fill,
        opacity: pressed ? dim.pressed : 1,
      })}
    >
      <Text style={{ color: open ? c.accent : c.inkSoft, fontSize: size.tiny, fontWeight: weight.semibold }}>{count}</Text>
      <Icon name={open ? 'chevron.up' : 'chevron.down'} size={9} color={open ? c.accent : c.inkSoft} fallback={open ? '˄' : '˅'} />
    </Pressable>
  );
}

/** The lanes' names, under the track's header, each with a button to hear it alone from the playhead. */
export function LaneHeaders({ song, track, color, transport, bare }: { song: Song; track: Track; color: string; transport: Transport; /** No room for the recording's name beside its play button, which says it. */ bare: boolean }) {
  const c = useColors();
  const lanes = lanesOf(song, track);
  const running = transport.mode !== 'stopped';
  return (
    <>
      {lanes.map((lane) => {
        const take = song.takes.find((t) => t.id === lane.takeId);
        const from = lane.offset + Math.max(0, Math.min(lane.length, transport.position - lane.start));
        return (
          <View
            key={lane.key}
            style={{ height: LANE_H, borderBottomWidth: 1, borderBottomColor: c.border, flexDirection: 'row', alignItems: 'center', gap: space.xs, paddingLeft: space.md, paddingRight: space.xs }}
          >
            <View style={{ width: 8, height: 8, borderRadius: radius.pill, backgroundColor: color }} />
            {bare ? null : (
              <Text numberOfLines={1} style={{ flex: 1, color: c.inkSoft, fontSize: size.small }}>
                {lane.name}
              </Text>
            )}
            <IconButton
              icon="play.fill"
              label={`Hear ${lane.name} alone from the playhead`}
              color={c.ink}
              background={c.fill}
              diameter={28}
              disabled={running || !take}
              busy={!!take && transport.startingTakeId === take.id}
              onPress={() => take && void transport.playTake(take, from)}
              fallback="▶"
            />
          </View>
        );
      })}
    </>
  );
}

/** The lanes on the timeline, beside `LaneHeaders`. */
export function LaneRows({
  song,
  track,
  color,
  pps,
  width,
  storage,
  change,
  locked,
}: {
  song: Song;
  track: Track;
  color: TrackColor;
  pps: number;
  width: number;
  storage: Storage | null;
  change: Change;
  /** While playing: what's played was handed to the engine at Play, so nothing changes until it stops. */
  locked: boolean;
}) {
  const lanes = lanesOf(song, track);
  const playing = playingStretches(track, lanes);
  return (
    <>
      {lanes.map((lane) => (
        <LaneRow
          key={lane.key}
          song={song}
          track={track}
          lane={lane}
          stretches={playing.get(lane.key) ?? []}
          color={color}
          pps={pps}
          width={width}
          storage={storage}
          change={change}
          locked={locked}
        />
      ))}
    </>
  );
}

function LaneRow({
  song,
  track,
  lane,
  stretches,
  color,
  pps,
  width,
  storage,
  change,
  locked,
}: {
  song: Song;
  track: Track;
  lane: Lane;
  stretches: { start: number; end: number }[];
  color: TrackColor;
  pps: number;
  width: number;
  storage: Storage | null;
  change: Change;
  locked: boolean;
}) {
  const c = useColors();
  const take = song.takes.find((t) => t.id === lane.takeId);
  const path = storage && take ? storage.library.path(song.id, take.file) : null;
  const peaks = usePeaks(path, storage?.ensureDownloaded ?? noDownload);
  // The stretch being dragged across, in seconds, while the finger is down.
  const [picking, setPicking] = useState<{ a: number; b: number } | null>(null);
  // Snap to grid as the rest of the timeline follows it.
  const snap = snapGridFor(song, useApp().settings);
  const latest = useRef({ pps, locked, song, snap, trackId: track.id, laneKey: lane.key, change });
  latest.current = { pps, locked, song, snap, trackId: track.id, laneKey: lane.key, change };
  const down = useRef(0);
  // A pick is a drag along the timeline, which is the way the timeline scrolls: it waits while a finger is on a lane.
  const holdTimeline = useScrollHold('across');

  const responder = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => !latest.current.locked,
        onMoveShouldSetPanResponder: () => !latest.current.locked,
        // A mostly up-and-down swipe is the page scrolling, not a pick.
        onPanResponderTerminationRequest: (_e, g) => Math.abs(g.dy) > Math.abs(g.dx),
        onPanResponderGrant: (e) => {
          holdTimeline(true);
          down.current = e.nativeEvent.locationX / latest.current.pps;
          setPicking({ a: down.current, b: down.current });
        },
        onPanResponderMove: (_e, g) => setPicking({ a: down.current, b: down.current + g.dx / latest.current.pps }),
        onPanResponderRelease: (_e, g) => {
          holdTimeline(false);
          setPicking(null);
          // Lifted after going up or down the screen: that was a scroll in a page too short to move, not a pick.
          if (Math.abs(g.dy) > Math.abs(g.dx) && Math.abs(g.dy) > 12) return;
          const { song: grid, snap: snapped, trackId, laneKey, change: apply } = latest.current;
          const { start, end } = pickedStretch(down.current, down.current + g.dx / latest.current.pps, grid, snapped);
          const now = new Date();
          tap();
          apply((s) => compStretch(s, trackId, laneKey, start, end, () => newId(now), now), { now: true });
        },
        onPanResponderTerminate: () => {
          holdTimeline(false);
          setPicking(null);
        },
      }),
    [],
  );

  const shown = picking ? pickedStretch(picking.a, picking.b, song, snap) : null;
  const wave = (ink: string, hot: string) => (
    <Waveform peaks={peaks} bucket={PEAK_BUCKET} offset={lane.offset} length={lane.length} width={lane.length * pps} height={LANE_H - 9} color={ink} clipColor={hot} gain={clipGain({}, take)} />
  );
  return (
    <View
      {...responder.panHandlers}
      accessible
      accessibilityLabel={`${lane.name}, a recording of ${track.name}. Drag across it to use it for that stretch.`}
      style={{ height: LANE_H, width, borderBottomWidth: 1, borderBottomColor: c.border }}
    >
      <View pointerEvents="none" style={{ position: 'absolute', left: lane.start * pps, top: 4, width: lane.length * pps, height: LANE_H - 9, borderRadius: radius.sm, backgroundColor: c.fill, opacity: 0.6 }} />
      <View pointerEvents="none" style={{ position: 'absolute', left: lane.start * pps, top: 4 }}>{wave(c.inkFaint, c.record)}</View>
      {/* What the track plays is the solid block its clip is, with the same waveform in dark over the gray one. */}
      {stretches.map((s) => (
        <View
          key={s.start}
          pointerEvents="none"
          style={{ position: 'absolute', left: s.start * pps, top: 4, width: (s.end - s.start) * pps, height: LANE_H - 9, borderRadius: radius.sm, backgroundColor: color.block, overflow: 'hidden' }}
        >
          <View style={{ position: 'absolute', left: (lane.start - s.start) * pps, top: 0 }}>{wave(c.onTrack, c.onTrackHot)}</View>
        </View>
      ))}
      {shown ? (
        <View
          pointerEvents="none"
          style={{ position: 'absolute', left: shown.start * pps, top: 2, width: (shown.end - shown.start) * pps, height: LANE_H - 5, borderRadius: radius.sm, borderWidth: stroke.ring, borderColor: c.ink }}
        />
      ) : null}
    </View>
  );
}
