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
import { EFFECT_ABOUT } from '../../core/trackPanel';
import type { EffectLineKind, TrackEffects } from '../../core/types';
import { Body, Segmented } from '../kit';
import { space } from '../theme';
import { Effect, Level, SubLabel, percent } from './EffectParts';

type Moving = 'chorus' | 'doubler' | 'tremolo' | 'phaser';

/**
 * Chorus, Doubler, Tremolo and Phaser, each a card of its own under More effects (Effects.tsx): a switch,
 * Amount, and its own choices. What each does to the sound is src/core/modulation.ts. The paces are in
 * beats and bars, so they follow the song's tempo.
 */
export function ModulationEffects({
  effects: e,
  bpm,
  beatsPerBar,
  beatUnit,
  set,
  follows,
}: {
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
      <Effect title="Chorus" about={EFFECT_ABOUT.chorus} help="chorus" on={e.chorus.on} onToggle={(on) => set('chorus', { on })}>
        {amount('chorus')}
        <View style={{ gap: space.xs }}>
          <SubLabel>Speed</SubLabel>
          <Segmented options={CHORUS_SPEEDS.map((s) => ({ value: s, label: chorusSpeedLabel(s, bpm, beatsPerBar) }))} value={e.chorus.speed} onChange={(speed) => set('chorus', { speed })} />
        </View>
        <Body soft>Thickens the sound with slightly detuned copies that drift around it, once every cycle in time with the song. Lovely on clean guitar, keys and backing vocals.</Body>
      </Effect>

      <Effect title="Doubler" about={EFFECT_ABOUT.doubler} help="doubler" on={e.doubler.on} onToggle={(on) => set('doubler', { on })}>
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
        <Body soft>Sounds like two takes sung or played together. Recording the part twice sounds more real; this is the quick way.</Body>
      </Effect>

      <Effect title="Tremolo" about={EFFECT_ABOUT.tremolo} help="tremolo" on={e.tremolo.on} onToggle={(on) => set('tremolo', { on })}>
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
        <Body soft>Turns the track up and down in time with the song. Smooth pulses like an old amp. Choppy cuts in and out.</Body>
      </Effect>

      <Effect title="Phaser" about={EFFECT_ABOUT.phaser} help="phaser" on={e.phaser.on} onToggle={(on) => set('phaser', { on })}>
        {amount('phaser')}
        <View style={{ gap: space.xs }}>
          <SubLabel>Speed</SubLabel>
          <Segmented options={PHASER_BARS.map((b) => ({ value: String(b), label: phaserSpeedLabel(b, bpm, beatsPerBar) }))} value={String(e.phaser.bars)} onChange={(v) => set('phaser', { bars: Number(v) })} />
        </View>
        <Body soft>A slow, swirling sweep through the sound, once every cycle in time with the song. Try it on keys, a guitar part or a whole drum loop.</Body>
      </Effect>
    </>
  );
}
