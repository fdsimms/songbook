import React from 'react';
import { View } from 'react-native';
import { DRUM_SOUND_LABEL, MOST_ROLL } from '../../core/drums';
import type { DrumSound } from '../../core/types';
import { Body, Chips } from '../kit';
import { size, space } from '../theme';

/**
 * The row under the Drums grid for rolling a hit (touch and hold it): how many hits the step makes, from Off
 * (a single hit) to `MOST_ROLL`. Three is a triplet. The roll builds, the first hit quietest (src/core/drums.ts).
 */
export function RollStrip({ sound, step, beatName, roll, disabled, onPick }: { sound: DrumSound; step: number; beatName: string; roll: number; disabled: boolean; onPick: (roll: number) => void }) {
  const options = Array.from({ length: MOST_ROLL }, (_, i) => ({ value: i + 1, title: i === 0 ? 'Off' : i === 2 ? '3 (triplet)' : String(i + 1) }));
  return (
    <View style={{ gap: space.xs }}>
      <Body soft style={{ fontSize: size.small }}>{`Roll for ${DRUM_SOUND_LABEL[sound]}, ${beatName}`}</Body>
      <Chips options={options} value={roll} disabled={disabled} onPick={onPick} label={(t) => `${t === 'Off' ? 'No roll' : `Roll of ${t}`} for ${DRUM_SOUND_LABEL[sound]}, ${beatName}`} />
    </View>
  );
}
