import React, { useEffect, useState } from 'react';
import { Text, View } from 'react-native';
import {
  DEFAULT_EFFECTS,
  DISTORTION_KINDS,
  DISTORTION_LABEL,
  ECHO_BEATS,
  GATE_HIGHEST,
  GATE_LOWEST,
  REVERB_KINDS,
  REVERB_LABEL,
  REVERB_LONGEST,
  REVERB_MOST_WAIT,
  REVERB_SHORTEST,
  SWEEP_BARS,
  echoTimeLabel,
  effectsOf,
  filterFrequency,
  frequencyLabel,
  gateLabel,
  reverbLengthLabel,
  reverbSpaceOf,
  toneReadout,
  reverbWaitLabel,
  repeatsReadout,
  sweepLabel,
  withReverbKind,
} from '../../core/effects';
import { bitsLabel, rateLabel } from '../../core/bitcrusher';
import { shapeLabel } from '../../core/transientShaper';
import { WAH_DIRECTIONS, WAH_DIRECTION_LABEL } from '../../core/autoWah';
import { DE_ESS_AT, DE_ESS_HINT } from '../../core/deess';
import { WIDTH_MOST, widthName } from '../../core/width';
import { lineIsOn } from '../../core/lines';
import type { EffectStep } from '../../core/effectOrder';
import type { EffectLineKind, ReverbSpace, Track, TrackEffects } from '../../core/types';
import { Segmented } from '../kit';
import { size, space, tabular, useColors, weight } from '../theme';
import { WidthPicture } from './WidthPicture';
import { Effect, Level, SubLabel, percent, strengthReadout, HelpLabel, typedDb, typedMs, typedPercent, typedSeconds } from './EffectParts';
import { EqControls } from './EqPanel';
import { CompressionControls } from './Compression';
import { ModulationEffects } from './Modulation';
import type { SpectrumSource } from '../../state/spectrum';

/**
 * One of a track's effects, in its panel on Layers (EffectStrip.tsx lists them in the order they play):
 * its switch and, while on, its settings. What each setting does to the sound is decided in
 * src/core/effects.ts. A setting a line changes over the song (src/core/lines.ts) says "Follows the line"
 * and waits until the line is off.
 */
export function TrackEffect({
  track,
  effect,
  bpm,
  beatsPerBar,
  beatUnit,
  onChange,
  spectrum,
}: {
  track: Track;
  effect: EffectStep;
  bpm: number | null;
  beatsPerBar: number;
  /** The note a beat is (`beatUnitOf`), for naming echo times. */
  beatUnit: number;
  onChange: (effects: TrackEffects) => void;
  /** Where the EQ's spectrum comes from: this track, playing or not. */
  spectrum: SpectrumSource;
}) {
  const e = effectsOf(track);
  const set = <K extends keyof TrackEffects>(key: K, changes: Partial<TrackEffects[K]>) => onChange({ ...e, [key]: { ...e[key], ...changes } });
  const follows = (kind: EffectLineKind) => lineIsOn(track, kind);
  const shownOr = (kind: EffectLineKind, shown: (v: number) => string) => (v: number) => (follows(kind) ? 'Follows the line' : shown(v));
  switch (effect) {
    case 'reverb':
      return (
        <Effect title="Reverb" help="reverb" on={e.reverb.on} onToggle={(on) => set('reverb', { on })}>
          <ReverbSpaceControls
            space={e.reverb}
            onChange={(space) => onChange({ ...e, reverb: { ...e.reverb, ...space } })}
            amount={e.reverb.amount}
            onAmount={(amount) => set('reverb', { amount })}
            amountFollowsLine={follows('reverb')}
          />
        </Effect>
      );
    case 'echo':
      return (
        <Effect title="Echo" help="echo" on={e.echo.on} onToggle={(on) => set('echo', { on })}>
          <View style={{ gap: space.xs }}>
            <SubLabel>Time between echoes</SubLabel>
            <Segmented
              options={ECHO_BEATS.map((b) => ({ value: String(b), label: echoTimeLabel(b, bpm, beatUnit) }))}
              value={String(e.echo.beats)}
              onChange={(v) => set('echo', { beats: Number(v) })}
            />
          </View>
          <Level label="Repeats" value={e.echo.repeats} shown={repeatsReadout} resetTo={DEFAULT_EFFECTS.echo.repeats} onDone={(repeats) => set('echo', { repeats })} />
          <Level typed={typedPercent} label="Amount" value={e.echo.amount} shown={shownOr('echo', percent)} resetTo={DEFAULT_EFFECTS.echo.amount} disabled={follows('echo')} onDone={(amount) => set('echo', { amount })} />
        </Effect>
      );
    case 'eq':
      return (
        <Effect title="EQ" help="eq" on={e.eq.on} onToggle={(on) => set('eq', { on })}>
          <EqControls eq={e.eq} onChange={(eq) => onChange({ ...e, eq })} spectrum={spectrum} />
        </Effect>
      );
    case 'compression':
      return (
        <Effect title="Compression" help="compression" on={e.compression.on} onToggle={(on) => set('compression', { on })}>
          <CompressionControls trackId={track.id} compression={e.compression} onChange={(compression) => onChange({ ...e, compression })} />
        </Effect>
      );
    case 'deEsser':
      return (
        <Effect title="De-esser" help="deEsser" on={e.deEsser.on} onToggle={(on) => set('deEsser', { on })}>
          <Level label="Amount" value={e.deEsser.amount} shown={strengthReadout} resetTo={DEFAULT_EFFECTS.deEsser.amount} onDone={(amount) => set('deEsser', { amount })} />
          <View style={{ gap: space.xs }}>
            <HelpLabel name="Sounds at" text={DE_ESS_HINT[e.deEsser.at]}>
              <SubLabel>Sounds at</SubLabel>
            </HelpLabel>
            <Segmented options={DE_ESS_AT.map((hz) => ({ value: String(hz), label: frequencyLabel(hz) }))} value={String(e.deEsser.at)} onChange={(v) => set('deEsser', { at: Number(v) as typeof e.deEsser.at })} />
          </View>
        </Effect>
      );
    case 'gate':
      return (
        <Effect title="Gate" help="gate" on={e.gate.on} onToggle={(on) => set('gate', { on })}>
          <Level typed={typedDb} label="Quieter than this goes silent" value={e.gate.below} min={GATE_LOWEST} max={GATE_HIGHEST} shown={gateLabel} resetTo={DEFAULT_EFFECTS.gate.below} onDone={(below) => set('gate', { below: Math.round(below) })} />
        </Effect>
      );
    case 'saturation':
      return (
        <Effect title="Saturation" help="saturation" on={e.saturation.on} onToggle={(on) => set('saturation', { on })}>
          <Level typed={typedPercent} label="Amount" value={e.saturation.amount} shown={shownOr('saturation', percent)} resetTo={DEFAULT_EFFECTS.saturation.amount} disabled={follows('saturation')} onDone={(amount) => set('saturation', { amount })} />
        </Effect>
      );
    case 'autoWah':
      return (
        <Effect title="Auto-wah" help="autoWah" on={e.autoWah.on} onToggle={(on) => set('autoWah', { on })}>
          <Level typed={typedPercent} label="Sensitivity" value={e.autoWah.sensitivity} shown={percent} resetTo={DEFAULT_EFFECTS.autoWah.sensitivity} onDone={(sensitivity) => set('autoWah', { sensitivity })} />
          <Level typed={typedPercent} label="Resonance" value={e.autoWah.resonance} shown={percent} resetTo={DEFAULT_EFFECTS.autoWah.resonance} onDone={(resonance) => set('autoWah', { resonance })} />
          <View style={{ gap: space.xs }}>
            <SubLabel>As you play harder</SubLabel>
            <Segmented options={WAH_DIRECTIONS.map((d) => ({ value: d, label: WAH_DIRECTION_LABEL[d] }))} value={e.autoWah.direction} onChange={(direction) => set('autoWah', { direction })} />
          </View>
          <Level typed={typedPercent} label="Amount" value={e.autoWah.amount} shown={percent} resetTo={DEFAULT_EFFECTS.autoWah.amount} onDone={(amount) => set('autoWah', { amount })} />
        </Effect>
      );
    case 'transientShaper':
      return (
        <Effect title="Transient shaper" help="transientShaper" on={e.transientShaper.on} onToggle={(on) => set('transientShaper', { on })}>
          <Level label="Attack" value={e.transientShaper.attack} min={-1} max={1} shown={shapeLabel} resetTo={DEFAULT_EFFECTS.transientShaper.attack} onDone={(attack) => set('transientShaper', { attack })} />
          <Level label="Sustain" value={e.transientShaper.sustain} min={-1} max={1} shown={shapeLabel} resetTo={DEFAULT_EFFECTS.transientShaper.sustain} onDone={(sustain) => set('transientShaper', { sustain })} />
        </Effect>
      );
    case 'bitcrusher':
      return (
        <Effect title="Bitcrusher" help="bitcrusher" on={e.bitcrusher.on} onToggle={(on) => set('bitcrusher', { on })}>
          <Level label="Crush" value={e.bitcrusher.crush} shown={bitsLabel} resetTo={DEFAULT_EFFECTS.bitcrusher.crush} onDone={(crush) => set('bitcrusher', { crush })} />
          <Level label="Sample rate" value={e.bitcrusher.rate} shown={rateLabel} resetTo={DEFAULT_EFFECTS.bitcrusher.rate} onDone={(rate) => set('bitcrusher', { rate })} />
          <Level typed={typedPercent} label="Amount" value={e.bitcrusher.amount} shown={percent} resetTo={DEFAULT_EFFECTS.bitcrusher.amount} onDone={(amount) => set('bitcrusher', { amount })} />
        </Effect>
      );
    case 'distortion':
      return (
        <Effect title="Distortion" help="distortion" on={e.distortion.on} onToggle={(on) => set('distortion', { on })}>
          <Segmented options={DISTORTION_KINDS.map((k) => ({ value: k, label: DISTORTION_LABEL[k] }))} value={e.distortion.kind} onChange={(kind) => set('distortion', { kind })} />
          <Level typed={typedPercent} label="Amount" value={e.distortion.amount} shown={shownOr('distortion', percent)} resetTo={DEFAULT_EFFECTS.distortion.amount} disabled={follows('distortion')} onDone={(amount) => set('distortion', { amount })} />
        </Effect>
      );
    case 'filter':
      return (
        <Effect title="Filter" help="filter" on={e.filter.on} onToggle={(on) => set('filter', { on })}>
          <Level
            label="Brightness"
            value={e.filter.brightness}
            shown={shownOr('filter', (v) => frequencyLabel(filterFrequency(v)))}
            disabled={follows('filter')}
            resetTo={DEFAULT_EFFECTS.filter.brightness}
            onDone={(brightness) => set('filter', { brightness })}
          />
          <Level typed={typedPercent} label="Resonance" value={e.filter.resonance} shown={percent} resetTo={DEFAULT_EFFECTS.filter.resonance} onDone={(resonance) => set('filter', { resonance })} />
          <View style={{ gap: space.xs }}>
            <SubLabel>Sweep</SubLabel>
            <Segmented
              options={SWEEP_BARS.map((b) => ({ value: String(b), label: sweepLabel(b, bpm, beatsPerBar) }))}
              value={String(e.filter.sweep)}
              onChange={(v) => set('filter', { sweep: Number(v) })}
            />
          </View>
        </Effect>
      );
    case 'width':
      return (
        <StereoWidthEffect
          width={e.width}
          pan={track.pan}
          onChange={(changes) => set('width', changes)}
        />
      );
    case 'chorus':
    case 'doubler':
    case 'tremolo':
    case 'phaser':
      return <ModulationEffects only={effect} effects={e} bpm={bpm} beatsPerBar={beatsPerBar} beatUnit={beatUnit} set={set} follows={follows} />;
  }
}

/**
 * A reverb's kind, length, wait and tone, with its amount first when it has one: the track's own Reverb
 * here, and the song reverb (SongReverbPanel.tsx), which has no amount since each track sets its own.
 */
export function ReverbSpaceControls({
  space: r,
  onChange,
  amount,
  onAmount,
  amountFollowsLine,
}: {
  space: ReverbSpace;
  onChange: (space: ReverbSpace) => void;
  amount?: number;
  onAmount?: (amount: number) => void;
  /** While a line sets the amount over the song (src/core/lines.ts), the slider waits. */
  amountFollowsLine?: boolean;
}) {
  const pick = ({ kind, length, wait, tone }: ReverbSpace) => onChange({ kind, length, wait, tone });
  return (
    <>
      <Segmented options={REVERB_KINDS.map((k) => ({ value: k, label: REVERB_LABEL[k] }))} value={r.kind} onChange={(kind) => pick(withReverbKind(r, kind))} />
      {amount !== undefined && onAmount ? (
        <Level typed={typedPercent} label="Amount" value={amount} shown={(v) => (amountFollowsLine ? 'Follows the line' : percent(v))} disabled={amountFollowsLine} resetTo={DEFAULT_EFFECTS.reverb.amount} onDone={onAmount} />
      ) : null}
      <Level typed={typedSeconds} label="Length" value={r.length} min={REVERB_SHORTEST} max={REVERB_LONGEST} shown={reverbLengthLabel} resetTo={reverbSpaceOf(r.kind).length} onDone={(length) => pick({ ...r, length: Math.round(length * 10) / 10 })} />
      <Level typed={typedMs} label="Wait before it starts" value={r.wait} min={0} max={REVERB_MOST_WAIT} shown={reverbWaitLabel} resetTo={reverbSpaceOf(r.kind).wait} onDone={(wait) => pick({ ...r, wait: Math.round(wait * 1000) / 1000 })} />
      <Level label="Tone" value={r.tone} shown={toneReadout} resetTo={reverbSpaceOf(r.kind).tone} onDone={(tone) => pick({ ...r, tone })} />
    </>
  );
}

/** Stereo width (src/core/width.ts), on a track and on the whole mix: off until turned on, then the picture, the slider and .*/
export function StereoWidthEffect({
  width,
  pan,
  onChange,
}: {
  width: TrackEffects['width'];
  /** Where the track sits between left and right (the whole mix is centered). */
  pan: number;
  onChange: (changes: Partial<TrackEffects['width']>) => void;
}) {
  // The picture follows the slider while it moves; the setting is saved once it's let go.
  const [moving, setMoving] = useState(width.amount);
  useEffect(() => setMoving(width.amount), [width.amount]);
  return (
    <Effect title="Stereo width" help="width" on={width.on} onToggle={(on) => onChange({ on })}>
      <WidthPicture width={moving} pan={pan} />
      <Level label="Width" value={width.amount} max={WIDTH_MOST} shown={widthName} resetTo={DEFAULT_EFFECTS.width.amount} onMove={setMoving} onDone={(amount) => onChange({ amount: Math.abs(amount - 1) < 0.03 ? 1 : amount })} />
    </Effect>
  );
}

