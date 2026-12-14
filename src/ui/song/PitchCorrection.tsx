import { TUNE_ABOUT } from '../../core/trackPanel';
import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Text, View } from 'react-native';
import {
  AMOUNT_LABELS,
  SPEED_LABELS,
  STRENGTH_LABELS,
  TOP_STEP,
  TUNE_KEYS,
  TUNE_SCALES,
  TUNE_SCALE_LABEL,
  notesHint,
  strengthHint,
  tuneOf,
  withDetailed,
  withStrength,
} from '../../core/tune';
import type { Track, TrackTune, TuneSettings } from '../../core/types';
import { tuneUnavailable } from '../../state/tune';
import { useTuneStatus } from '../../state/useTune';
import { Body, Chips, Segmented, Slider } from '../kit';
import { size, space, tabular, useColors, weight } from '../theme';
import { Effect } from './EffectParts';

/**
 * Pitch correction's settings (src/core/tune.ts): the notes to pull to, as a key and a scale, and how
 * hard, as one Strength slider or as Speed and Amount. On a track's effects (`TrackPitchCorrection`)
 * and for a tuned version of a take (SynthVersion.tsx).
 */
export function TuneControls({ settings: s, songKey, onChange }: { settings: TuneSettings; songKey: string; onChange: (s: TuneSettings) => void }) {
  return (
    <View style={{ gap: space.md }}>
      <View style={{ gap: space.xs }}>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline' }}>
          <SubLabel>Notes</SubLabel>
          {songKey.trim() ? <SubLabel>{`The song is in ${songKey.trim()}`}</SubLabel> : null}
        </View>
        <Chips
          options={TUNE_KEYS.map((k, i) => ({ value: i, title: k }))}
          value={s.tonic}
          onPick={(tonic) => onChange({ ...s, tonic })}
          label={(k) => `Key of ${k}`}
          // All twelve notes are the same in every key.
          disabled={s.scale === 'chromatic'}
        />
        <Chips options={TUNE_SCALES.map((v) => ({ value: v, title: TUNE_SCALE_LABEL[v] }))} value={s.scale} onPick={(scale) => onChange({ ...s, scale })} label={(l) => l} />
        <Body soft>{notesHint(s)}</Body>
      </View>
      <View style={{ gap: space.sm }}>
        <Segmented
          options={[
            { value: 'simple', label: 'Simple' },
            { value: 'detailed', label: 'Detailed' },
          ]}
          value={s.detailed ? 'detailed' : 'simple'}
          onChange={(v) => onChange(withDetailed(s, v === 'detailed'))}
        />
        {s.detailed ? (
          <>
            <StepLevel label="Speed" names={SPEED_LABELS} value={s.speed} low="Slow" high="Instant" onPick={(speed) => onChange({ ...s, speed })} />
            <StepLevel label="Amount" names={AMOUNT_LABELS} value={s.amount} low="A little" high="All the way" onPick={(amount) => onChange({ ...s, amount })} />
          </>
        ) : (
          <StepLevel label="Strength" names={STRENGTH_LABELS} value={s.strength} low="Natural" high="Robot" onPick={(strength) => onChange(withStrength(s, strength))} />
        )}
        <Body soft>{strengthHint(s.detailed)}</Body>
      </View>
    </View>
  );
}

/** Pitch correction as the first of a track's effects: its switch, its settings while on, and how the tuning is going. */
export function TrackPitchCorrection({ track, songKey, onChange }: { track: Track; songKey: string; onChange: (tune: TrackTune) => void }) {
  const c = useColors();
  const tune = tuneOf(track, songKey);
  const status = useTuneStatus(track.id);
  const unavailable = tuneUnavailable();
  return (
    <Effect title="Pitch correction" about={TUNE_ABOUT} on={tune.on} onToggle={(on) => onChange({ ...tune, on })}>
      <TuneControls settings={tune} songKey={songKey} onChange={(s) => onChange({ ...s, on: tune.on })} />
      <Body soft>
        Everything on {track.name} is tuned, new recordings too. It's made again in the background when you change these. Turn it off to hear it as sung.
      </Body>
      {unavailable ? (
        <Body soft>{unavailable}</Body>
      ) : status?.making ? (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm }}>
          <ActivityIndicator size="small" color={c.inkSoft} />
          <Body soft>Tuning {track.name}</Body>
        </View>
      ) : status && !status.making ? (
        <Body soft>
          Couldn't tune {track.name}. {status.failed}
        </Body>
      ) : null}
    </Effect>
  );
}

/** A slider with five stops, each named, that moves smoothly and settles on the nearest stop when let go. */
function StepLevel({ label, names, value, low, high, onPick }: { label: string; names: string[]; value: number; low: string; high: string; onPick: (v: number) => void }) {
  const c = useColors();
  const [v, setV] = useState(value);
  useEffect(() => setV(value), [value]);
  const at = Math.min(TOP_STEP, Math.max(0, Math.round(v)));
  return (
    <View style={{ gap: space.xs }}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
        <SubLabel>{label}</SubLabel>
        <Text style={{ color: c.ink, fontSize: size.small, ...tabular }}>{names[at]}</Text>
      </View>
      <Slider
        label={label}
        value={v}
        min={0}
        max={TOP_STEP}
        onChange={setV}
        onDone={(x) => {
          const stop = Math.round(x);
          setV(stop);
          onPick(stop);
        }}
      />
      <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
        <Text style={{ color: c.inkSoft, fontSize: size.small }}>{low}</Text>
        <Text style={{ color: c.inkSoft, fontSize: size.small }}>{high}</Text>
      </View>
    </View>
  );
}

function SubLabel({ children }: { children: string }) {
  const c = useColors();
  return <Text style={{ color: c.inkSoft, fontSize: size.small, fontWeight: weight.medium }}>{children}</Text>;
}
