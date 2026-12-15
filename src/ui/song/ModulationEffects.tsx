import React from 'react';
import { View } from 'react-native';
import { MODULATION_BEATS, MODULATION_KINDS, amountLabel, beatsLabel, type ModulationKind } from '../../core/modulation';
import { effectsOf } from '../../core/effects';
import { lineIsOn } from '../../core/lines';
import { EFFECT_ABOUT, EFFECT_NAME } from '../../core/trackPanel';
import type { Track, TrackEffects } from '../../core/types';
import { Body, Segmented } from '../kit';
import { space } from '../theme';
import { Effect, Level, SubLabel } from './EffectParts';

/** What each one does, under its settings. */
const HINT: Record<ModulationKind, string> = {
  chorus: 'Mixes in a copy that wobbles slightly, so one sound shimmers like several. Slower sounds gentler.',
  doubler: 'Adds two quiet copies a few milliseconds late, so one take sounds like two or three.',
  tremolo: 'Turns the sound up and down in time with the song. A shorter length pulses faster.',
  phaser: 'Sweeps a swirling whoosh through the sound. A longer length sweeps more slowly.',
};

/** What the length of one sweep is called above its choices. */
const BEATS_LABEL: Record<Exclude<ModulationKind, 'doubler'>, string> = {
  chorus: 'Length of one wobble',
  tremolo: 'Length of one pulse',
  phaser: 'Length of one sweep',
};

/**
 * A track's chorus, doubler, tremolo and phaser (src/core/modulation.ts), each an Amount (which a line can
 * move over the song) and, except the doubler, how many beats one sweep takes at the song's tempo. They
 * use the same rows as every other effect (`Effect`, `Level`, `Segmented`).
 */
export function ModulationEffects({ track, onChange }: { track: Track; onChange: (effects: TrackEffects) => void }) {
  const e = effectsOf(track);
  const set = <K extends ModulationKind>(kind: K, changes: Partial<TrackEffects[K]>) => onChange({ ...e, [kind]: { ...e[kind], ...changes } });
  return (
    <>
      {MODULATION_KINDS.map((kind) => {
        const follows = lineIsOn(track, kind);
        const beats = kind === 'doubler' ? null : MODULATION_BEATS[kind];
        return (
          <Effect key={kind} title={EFFECT_NAME[kind]} about={EFFECT_ABOUT[kind]} help={kind} on={e[kind].on} onToggle={(on) => set(kind, { on })}>
            <Level label="Amount" value={e[kind].amount} shown={(v) => (follows ? 'Follows the line' : amountLabel(v))} disabled={follows} onDone={(amount) => set(kind, { amount })} />
            {beats && kind !== 'doubler' ? (
              <View style={{ gap: space.xs }}>
                <SubLabel>{BEATS_LABEL[kind]}</SubLabel>
                <Segmented options={beats.map((b) => ({ value: String(b), label: beatsLabel(b) }))} value={String((e[kind] as { beats: number }).beats)} onChange={(v) => set(kind, { beats: Number(v) } as Partial<TrackEffects[typeof kind]>)} />
              </View>
            ) : null}
            <Body soft>{HINT[kind]}</Body>
          </Effect>
        );
      })}
    </>
  );
}
