import React from 'react';
import { View } from 'react-native';
import {
  CHORUS_SPEEDS,
  DOUBLER_PLACE_LABEL,
  MODULATION_START,
  PHASER_BARS,
  TREMOLO_BEATS,
  TREMOLO_SHAPE_LABEL,
  chorusSpeedLabel,
  phaserSpeedLabel,
  tremoloSpeedLabel,
} from '../../core/modulation';
import type { EffectLineKind, TrackEffects } from '../../core/types';
import { Segmented } from '../kit';
import { space } from '../theme';
import { Effect, Level, SubLabel, percent, typedPercent } from './EffectParts';

type Moving = 'chorus' | 'doubler' | 'tremolo' | 'phaser';

/**
 * Chorus, Doubler, Tremolo and Phaser, each a row of its own among a track's effects (Effects.tsx): a switch,
 * Amount, and its own choices. What each does to the sound is src/core/modulation.ts. The paces are in
 * beats and bars, so they follow the song's tempo.
 */
export function ModulationEffects({
  only,
  effects: e,
  bpm,
  beatsPerBar,
  beatUnit,
  set,
  follows,
}: {
  /** The one of the four to show. */
  only: Moving;
  effects: TrackEffects;
  bpm: number | null;
  beatsPerBar: number;
  /** The note a beat is (`beatUnitOf`), for naming the tremolo's paces. */
  beatUnit: number;
  set: <K extends Moving>(key: K, changes: Partial<TrackEffects[K]>) => void;
  /** Whether the effect's amount follows its line over the song (src/core/lines.ts). */
  follows: (kind: EffectLineKind) => boolean;
}) {
  const amount = (kind: Moving) => (
    <Level
      typed={typedPercent}
      label="Amount"
      value={e[kind].amount}
      shown={(v) => (follows(kind) ? 'Follows the line' : percent(v))}
      disabled={follows(kind)}
      resetTo={MODULATION_START[kind]}
      onDone={(v) => set(kind, { amount: v })}
    />
  );
  return (
    <>
      {only === 'chorus' ? (
        <Effect title="Chorus" help="chorus" on={e.chorus.on} onToggle={(on) => set('chorus', { on })}>
          {amount('chorus')}
          <View style={{ gap: space.xs }}>
            <SubLabel>Speed</SubLabel>
            <Segmented options={CHORUS_SPEEDS.map((s) => ({ value: s, label: chorusSpeedLabel(s, bpm, beatsPerBar) }))} value={e.chorus.speed} onChange={(speed) => set('chorus', { speed })} />
          </View>
        </Effect>
      ) : null}

      {only === 'doubler' ? (
        <Effect title="Doubler" help="doubler" on={e.doubler.on} onToggle={(on) => set('doubler', { on })}>
          {amount('doubler')}
          <View style={{ gap: space.xs }}>
            <SubLabel>The second take</SubLabel>
            <Segmented
              options={[
                { value: 'middle', label: DOUBLER_PLACE_LABEL.middle },
                { value: 'spread', label: DOUBLER_PLACE_LABEL.spread },
              ]}
              value={e.doubler.spread ? 'spread' : 'middle'}
              onChange={(v) => set('doubler', { spread: v === 'spread' })}
            />
          </View>
        </Effect>
      ) : null}

      {only === 'tremolo' ? (
        <Effect title="Tremolo" help="tremolo" on={e.tremolo.on} onToggle={(on) => set('tremolo', { on })}>
          {amount('tremolo')}
          <View style={{ gap: space.xs }}>
            <SubLabel>Speed</SubLabel>
            <Segmented options={TREMOLO_BEATS.map((b) => ({ value: String(b), label: tremoloSpeedLabel(b, bpm, beatUnit) }))} value={String(e.tremolo.beats)} onChange={(v) => set('tremolo', { beats: Number(v) })} />
          </View>
          <View style={{ gap: space.xs }}>
            <SubLabel>Shape</SubLabel>
            <Segmented
              options={[
                { value: 'smooth', label: TREMOLO_SHAPE_LABEL.smooth },
                { value: 'choppy', label: TREMOLO_SHAPE_LABEL.choppy },
              ]}
              value={e.tremolo.choppy ? 'choppy' : 'smooth'}
              onChange={(v) => set('tremolo', { choppy: v === 'choppy' })}
            />
          </View>
        </Effect>
      ) : null}

      {only === 'phaser' ? (
        <Effect title="Phaser" help="phaser" on={e.phaser.on} onToggle={(on) => set('phaser', { on })}>
          {amount('phaser')}
          <View style={{ gap: space.xs }}>
            <SubLabel>Speed</SubLabel>
            <Segmented options={PHASER_BARS.map((b) => ({ value: String(b), label: phaserSpeedLabel(b, bpm, beatsPerBar) }))} value={String(e.phaser.bars)} onChange={(v) => set('phaser', { bars: Number(v) })} />
          </View>
        </Effect>
      ) : null}
    </>
  );
}
