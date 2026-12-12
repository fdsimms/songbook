import React, { useEffect, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { formatTenths } from '../../core/timeline';
import type { Track, VolumeLine } from '../../core/types';
import {
  addPoint,
  dbAtHeight,
  dbChangeLabel,
  faderOf,
  lineHeightOf,
  nudgePoint,
  removePoint,
  switchLine,
  volumeLabel,
  volumeOfFader,
} from '../../core/volume';
import { Body, Button, NudgeRow, Slider, Switch } from '../kit';
import { radius, size, space, tabular, useColors, weight } from '../theme';

/** Room above and below the line in a lane, so a point at the top or bottom can still be seen and tapped. */
const PAD = 6;

/**
 * A track's volume line drawn over its lane (src/core/volume.ts). While its track's panel is open
 * (`editing`) the lane takes taps: one on a point picks it, one anywhere else adds a point there.
 */
export function VolumeLineLane({
  line,
  pps,
  width,
  height,
  color,
  editing,
  picked,
  onPick,
  onAdd,
}: {
  line: VolumeLine;
  pps: number;
  width: number;
  height: number;
  color: string;
  editing: boolean;
  picked: number | null;
  onPick: (index: number) => void;
  onAdd: (at: number, db: number) => void;
}) {
  const c = useColors();
  const yOf = (db: number) => PAD + (1 - lineHeightOf(db)) * (height - 2 * PAD);
  const points = line.points;
  const path =
    points.length === 0
      ? ''
      : 'M' + [[0, yOf(points[0].db)], ...points.map((p) => [p.at * pps, yOf(p.db)]), [width, yOf(points[points.length - 1].db)]].map(([x, y]) => `${x.toFixed(1)} ${y.toFixed(1)}`).join(' L');
  return (
    <View pointerEvents={editing ? 'auto' : 'none'} style={{ position: 'absolute', left: 0, top: 0, width, height }}>
      {editing ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Add a volume point"
          onPress={(e) => {
            // The web's click has no locationX/Y, only the mouse event's offset in the lane.
            const n = e.nativeEvent as typeof e.nativeEvent & { offsetX?: number; offsetY?: number };
            const x = Number.isFinite(n.locationX) ? n.locationX : n.offsetX ?? NaN;
            const y = Number.isFinite(n.locationY) ? n.locationY : n.offsetY ?? NaN;
            onAdd(x / pps, dbAtHeight(1 - (y - PAD) / (height - 2 * PAD)));
          }}
          style={{ position: 'absolute', left: 0, top: 0, width, height }}
        />
      ) : null}
      <Svg width={width} height={height} pointerEvents="none" style={{ position: 'absolute', left: 0, top: 0 }}>
        {editing ? <Path d={`M0 ${yOf(0)} L${width} ${yOf(0)}`} stroke={c.inkFaint} strokeWidth={1} strokeDasharray="3 3" /> : null}
        {path ? <Path d={path} stroke={editing ? c.ink : color} strokeWidth={2} strokeLinejoin="round" fill="none" /> : null}
      </Svg>
      {points.map((p, i) => {
        const on = i === picked;
        const dot = on ? 14 : editing ? 10 : 6;
        return (
          <Pressable
            key={`${i}-${p.at}`}
            disabled={!editing}
            accessibilityRole="button"
            accessibilityLabel={`Volume point at ${formatTenths(p.at)}, ${dbChangeLabel(p.db)}`}
            accessibilityState={{ selected: on }}
            onPress={() => onPick(i)}
            hitSlop={6}
            style={{ position: 'absolute', left: p.at * pps - 16, top: yOf(p.db) - 16, width: 32, height: 32, alignItems: 'center', justifyContent: 'center' }}
          >
            <View
              style={{
                width: dot,
                height: dot,
                borderRadius: dot / 2,
                backgroundColor: on ? c.accent : editing ? c.bg : color,
                borderWidth: editing ? 2 : 0,
                borderColor: on ? c.bg : c.ink,
              }}
            />
          </Pressable>
        );
      })}
    </View>
  );
}

/**
 * A track's Volume, in dB up to +12, and its volume line: the switch that turns it on and the picked
 * point's time and level. `picked` is the point picked on the lane (`VolumeLineLane`).
 */
export function VolumeControls({
  track,
  position,
  picked,
  onPick,
  edit,
  disabled,
}: {
  track: Track;
  position: number;
  picked: number | null;
  onPick: (index: number | null) => void;
  edit: (changes: { volume?: number; volumeLine?: VolumeLine }) => void;
  disabled: boolean;
}) {
  const c = useColors();
  const [fader, setFader] = useState(faderOf(track.volume));
  useEffect(() => setFader(faderOf(track.volume)), [track.volume]);
  const line = track.volumeLine;
  const on = !!line?.on;
  const point = on && picked !== null ? line!.points[picked] ?? null : null;

  function setLine(next: VolumeLine, index: number | null) {
    edit({ volumeLine: next });
    onPick(index);
  }
  const nudge = (by: { at?: number; db?: number }) => {
    if (!line || picked === null) return;
    const moved = nudgePoint(line.points, picked, by);
    setLine({ ...line, points: moved.points }, moved.index);
  };

  return (
    <View style={{ gap: space.lg }}>
      <View style={{ gap: space.xs }}>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
          <Text style={{ color: c.inkSoft, fontSize: size.small, fontWeight: weight.medium }}>Volume</Text>
          <Text style={{ color: c.ink, fontSize: size.small, ...tabular }}>{volumeLabel(volumeOfFader(fader))}</Text>
        </View>
        <Slider label="Volume" value={fader} onChange={setFader} onDone={(v) => edit({ volume: volumeOfFader(v) })} />
        <View style={{ height: 16 }}>
          <Text style={{ position: 'absolute', left: 0, color: c.inkFaint, fontSize: size.tiny }}>Silent</Text>
          <Text style={{ position: 'absolute', left: '75%', width: 40, marginLeft: -20, textAlign: 'center', color: c.inkFaint, fontSize: size.tiny }}>0 dB</Text>
          <Text style={{ position: 'absolute', right: 0, color: c.inkFaint, fontSize: size.tiny }}>+12 dB</Text>
        </View>
        <Body soft style={{ fontSize: size.small }}>
          {on ? 'Moves the whole line. 0 dB is as recorded.' : '0 dB is as recorded. Above it, the track plays louder than it was recorded.'}
        </Body>
      </View>

      <View style={{ gap: space.sm, borderTopWidth: 1, borderTopColor: c.border, paddingTop: space.md }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.md }}>
          <Text style={{ flex: 1, color: c.ink, fontSize: size.body }}>Change over the song</Text>
          <Switch
            accessibilityLabel="Change over the song"
            value={on}
            onValueChange={(v) => {
              const next = switchLine(line, v, position);
              setLine(next, v && !line?.points.length ? 0 : null);
            }}
          />
        </View>
        {on ? (
          <Body soft style={{ fontSize: size.small }}>
            {`Tap the ${track.name} lane to add a point. Tap a point to change it.`}
          </Body>
        ) : null}
        {point ? (
          <View style={{ gap: space.md, borderWidth: 1, borderColor: c.border, backgroundColor: c.bg, borderRadius: radius.md, padding: space.md }}>
            <NudgeRow
              label="Point at"
              value={formatTenths(point.at)}
              buttons={[
                { title: '−1 s', label: 'Move the point a second earlier', onPress: () => nudge({ at: -1 }) },
                { title: '−0.1 s', label: 'Move the point a tenth of a second earlier', onPress: () => nudge({ at: -0.1 }) },
                { title: '+0.1 s', label: 'Move the point a tenth of a second later', onPress: () => nudge({ at: 0.1 }) },
                { title: '+1 s', label: 'Move the point a second later', onPress: () => nudge({ at: 1 }) },
              ]}
            />
            <NudgeRow
              label="Volume there"
              value={dbChangeLabel(point.db)}
              buttons={[
                { title: '−3 dB', label: 'Turn the point down 3 dB', onPress: () => nudge({ db: -3 }) },
                { title: '−0.5', label: 'Turn the point down half a dB', onPress: () => nudge({ db: -0.5 }) },
                { title: '+0.5', label: 'Turn the point up half a dB', onPress: () => nudge({ db: 0.5 }) },
                { title: '+3 dB', label: 'Turn the point up 3 dB', onPress: () => nudge({ db: 3 }) },
              ]}
            />
            <View style={{ flexDirection: 'row' }}>
              <Button
                title="Delete point"
                icon="trash"
                kind="danger"
                small
                disabled={disabled}
                onPress={() => line && picked !== null && setLine({ ...line, points: removePoint(line.points, picked) }, null)}
              />
            </View>
          </View>
        ) : null}
      </View>
    </View>
  );
}

/** Adds a point to a track's line where the lane was tapped, returning the line and the new point's place (null for none). */
export function withPointAdded(line: VolumeLine, at: number, db: number): { line: VolumeLine; index: number | null } {
  const added = addPoint(line.points, { at, db });
  return { line: { ...line, points: added.points }, index: added.index < 0 ? null : added.index };
}
