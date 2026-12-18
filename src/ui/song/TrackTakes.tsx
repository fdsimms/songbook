import React, { useState } from 'react';
import { Alert, Platform, Pressable, Text, View } from 'react-native';
import { dayBreaks, timeOfDay } from '../../core/dates';
import { newId } from '../../core/id';
import { playTakeOnTrack, shownTakes, takesOnTrack, type TrackTake } from '../../core/takeGroups';
import { formatTime } from '../../core/timeline';
import type { Song, Take, Track } from '../../core/types';
import type { Storage } from '../../state/storage';
import type { Change } from '../../state/useSong';
import { Body, IconButton, Label, pressedRow } from '../kit';
import { radius, size, space, stroke, useColors, weight } from '../theme';
import { SuggestComp } from './SuggestComp';
import { ShowMore } from './TakeGroups';

/**
 * A track's takes in its panel, to choose which one plays on it (src/core/takeGroups.ts `playTakeOnTrack`): the
 * newest few and the one that plays, with the rest behind "Show more". Tapping one plays it over the stretch
 * the track plays now, and the take it replaces stays in the list to go back to. Comping a stretch from a
 * take is on the track's lanes in the timeline; a track comped from several takes shows each one that plays.
 * Under them, Suggest a comp (SuggestComp.tsx). Left out for a track with fewer than two takes, where there's nothing to choose.
 */
export function TrackTakes({ song, track, change, disabled, onHear, storage }: { song: Song; track: Track; change: Change; disabled: boolean; onHear?: (take: Take) => void; storage: Storage | null }) {
  const c = useColors();
  const [all, setAll] = useState(false);
  const rows = takesOnTrack(song, track);
  if (track.isGroup || rows.length < 2) return null;
  const playingCount = rows.filter((r) => r.playing).length;
  const { shown, hidden } = shownTakes({ id: track.id, trackIndex: 0, name: track.name, takes: rows.map((r) => r.take), playing: rows.filter((r) => r.playing).map((r) => r.take.id) }, all);
  const visible = rows.filter((r) => shown.includes(r.take));

  const use = (row: TrackTake) => {
    if (!row.laneKey) return;
    const key = row.laneKey;
    const apply = () => {
      const now = new Date();
      change((s) => playTakeOnTrack(s, track.id, key, () => newId(now), now), { now: true });
    };
    if (playingCount < 2 || Platform.OS === 'web') return apply();
    Alert.alert(`Play ${row.take.name} on the whole track?`, "The parts you picked from other takes will be replaced. You can undo this, and those takes stay in this list.", [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Use this take', onPress: apply },
    ]);
  };

  // The day over the first take of each day, so a row says only its time.
  const days = dayBreaks(visible.map((r) => r.take.recordedAt), new Date());
  return (
    <View style={{ gap: space.sm, borderTopWidth: 1, borderTopColor: c.border, paddingTop: space.md }}>
      <Label>Plays on this track</Label>
      <View>
        {visible.map((row, i) => {
          const sole = row.playing && playingCount === 1;
          return (
            <View key={row.take.id}>
            {days[i] ? <Text accessibilityRole="header" style={{ color: c.inkSoft, fontSize: size.tiny, fontWeight: weight.semibold, paddingTop: i > 0 ? space.sm : 0, paddingBottom: space.xs, borderTopWidth: i > 0 ? 1 : 0, borderTopColor: c.border }}>{days[i]}</Text> : null}
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.md, borderTopWidth: i > 0 && !days[i] ? 1 : 0, borderTopColor: c.border }}>
              <Pressable
                accessibilityRole="radio"
                accessibilityState={{ selected: row.playing, disabled: disabled || sole || !row.laneKey }}
                accessibilityLabel={row.take.name}
                accessibilityHint={sole ? 'Plays on this track now' : 'Plays this take on the track instead'}
                disabled={disabled || sole || !row.laneKey}
                onPress={() => {
                  use(row);
                }}
                style={({ pressed }) => ({ flex: 1, flexDirection: 'row', alignItems: 'center', gap: space.md, paddingVertical: space.sm, backgroundColor: pressedRow(c, pressed), opacity: disabled && !row.playing ? 0.5 : 1 })}
              >
                <View style={{ width: 20, height: 20, borderRadius: radius.pill, borderWidth: stroke.ring, borderColor: row.playing ? c.accent : c.inkFaint, alignItems: 'center', justifyContent: 'center' }}>
                  {row.playing ? <View style={{ width: 10, height: 10, borderRadius: radius.pill, backgroundColor: c.accent }} /> : null}
                </View>
                <View style={{ flex: 1, gap: 1 }}>
                  <Text numberOfLines={1} style={{ color: c.ink, fontSize: size.callout, fontWeight: weight.semibold }}>
                    {row.take.name}
                  </Text>
                  <Text style={{ color: c.inkFaint, fontSize: size.caption }}>{timeOfDay(row.take.recordedAt)}</Text>
                </View>
                <Text style={{ color: c.inkSoft, fontSize: size.small }}>{formatTime(row.take.duration)}</Text>
              </Pressable>
              {onHear ? <IconButton icon="play.fill" label={`Play ${row.take.name}`} color={c.accent} background={c.accentSoft} diameter={30} disabled={disabled} onPress={() => onHear(row.take)} fallback="▶" /> : null}
            </View>
            </View>
          );
        })}
        {hidden > 0 ? <ShowMore hidden={hidden} onPress={() => setAll(true)} /> : null}
      </View>
      {playingCount > 1 ? <Body soft>{`Plays ${playingCount} takes. Pick one to play it for the whole track.`}</Body> : null}
      <SuggestComp song={song} track={track} change={change} disabled={disabled} storage={storage} />
    </View>
  );
}
