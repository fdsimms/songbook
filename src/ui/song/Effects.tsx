import React, { useEffect, useState } from 'react';
import { Text, View } from 'react-native';
import {
  DISTORTION_KINDS,
  DISTORTION_LABEL,
  ECHO_BEATS,
  EQ_RANGE,
  REVERB_KINDS,
  REVERB_LABEL,
  SWEEP_BARS,
  echoTimeLabel,
  effectsOf,
  filterFrequency,
  frequencyLabel,
  sweepLabel,
} from '../../core/effects';
import type { DistortionKind, Track, TrackEffects } from '../../core/types';
import { Body, Label, Segmented, Slider, Switch } from '../kit';
import { size, space, tabular, useColors, weight } from '../theme';

/**
 * A track's effects, in its panel on Layers: reverb, echo, EQ, compression, distortion and a filter, each with a switch and,
 * while on, its settings. What each setting does to the sound is decided in src/core/effects.ts.
 */
export function TrackEffectsEditor({
  track,
  bpm,
  beatsPerBar,
  onChange,
}: {
  track: Track;
  bpm: number | null;
  beatsPerBar: number;
  onChange: (effects: TrackEffects) => void;
}) {
  const e = effectsOf(track);
  const set = <K extends keyof TrackEffects>(key: K, changes: Partial<TrackEffects[K]>) => onChange({ ...e, [key]: { ...e[key], ...changes } });
  return (
    <View style={{ gap: space.md }}>
      <Label>Effects</Label>

      <Effect title="Reverb" on={e.reverb.on} onToggle={(on) => set('reverb', { on })}>
        <Segmented options={REVERB_KINDS.map((k) => ({ value: k, label: REVERB_LABEL[k] }))} value={e.reverb.kind} onChange={(kind) => set('reverb', { kind })} />
        <Level label="Amount" value={e.reverb.amount} shown={percent} onDone={(amount) => set('reverb', { amount })} />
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
        <Level label="Bass" value={e.eq.bass} min={-EQ_RANGE} max={EQ_RANGE} shown={decibels} onDone={(bass) => set('eq', { bass: Math.round(bass) })} />
        <Level label="Treble" value={e.eq.treble} min={-EQ_RANGE} max={EQ_RANGE} shown={decibels} onDone={(treble) => set('eq', { treble: Math.round(treble) })} />
        <Toggle title="Cut low rumble" on={e.eq.lowCut} onToggle={(lowCut) => set('eq', { lowCut })} />
      </Effect>

      <Effect title="Compression" on={e.compression.on} onToggle={(on) => set('compression', { on })}>
        <Level label="Amount" value={e.compression.amount} shown={(v) => (v < 0.34 ? 'Gentle' : v < 0.67 ? 'Medium' : 'Strong')} onDone={(amount) => set('compression', { amount })} />
        <Body soft>Evens out the loud and quiet parts, so a voice sits steadily in the mix.</Body>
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

const percent = (v: number) => `${Math.round(v * 100)}%`;
const decibels = (v: number) => (Math.round(v) === 0 ? 'Flat' : `${Math.round(v) > 0 ? '+' : '−'}${Math.abs(Math.round(v))} dB`);

function SubLabel({ children }: { children: string }) {
  const c = useColors();
  return <Text style={{ color: c.inkSoft, fontSize: size.small, fontWeight: weight.medium }}>{children}</Text>;
}

/** One effect: its switch, and its settings below while it's on. */
function Effect({ title, on, onToggle, children }: { title: string; on: boolean; onToggle: (on: boolean) => void; children: React.ReactNode }) {
  const c = useColors();
  return (
    <View style={{ gap: space.md, paddingTop: space.sm, borderTopWidth: 1, borderTopColor: c.border }}>
      <Toggle title={title} on={on} onToggle={onToggle} strong />
      {on ? children : null}
    </View>
  );
}

function Toggle({ title, on, onToggle, strong }: { title: string; on: boolean; onToggle: (on: boolean) => void; strong?: boolean }) {
  const c = useColors();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.md }}>
      <Text style={{ flex: 1, color: c.ink, fontSize: size.body, fontWeight: strong ? weight.semibold : weight.regular }}>{title}</Text>
      <Switch value={on} onValueChange={onToggle} accessibilityLabel={title} />
    </View>
  );
}

/** A slider that moves smoothly and saves once it's let go, with its value shown beside its label. */
function Level({
  label,
  value,
  min = 0,
  max = 1,
  shown,
  onDone,
}: {
  label: string;
  value: number;
  min?: number;
  max?: number;
  shown: (v: number) => string;
  onDone: (v: number) => void;
}) {
  const c = useColors();
  const [v, setV] = useState(value);
  useEffect(() => setV(value), [value]);
  return (
    <View style={{ gap: space.xs }}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
        <SubLabel>{label}</SubLabel>
        <Text style={{ color: c.ink, fontSize: size.small, ...tabular }}>{shown(v)}</Text>
      </View>
      <Slider label={label} value={v} min={min} max={max} onChange={setV} onDone={onDone} />
    </View>
  );
}
