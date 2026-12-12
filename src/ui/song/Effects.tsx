import React, { useEffect, useState } from 'react';
import { Text, View } from 'react-native';
import {
  ATTACK_LABEL,
  COMPRESSION_ATTACKS,
  COMPRESSION_RELEASES,
  DISTORTION_KINDS,
  DISTORTION_LABEL,
  ECHO_BEATS,
  GATE_HIGHEST,
  GATE_LOWEST,
  RELEASE_LABEL,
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
  reverbToneLabel,
  reverbWaitLabel,
  sweepLabel,
  withReverbKind,
} from '../../core/effects';
import { DE_ESS_AT, DE_ESS_HINT } from '../../core/deess';
import { WIDTH_MOST, widthName } from '../../core/width';
import type { DistortionKind, ReverbSpace, Track, TrackEffects } from '../../core/types';
import { Body, Label, Segmented } from '../kit';
import { size, space, tabular, useColors, weight } from '../theme';
import { WidthPicture } from './WidthPicture';
import { Effect, Level, SubLabel, percent, strength } from './EffectParts';
import { EqControls } from './EqPanel';
import type { SpectrumSource } from '../../state/spectrum';

/**
 * A track's effects, in its panel on Layers: reverb, echo, EQ, compression, a de-esser, a gate, distortion and a filter, each with a
 * switch and, while on, its settings. What each setting does to the sound is decided in src/core/effects.ts.
 */
export function TrackEffectsEditor({
  track,
  bpm,
  beatsPerBar,
  onChange,
  first,
  spectrum,
}: {
  track: Track;
  bpm: number | null;
  beatsPerBar: number;
  onChange: (effects: TrackEffects) => void;
  /** What's kept outside `TrackEffects`, listed before the rest: pitch correction (PitchCorrection.tsx) and plugins (Plugins.tsx). */
  first?: React.ReactNode;
  /** Where the EQ's spectrum comes from: this track, playing or not. */
  spectrum: SpectrumSource;
}) {
  const e = effectsOf(track);
  const set = <K extends keyof TrackEffects>(key: K, changes: Partial<TrackEffects[K]>) => onChange({ ...e, [key]: { ...e[key], ...changes } });
  return (
    <View style={{ gap: space.md }}>
      <Label>Effects</Label>
      {first}

      <Effect title="Reverb" on={e.reverb.on} onToggle={(on) => set('reverb', { on })}>
        <ReverbSpaceControls space={e.reverb} onChange={(space) => onChange({ ...e, reverb: { ...e.reverb, ...space } })} amount={e.reverb.amount} onAmount={(amount) => set('reverb', { amount })} />
        <Body soft>Picking a kind sets Length and Tone to suit it. A short wait before it starts keeps the words clear in front of the reverb.</Body>
      </Effect>

      <Effect title="Echo" on={e.echo.on} onToggle={(on) => set('echo', { on })}>
        <View style={{ gap: space.xs }}>
          <SubLabel>Time between echoes</SubLabel>
          <Segmented
            options={ECHO_BEATS.map((b) => ({ value: String(b), label: echoTimeLabel(b, bpm, beatsPerBar) }))}
            value={String(e.echo.beats)}
            onChange={(v) => set('echo', { beats: Number(v) })}
          />
        </View>
        <Level label="Repeats" value={e.echo.repeats} shown={(v) => (v < 0.15 ? 'One' : v < 0.5 ? 'A few' : 'Many')} onDone={(repeats) => set('echo', { repeats })} />
        <Level label="Amount" value={e.echo.amount} shown={percent} onDone={(amount) => set('echo', { amount })} />
      </Effect>

      <Effect title="EQ" on={e.eq.on} onToggle={(on) => set('eq', { on })}>
        <EqControls eq={e.eq} onChange={(eq) => onChange({ ...e, eq })} spectrum={spectrum} />
      </Effect>

      <Effect title="Compression" on={e.compression.on} onToggle={(on) => set('compression', { on })}>
        <Level label="Amount" value={e.compression.amount} shown={strength} onDone={(amount) => set('compression', { amount })} />
        <View style={{ gap: space.xs }}>
          <SubLabel>Attack</SubLabel>
          <Segmented options={COMPRESSION_ATTACKS.map((a) => ({ value: a, label: ATTACK_LABEL[a] }))} value={e.compression.attack} onChange={(attack) => set('compression', { attack })} />
          <Body soft>How quickly it turns a loud note down. Slow lets the start of each note through, so strums and drums keep their punch.</Body>
        </View>
        <View style={{ gap: space.xs }}>
          <SubLabel>Release</SubLabel>
          <Segmented options={COMPRESSION_RELEASES.map((r) => ({ value: r, label: RELEASE_LABEL[r] }))} value={e.compression.release} onChange={(release) => set('compression', { release })} />
          <Body soft>How quickly it lets go after. Long sounds smoother. Short sounds livelier.</Body>
        </View>
        <Body soft>Evens out the loud and quiet parts, so a voice sits steadily in the mix.</Body>
      </Effect>

      <Effect title="De-esser" on={e.deEsser.on} onToggle={(on) => set('deEsser', { on })}>
        <Level label="Amount" value={e.deEsser.amount} shown={strength} onDone={(amount) => set('deEsser', { amount })} />
        <View style={{ gap: space.xs }}>
          <SubLabel>Sounds at</SubLabel>
          <Segmented options={DE_ESS_AT.map((hz) => ({ value: String(hz), label: frequencyLabel(hz) }))} value={String(e.deEsser.at)} onChange={(v) => set('deEsser', { at: Number(v) as typeof e.deEsser.at })} />
          <Body soft>{DE_ESS_HINT[e.deEsser.at]}</Body>
        </View>
        <Body soft>Turns down sharp "s" and "t" sounds the moment they happen, so a bright vocal stops hissing without sounding dull. Raise Amount until they stop jumping out.</Body>
      </Effect>

      <Effect title="Gate" on={e.gate.on} onToggle={(on) => set('gate', { on })}>
        <Level label="Quieter than this goes silent" value={e.gate.below} min={GATE_LOWEST} max={GATE_HIGHEST} shown={gateLabel} onDone={(below) => set('gate', { below: Math.round(below) })} />
        <Body soft>Turns the track down between phrases, so hiss, breaths and room noise drop out. Raise it until the gaps go quiet but no words are cut.</Body>
      </Effect>

      <Effect title="Distortion" on={e.distortion.on} onToggle={(on) => set('distortion', { on })}>
        <Segmented options={DISTORTION_KINDS.map((k) => ({ value: k, label: DISTORTION_LABEL[k] }))} value={e.distortion.kind} onChange={(kind) => set('distortion', { kind })} />
        <Level label="Amount" value={e.distortion.amount} shown={percent} onDone={(amount) => set('distortion', { amount })} />
        <Body soft>{DISTORTION_HINT[e.distortion.kind]}</Body>
      </Effect>

      <Effect title="Filter" on={e.filter.on} onToggle={(on) => set('filter', { on })}>
        <Level label="Brightness" value={e.filter.brightness} shown={(v) => frequencyLabel(filterFrequency(v))} onDone={(brightness) => set('filter', { brightness })} />
        <Level label="Resonance" value={e.filter.resonance} shown={percent} onDone={(resonance) => set('filter', { resonance })} />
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

      <Body soft>Effects don't change the recordings. They're heard when the song plays, in Share mix, and in wired headphones while recording onto this track.</Body>
    </View>
  );
}

const DISTORTION_HINT: Record<DistortionKind, string> = {
  fuzz: 'Clips the sound into a thick, buzzing fuzz.',
  lofi: 'Lowers the sample rate and bit depth, like an old sampler or a video game.',
  radio: 'Squeezes the sound into a thin, crackly radio.',
  robot: 'Rings the sound against a tone, so it turns metallic and robotic.',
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
}: {
  space: ReverbSpace;
  onChange: (space: ReverbSpace) => void;
  amount?: number;
  onAmount?: (amount: number) => void;
}) {
  const pick = ({ kind, length, wait, tone }: ReverbSpace) => onChange({ kind, length, wait, tone });
  return (
    <>
      <Segmented options={REVERB_KINDS.map((k) => ({ value: k, label: REVERB_LABEL[k] }))} value={r.kind} onChange={(kind) => pick(withReverbKind(r, kind))} />
      {amount !== undefined && onAmount ? <Level label="Amount" value={amount} shown={percent} onDone={onAmount} /> : null}
      <Level label="Length" value={r.length} min={REVERB_SHORTEST} max={REVERB_LONGEST} shown={reverbLengthLabel} onDone={(length) => pick({ ...r, length: Math.round(length * 10) / 10 })} />
      <Level label="Wait before it starts" value={r.wait} min={0} max={REVERB_MOST_WAIT} shown={reverbWaitLabel} onDone={(wait) => pick({ ...r, wait: Math.round(wait * 1000) / 1000 })} />
      <Level label="Tone" value={r.tone} shown={reverbToneLabel} onDone={(tone) => pick({ ...r, tone })} />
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
    <Effect title="Stereo width" on={width.on} onToggle={(on) => onChange({ on })}>
      <WidthPicture width={moving} pan={pan} />
      <Level label="Width" value={width.amount} max={WIDTH_MOST} shown={widthName} onMove={setMoving} onDone={(amount) => onChange({ amount: Math.abs(amount - 1) < 0.03 ? 1 : amount })} />
      <Body soft>{hint}</Body>
    </Effect>
  );
}

