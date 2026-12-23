import React, { useState } from 'react';
import { View } from 'react-native';
import { MOST_ROLL } from '../../core/drums';
import { DRUM_SOUND_LABEL, HARDEST, SOFTEST } from '../../core/drumRows';
import { clampTyped } from '../../core/typedValue';
import type { DrumSound } from '../../core/types';
import { Body, Chips, Label, Slider } from '../kit';
import { TypedValue } from '../TypedValue';
import { size, space } from '../theme';

/**
 * Under the Drums grid for one hit (touch and hold it): how hard it is, 1 to 127, and how many hits the step makes,
 * from Off (a single hit) to `MOST_ROLL`. Three is a triplet. The roll builds, the first hit quietest
 * (src/core/drums.ts). `onHear` plays the hit at the loudness just set.
 */
export function HitStrip({
  sound,
  step,
  beatName,
  velocity,
  roll,
  disabled,
  onVelocity,
  onRoll,
}: {
  sound: DrumSound;
  step: number;
  beatName: string;
  velocity: number;
  roll: number;
  disabled: boolean;
  onVelocity: (velocity: number) => void;
  onRoll: (roll: number) => void;
}) {
  const [dragged, setDragged] = useState<number | null>(null);
  const shown = Math.round(dragged ?? velocity);
  const name = DRUM_SOUND_LABEL[sound];
  const options = Array.from({ length: MOST_ROLL }, (_, i) => ({ value: i + 1, title: i === 0 ? 'Off' : i === 2 ? '3 (triplet)' : String(i + 1) }));
  return (
    <View key={`${sound}${step}`} style={{ gap: space.sm }}>
      <Body soft style={{ fontSize: size.small }}>{`${name}, ${beatName}`}</Body>
      <View style={{ gap: space.xs }}>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
          <Label>Loudness</Label>
          <TypedValue label={`Loudness of ${name}, ${beatName}`} unit={`of ${HARDEST}`} shown={String(shown)} initial={String(shown)} disabled={disabled} example="64" onCommit={(v) => onVelocity(Math.round(clampTyped(v, SOFTEST, HARDEST)))} />
        </View>
        <Slider
          label={`Loudness of ${name}, ${beatName}`}
          value={shown}
          min={SOFTEST}
          max={HARDEST}
          disabled={disabled}
          onChange={setDragged}
          onDone={(v) => {
            setDragged(null);
            onVelocity(Math.round(v));
          }}
        />
      </View>
      <View style={{ gap: space.xs }}>
        <Label>Roll</Label>
        <Chips options={options} value={roll} disabled={disabled} onPick={onRoll} label={(t) => `${t === 'Off' ? 'No roll' : `Roll of ${t}`} for ${name}, ${beatName}`} />
      </View>
    </View>
  );
}
