import React, { useEffect } from 'react';
import { View } from 'react-native';
import { NUDGE, nudgedEffects } from '../../core/commands';
import { rememberControl } from '../../core/effectSearch';
import { effectsOf } from '../../core/effects';
import { STEP_LABEL, type EffectStep } from '../../core/effectOrder';
import { editTrack } from '../../core/song';
import { beatUnitOf } from '../../core/timeSignature';
import type { Song, Track } from '../../core/types';
import { useApp } from '../../state/AppState';
import { useKeyCommands } from '../../state/keyCommands';
import type { Storage } from '../../state/storage';
import type { Change } from '../../state/useSong';
import { Button, Card, PanelHeader } from '../kit';
import { space } from '../theme';
import { TrackEffect } from './Effects';

/**
 * One of a track's effects alone, in the panel under the timeline: what Spotlight opens for "compress"
 * (src/core/effectSearch.ts). It is the same card the track's panel lists the effect with (`TrackEffect`),
 * so the timeline, the meters and the transport stay in view while it's changed. Picking another track
 * on the Tracks tab moves it to that track's same effect (LayersPane.tsx). With a keyboard, Shift-Left and
 * Shift-Right move its Amount and Shift-Return switches it on or off; the plain arrows and Return stay
 * the playhead's.
 */
export function EffectPanel({
  song,
  track,
  effect,
  storage,
  change,
  playing,
  onDone,
  onOpenTrack,
  onSearch,
}: {
  song: Song;
  track: Track;
  effect: EffectStep;
  storage: Storage | null;
  change: Change;
  /** Whether the song is playing, for the EQ's spectrum. */
  playing: boolean;
  onDone: () => void;
  /** Opens the track's whole panel in place of this one. */
  onOpenTrack: () => void;
  /** Opens Spotlight again with the search that found this. */
  onSearch: () => void;
}) {
  const name = track.name.trim() || 'Track';
  const label = STEP_LABEL[effect];
  const { updateSettings } = useApp();
  // Spotlight lists the effects opened lately on the picked track before anything is typed (`recentParts`).
  useEffect(() => {
    void updateSettings((now) => ({ recentControls: rememberControl(now.recentControls, { track: track.id, effect }) }));
  }, [track.id, effect]);
  const setEffects = (effects: Track['effects']) => change((s) => editTrack(s, track.id, { effects }, new Date()));
  const nudge = (by: number) => {
    const next = nudgedEffects(track, effect, by);
    if (next) setEffects(next);
  };
  useKeyCommands(
    [
      { input: 'left', modifiers: ['shift'], title: `${label} amount down`, unlessTyping: true, run: () => nudge(-NUDGE) },
      { input: 'right', modifiers: ['shift'], title: `${label} amount up`, unlessTyping: true, run: () => nudge(NUDGE) },
      {
        input: 'return',
        modifiers: ['shift'],
        title: `Switch ${label} on or off`,
        unlessTyping: true,
        run: () => {
          const effects = effectsOf(track);
          setEffects({ ...effects, [effect]: { ...effects[effect], on: !effects[effect].on } });
        },
      },
    ],
    { priority: 10 },
  );
  return (
    <Card style={{ padding: space.lg, gap: space.lg }}>
      <PanelHeader kind={name} title={label} onClose={onDone} />
      <TrackEffect
        track={track}
        effect={effect}
        bpm={song.bpm}
        beatsPerBar={song.beatsPerBar}
        beatUnit={beatUnitOf(song)}
        onChange={setEffects}
        spectrum={{ kind: 'track', song, track, storage, live: playing }}
      />
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
        <Button title="Back to search" icon="magnifyingglass" small onPress={onSearch} />
        <Button title={`Open ${name}`} icon="slider.horizontal.3" small onPress={onOpenTrack} />
      </View>
    </Card>
  );
}
