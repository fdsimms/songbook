import React from 'react';
import { Text, View } from 'react-native';
import { Icon } from '../kit';
import { radius, size, space, useColors, weight } from '../theme';
import { InputMeters } from './InputMeters';

/**
 * The microphone's level, so a too-quiet or clipping take shows while it records, with `TooLoud` under it.
 */
export function Meter({ level, tooLoud, inputs }: { level: number; tooLoud: boolean; inputs?: { label: string; short: string; level: number }[] }) {
  const c = useColors();
  const shown = Math.min(1, Math.sqrt(level));
  return (
    <View style={{ alignItems: 'center', gap: space.xs }}>
      {inputs && inputs.length > 0 ? (
        <InputMeters meters={inputs} />
      ) : (
        <View style={{ width: 200, height: 6, borderRadius: radius.pill, backgroundColor: c.fill, overflow: 'hidden' }}>
          <View style={{ width: `${shown * 100}%`, height: 6, backgroundColor: level > 0.95 ? c.record : c.accent }} />
        </View>
      )}
      {tooLoud ? (
        <View style={{ paddingHorizontal: space.lg }}>
          <TooLoud />
        </View>
      ) : null}
    </View>
  );
}

/** Said while the recording going now has been too loud lately (src/core/levels.ts `heardLevel`). */
export function TooLoud() {
  const c = useColors();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.xs }}>
      <Icon name="exclamationmark.triangle.fill" color={c.record} size={13} fallback="!" />
      <Text style={{ flexShrink: 1, color: c.record, fontSize: size.small, fontWeight: weight.medium }}>Too loud. Move back from the microphone or sing softer.</Text>
    </View>
  );
}
