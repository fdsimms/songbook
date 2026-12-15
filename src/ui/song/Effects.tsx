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
  reverbToneLabel,
  reverbWaitLabel,
  sweepLabel,
  withReverbKind,
} from '../../core/effects';
import { DE_ESS_AT, DE_ESS_HINT } from '../../core/deess';
import { WIDTH_MOST, widthName } from '../../core/width';
import { lineIsOn } from '../../core/lines';
import type { DistortionKind, EffectLineKind, ReverbSpace, Track, TrackEffects } from '../../core/types';
import { Body, Segmented } from '../kit';
import { size, space, tabular, useColors, weight } from '../theme';
import { WidthPicture } from './WidthPicture';
import { Effect, Level, SubLabel, percent, strength } from './EffectParts';
import { EFFECT_ABOUT } from '../../core/trackPanel';
import { EqControls } from './EqPanel';
import { CompressionControls } from './Compression';
import { ModulationEffects } from './Modulation';
import type { SpectrumSource } from '../../state/spectrum';

/**
 * A track's effects, in its panel on Layers (TrackPanel.tsx): `part` "main" is reverb, echo, EQ and compression, and "more" is the de-esser,
 * gate, saturation, distortion, chorus, doubler, tremolo, phaser (Modulation.tsx), filter and stereo width, which the panel keeps folded. Each has a switch, a line on what it does while it's
 * off (src/core/trackPanel.ts) and, while on, its settings. What each setting does to the sound is decided in src/core/effects.ts. A setting
 * a line changes over the song (src/core/lines.ts) says "Follows the line" and waits until the line is off.
 */
export function TrackEffectsEditor({
  track,
  part,
  bpm,
  beatsPerBar,
  beatUnit,
  onChange,
  spectrum,
}: {
  track: Track;
  part: 'main' | 'more';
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
  if (part === 'main')
    return (
      <View style={{ gap: space.md }}>
      <Effect title="Reverb" about={EFFECT_ABOUT.reverb} help="reverb" on={e.reverb.on} onToggle={(on) => set('reverb', { on })}>
        <ReverbSpaceControls
          space={e.reverb}
          onChange={(space) => onChange({ ...e, reverb: { ...e.reverb, ...space } })}
          amount={e.reverb.amount}
          onAmount={(amount) => set('reverb', { amount })}
          amountFollowsLine={follows('reverb')}
        />
        <Body soft>Picking a kind sets Length and Tone to suit it. A short wait before it starts keeps the words clear in front of the reverb.</Body>
      </Effect>

      <Effect title="Echo" about={EFFECT_ABOUT.echo} help="echo" on={e.echo.on} onToggle={(on) => set('echo', { on })}>
        <View style={{ gap: space.xs }}>
          <SubLabel>Time between echoes</SubLabel>
          <Segmented
            options={ECHO_BEATS.map((b) => ({ value: String(b), label: echoTimeLabel(b, bpm, beatUnit) }))}
            value={String(e.echo.beats)}
            onChange={(v) => set('echo', { beats: Number(v) })}
          />
        </View>
        <Level label="Repeats" value={e.echo.repeats} shown={(v) => (v < 0.15 ? 'One' : v < 0.5 ? 'A few' : 'Many')} resetTo={DEFAULT_EFFECTS.echo.repeats} onDone={(repeats) => set('echo', { repeats })} />
        <Level label="Amount" value={e.echo.amount} shown={shownOr('echo', percent)} resetTo={DEFAULT_EFFECTS.echo.amount} disabled={follows('echo')} onDone={(amount) => set('echo', { amount })} />
      </Effect>

      <Effect title="EQ" about={EFFECT_ABOUT.eq} help="eq" on={e.eq.on} onToggle={(on) => set('eq', { on })}>
        <EqControls eq={e.eq} onChange={(eq) => onChange({ ...e, eq })} spectrum={spectrum} />
      </Effect>

      <Effect title="Compression" about={EFFECT_ABOUT.compression} help="compression" on={e.compression.on} onToggle={(on) => set('compression', { on })}>
        <CompressionControls trackId={track.id} compression={e.compression} onChange={(compression) => onChange({ ...e, compression })} />
      </Effect>
      </View>
    );
  return (
    <View style={{ gap: space.md }}>
      <Effect title="De-esser" about={EFFECT_ABOUT.deEsser} help="deEsser" on={e.deEsser.on} onToggle={(on) => set('deEsser', { on })}>
        <Level label="Amount" value={e.deEsser.amount} shown={strength} resetTo={DEFAULT_EFFECTS.deEsser.amount} onDone={(amount) => set('deEsser', { amount })} />
        <View style={{ gap: space.xs }}>
          <SubLabel>Sounds at</SubLabel>
          <Segmented options={DE_ESS_AT.map((hz) => ({ value: String(hz), label: frequencyLabel(hz) }))} value={String(e.deEsser.at)} onChange={(v) => set('deEsser', { at: Number(v) as typeof e.deEsser.at })} />
          <Body soft>{DE_ESS_HINT[e.deEsser.at]}</Body>
        </View>
        <Body soft>Turns down sharp "s" and "t" sounds the moment they happen, so a bright vocal stops hissing without sounding dull. Raise Amount until they stop jumping out.</Body>
      </Effect>

      <Effect title="Gate" about={EFFECT_ABOUT.gate} help="gate" on={e.gate.on} onToggle={(on) => set('gate', { on })}>
        <Level label="Quieter than this goes silent" value={e.gate.below} min={GATE_LOWEST} max={GATE_HIGHEST} shown={gateLabel} resetTo={DEFAULT_EFFECTS.gate.below} onDone={(below) => set('gate', { below: Math.round(below) })} />
        <Body soft>Turns the track down between phrases, so hiss, breaths and room noise drop out. Raise it until the gaps go quiet but no words are cut.</Body>
      </Effect>

      <Effect title="Saturation" about={EFFECT_ABOUT.saturation} help="saturation" on={e.saturation.on} onToggle={(on) => set('saturation', { on })}>
        <Level label="Amount" value={e.saturation.amount} shown={shownOr('saturation', percent)} resetTo={DEFAULT_EFFECTS.saturation.amount} disabled={follows('saturation')} onDone={(amount) => set('saturation', { amount })} />
        <Body soft>{`${SATURATION_HINT} Try a little on vocals, bass and drums.`}</Body>
      </Effect>

      <Effect title="Distortion" about={EFFECT_ABOUT.distortion} help="distortion" on={e.distortion.on} onToggle={(on) => set('distortion', { on })}>
        <Segmented options={DISTORTION_KINDS.map((k) => ({ value: k, label: DISTORTION_LABEL[k] }))} value={e.distortion.kind} onChange={(kind) => set('distortion', { kind })} />
        <Level label="Amount" value={e.distortion.amount} shown={shownOr('distortion', percent)} resetTo={DEFAULT_EFFECTS.distortion.amount} disabled={follows('distortion')} onDone={(amount) => set('distortion', { amount })} />
        <Body soft>{DISTORTION_HINT[e.distortion.kind]}</Body>
      </Effect>

      <ModulationEffects effects={e} bpm={bpm} beatsPerBar={beatsPerBar} beatUnit={beatUnit} set={set} follows={follows} />

      <Effect title="Filter" about={EFFECT_ABOUT.filter} help="filter" on={e.filter.on} onToggle={(on) => set('filter', { on })}>
        <Level
          label="Brightness"
          value={e.filter.brightness}
          shown={shownOr('filter', (v) => frequencyLabel(filterFrequency(v)))}
          disabled={follows('filter')}
          resetTo={DEFAULT_EFFECTS.filter.brightness}
          onDone={(brightness) => set('filter', { brightness })}
        />
        <Level label="Resonance" value={e.filter.resonance} shown={percent} resetTo={DEFAULT_EFFECTS.filter.resonance} onDone={(resonance) => set('filter', { resonance })} />
        <View style={{ gap: space.xs }}>
          <SubLabel>Sweep</SubLabel>
          <Segmented
            options={SWEEP_BARS.map((b) => ({ value: String(b), label: sweepLabel(b, bpm, beatsPerBar) }))}
            value={String(e.filter.sweep)}
            onChange={(v) => set('filter', { sweep: Number(v) })}
          />
        </View>
        <Body soft>
          {e.filter.sweep > 0
            ? `Sweeps from the brightness above down three octaves and back, once every ${sweepLabel(e.filter.sweep, bpm, beatsPerBar).replace(/^1 bar$/, 'bar')}, in time with the song.`
            : "Cuts the high end like a synth's filter. Lower brightness sounds more muffled, and more resonance makes it ring at the cutoff."}
        </Body>
      </Effect>

      <StereoWidthEffect
        width={e.width}
        pan={track.pan}
        hint="Spreads the track's left and right further apart, or draws them together. A recording from one microphone has no left and right of its own, so then only its reverb and echo change."
        onChange={(changes) => set('width', changes)}
      />

    </View>
  );
}

/** What Saturation does, for a track and the whole mix alike. */
export const SATURATION_HINT = 'Rounds off the loudest moments and adds warmth, the way tape and tube amps do. The sound is turned back up to match, so more Amount changes the tone, not how loud it is.';

const DISTORTION_HINT: Record<DistortionKind, string> = {
  fuzz: 'Clips the sound into a thick, buzzing fuzz.',
  lofi: 'Crunchy and grainy, like an old sampler or a video game.',
  radio: 'Squeezes the sound into a thin, crackly radio.',
  robot: 'Makes the sound metallic and robotic.',
};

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
        <Level label="Amount" value={amount} shown={(v) => (amountFollowsLine ? 'Follows the line' : percent(v))} disabled={amountFollowsLine} resetTo={DEFAULT_EFFECTS.reverb.amount} onDone={onAmount} />
      ) : null}
      <Level label="Length" value={r.length} min={REVERB_SHORTEST} max={REVERB_LONGEST} shown={reverbLengthLabel} resetTo={reverbSpaceOf(r.kind).length} onDone={(length) => pick({ ...r, length: Math.round(length * 10) / 10 })} />
      <Level label="Wait before it starts" value={r.wait} min={0} max={REVERB_MOST_WAIT} shown={reverbWaitLabel} resetTo={reverbSpaceOf(r.kind).wait} onDone={(wait) => pick({ ...r, wait: Math.round(wait * 1000) / 1000 })} />
      <Level label="Tone" value={r.tone} shown={reverbToneLabel} resetTo={reverbSpaceOf(r.kind).tone} onDone={(tone) => pick({ ...r, tone })} />
    </>
  );
}

/** Stereo width (src/core/width.ts), on a track and on the whole mix: off until turned on, then the picture, the slider and `hint`. */
export function StereoWidthEffect({
  width,
  pan,
  hint,
  onChange,
}: {
  width: TrackEffects['width'];
  /** Where the track sits between left and right (the whole mix is centered). */
  pan: number;
  hint: string;
  onChange: (changes: Partial<TrackEffects['width']>) => void;
}) {
  // The picture follows the slider while it moves; the setting is saved once it's let go.
  const [moving, setMoving] = useState(width.amount);
  useEffect(() => setMoving(width.amount), [width.amount]);
  return (
    <Effect title="Stereo width" about={EFFECT_ABOUT.width} help="width" on={width.on} onToggle={(on) => onChange({ on })}>
      <WidthPicture width={moving} pan={pan} />
      <Level label="Width" value={width.amount} max={WIDTH_MOST} shown={widthName} resetTo={DEFAULT_EFFECTS.width.amount} onMove={setMoving} onDone={(amount) => onChange({ amount: Math.abs(amount - 1) < 0.03 ? 1 : amount })} />
      <Body soft>{hint}</Body>
    </Effect>
  );
}

