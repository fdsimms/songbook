import React, { useEffect, useState } from 'react';
import { Text, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { DEFAULT_DUCK_DB, DUCK_LEAST, DUCK_MOST, duckChoices, duckDips, isHeard, withDips, type Levels } from '../../core/duck';
import { scheduleOf } from '../../core/timeline';
import type { Song, Track, TrackDuck } from '../../core/types';
import { lineOn } from '../../core/volume';
import { clampTyped } from '../../core/typedValue';
import { Body, Chips, Slider, Switch } from '../kit';
import { TypedValue } from '../TypedValue';
import { size, space, useColors, weight } from '../theme';
import { lineY } from './OverTheSong';

/**
 * Turning a track down under another, in its panel on Layers under Sends and routing (src/core/duck.ts): the
 * switch, which track it goes under, and by how much. Not shown in a song with no other track.
 */
export function DuckControls({ song, track, edit, disabled }: { song: Song; track: Track; edit: (changes: { duck: TrackDuck }) => void; disabled: boolean }) {
  const c = useColors();
  const others = duckChoices(song.tracks, track);
  const d = track.duck;
  const [db, setDb] = useState(d?.db ?? DEFAULT_DUCK_DB);
  useEffect(() => setDb(d?.db ?? DEFAULT_DUCK_DB), [d?.db]);
  if (others.length === 0) return null;
  const on = !!d?.on;
  const under = others.find((t) => t.id === d?.under) ?? null;
  const set = (changes: Partial<TrackDuck>) =>
    edit({ duck: { on, under: under?.id ?? others[0].id, db: d?.db ?? DEFAULT_DUCK_DB, ...changes } });
  const hint = !under
    ? 'Pick a track for this one to go under.'
    : !isHeard(song, under.id)
      ? `You can't hear the ${under.name} right now, so this track stays where it is.`
      : `While the ${under.name} sounds, this track goes down ${Math.round(db)} dB. It comes back up when the ${under.name} stops.`;
  return (
    <View style={{ gap: space.sm, borderTopWidth: 1, borderTopColor: c.border, paddingTop: space.md }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.md }}>
        <Text style={{ flex: 1, color: c.ink, fontSize: size.body }}>Turn down under another track</Text>
        <Switch accessibilityLabel="Turn down under another track" value={on} disabled={disabled} onValueChange={(v) => set({ on: v })} />
      </View>
      {on ? (
        <View style={{ gap: space.md }}>
          <View style={{ gap: space.xs + 2 }}>
            <Text style={{ color: c.inkSoft, fontSize: size.small, fontWeight: weight.medium }}>Under</Text>
            <Chips
              options={others.map((t) => ({ value: t.id, title: t.name }))}
              value={under?.id ?? null}
              onPick={(id) => set({ under: id })}
              label={(name) => `Under ${name}`}
              disabled={disabled}
            />
          </View>
          <View style={{ gap: space.xs }}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
              <Text style={{ color: c.inkSoft, fontSize: size.small, fontWeight: weight.medium }}>By</Text>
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
          <Body soft>{hint}</Body>
        </View>
      ) : null}
    </View>
  );
}

/**
 * A track's dips drawn over its lane, its own volume line included, the way the engine plays them.
 * Nothing while it isn't turned down under another track, or the levels aren't read yet.
 */
export function DuckLane({ song, track, levels, pps, width, height, color }: { song: Song; track: Track; levels: Levels; pps: number; width: number; height: number; color: string }) {
  const dips = duckDips(song, track, scheduleOf(song), levels);
  if (dips.length === 0) return null;
  const points = withDips(lineOn(track) ? track.volumeLine!.points : [], dips);
  const path = 'M' + [[0, lineY(points[0].db, height)], ...points.map((p) => [p.at * pps, lineY(p.db, height)]), [width, lineY(points[points.length - 1].db, height)]].map(([x, y]) => `${x.toFixed(1)} ${y.toFixed(1)}`).join(' L');
  return (
    <Svg width={width} height={height} pointerEvents="none" style={{ position: 'absolute', left: 0, top: 0 }}>
      <Path d={path} stroke={color} strokeWidth={1.5} strokeLinejoin="round" fill="none" />
    </Svg>
  );
}
