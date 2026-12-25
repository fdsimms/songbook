import React, { useEffect, useMemo, useState } from 'react';
import { Text, View } from 'react-native';
import Svg, { Path, Rect } from 'react-native-svg';
import { soundLabel } from '../../core/drumRows';
import { DRUM_SOUNDS } from '../../core/drums';
import { rowsShown } from '../../core/drumTracks';
import { DEFAULT_DUCK_DB, DUCK_BACK_BEATS, DUCK_LEAST, DUCK_MOST, duckBack, duckChoices, duckDips, duckHint, duckSound, hasDrumHits, hitDips, withDips, type Levels } from '../../core/duck';
import { echoTimeLabel } from '../../core/effects';
import { recordedSchedule } from '../../core/timeline';
import { beatUnitOf } from '../../core/timeSignature';
import type { Song, Track, TrackDuck } from '../../core/types';
import { drawnLinePoints, lineOn } from '../../core/volume';
import { clampTyped } from '../../core/typedValue';
import { Body, Chips, Label, Segmented, Slider, Switch } from '../kit';
import { TypedValue } from '../TypedValue';
import { radius, size, space, useColors } from '../theme';
import { LaneLine } from './LaneLine';
import { lineY } from './OverTheSong';

/**
 * Turning a track down under another, in its panel on Layers under Sends and routing (src/core/duck.ts): the
 * switch, which track it goes under, whether that's while it sounds or on each hit, and by how much. Not shown in a song with no other track.
 */
export function DuckControls({ song, track, edit }: { song: Song; track: Track; edit: (changes: { duck: TrackDuck }) => void }) {
  const c = useColors();
  const others = duckChoices(song.tracks, track);
  const d = track.duck;
  const [db, setDb] = useState(d?.db ?? DEFAULT_DUCK_DB);
  useEffect(() => setDb(d?.db ?? DEFAULT_DUCK_DB), [d?.db]);
  if (others.length === 0) return null;
  const on = !!d?.on;
  const under = others.find((t) => t.id === d?.under) ?? null;
  const set = (changes: Partial<TrackDuck>) =>
    edit({ duck: { ...d, on, under: under?.id ?? others[0].id, db: d?.db ?? DEFAULT_DUCK_DB, ...changes } });
  const onHits = !!d?.onHits;
  return (
    <View style={{ gap: space.sm, borderTopWidth: 1, borderTopColor: c.border, paddingTop: space.md }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.md }}>
        <Text style={{ flex: 1, color: c.ink, fontSize: size.body }}>Turn down under another track</Text>
        <Switch accessibilityLabel="Turn down under another track" value={on} onValueChange={(v) => set({ on: v })} />
      </View>
      {on ? (
        <View style={{ gap: space.md }}>
          <View style={{ gap: space.xsm }}>
            <Label>Under</Label>
            <Chips
              options={others.map((t) => ({ value: t.id, title: t.name }))}
              value={under?.id ?? null}
              onPick={(id) => set({ under: id })}
              label={(name) => `Under ${name}`}
            />
          </View>
          <View style={{ gap: space.xsm }}>
            <Label>When</Label>
            <Segmented
              options={[
                { value: 'sounds', label: 'While it sounds' },
                { value: 'hits', label: 'On each hit' },
              ]}
              value={onHits ? 'hits' : 'sounds'}
              onChange={(v) => set({ onHits: v === 'hits' })}
            />
          </View>
          {onHits && under && hasDrumHits(song.tracks, under.id) ? (
            <View style={{ gap: space.xsm }}>
              <Label>Hits</Label>
              <Chips options={(under.drums ? [...new Set([...rowsShown(under.drums), duckSound(d)])] : DRUM_SOUNDS).map((s) => ({ value: s, title: soundLabel(under.drums ?? {}, s) }))} value={duckSound(d)} onPick={(sound) => set({ sound })} label={(name) => `Each ${name}`} />
            </View>
          ) : null}
          <View style={{ gap: space.xs }}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
              <Label>By</Label>
              <TypedValue
                label="By"
                unit="dB"
                shown={`−${Math.round(db)} dB`}
                initial={String(Math.round(db))}
                onCommit={(typed) => {
                  // The slider counts how far down, so "-6" and "6" both mean 6 dB.
                  const v = Math.round(clampTyped(Math.abs(typed), DUCK_LEAST, DUCK_MOST));
                  setDb(v);
                  set({ db: v });
                }}
              />
            </View>
            <Slider label="By" value={db} min={DUCK_LEAST} max={DUCK_MOST} resetTo={DEFAULT_DUCK_DB} onChange={setDb} onDone={(v) => set({ db: Math.round(v) })} />
          </View>
          {onHits ? (
            <View style={{ gap: space.xsm }}>
              <Label>Back up in</Label>
              <Segmented
                options={DUCK_BACK_BEATS.map((b) => ({ value: String(b), label: echoTimeLabel(b, song.bpm, beatUnitOf(song)) }))}
                value={String(duckBack(d))}
                onChange={(v) => set({ back: Number(v) })}
              />
              <HitShape db={db} back={duckBack(d)} />
            </View>
          ) : null}
          <Body soft>{duckHint(song, under, d, db)}</Body>
        </View>
      ) : null}
    </View>
  );
}

const SHAPE = { beats: 4, width: 240, height: 44, hit: 8 };

/** How far down each hit takes the track and how it comes back, drawn for a hit on every beat, the ticks under it. */
function HitShape({ db, back }: { db: number; back: number }) {
  const c = useColors();
  const x = (beat: number) => (beat / SHAPE.beats) * SHAPE.width;
  const beats = Array.from({ length: SHAPE.beats }, (_, i) => i);
  // In beats rather than seconds, so the picture is the same at any tempo.
  const points = hitDips(beats, db, back);
  const y = (d: number) => 3 + (-d / DUCK_MOST) * (SHAPE.height - SHAPE.hit - 9);
  const path = 'M' + [...points.map((p) => [x(p.at), y(p.db)]), [SHAPE.width, y(0)]].map(([a, b]) => `${a.toFixed(1)} ${b.toFixed(1)}`).join(' L');
  return (
    <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={{ backgroundColor: c.accentSoft, borderRadius: radius.sm, paddingHorizontal: space.sm }}>
      <Svg width="100%" height={SHAPE.height} viewBox={`0 0 ${SHAPE.width} ${SHAPE.height}`} preserveAspectRatio="none">
        <Path d={path} stroke={c.accent} strokeWidth={1.5} strokeLinejoin="round" fill="none" />
        {beats.map((b) => (
          <Rect key={b} x={x(b)} y={SHAPE.height - SHAPE.hit} width={2} height={SHAPE.hit} fill={c.accent} />
        ))}
      </Svg>
    </View>
  );
}

/**
 * A track's dips drawn over its lane, its own volume line included, the way the engine plays them.
 * Nothing while it isn't turned down under another track, or the levels aren't read yet.
 */
export function DuckLane({ song, track, levels, pps, width, height, color }: { song: Song; track: Track; levels: Levels; pps: number; width: number; height: number; color: string }) {
  // A kick every beat is over a thousand points in a long song, and Tracks redraws while it plays.
  const dips = useMemo(() => duckDips(song, track, recordedSchedule(song), levels), [song, track, levels]);
  if (dips.length === 0) return null;
  const points = drawnLinePoints(withDips(lineOn(track) ? track.volumeLine!.points : [], dips));
  const path = 'M' + [[0, lineY(points[0].db, height)], ...points.map((p) => [p.at * pps, lineY(p.db, height)]), [width, lineY(points[points.length - 1].db, height)]].map(([x, y]) => `${x.toFixed(1)} ${y.toFixed(1)}`).join(' L');
  return (
    <Svg width={width} height={height} pointerEvents="none" style={{ position: 'absolute', left: 0, top: 0 }}>
      <LaneLine d={path} song={song} clips={track.clips} pps={pps} width={width} height={height} color={color} strokeWidth={1.5} />
    </Svg>
  );
}
