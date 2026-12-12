import React from 'react';
import { Text, View } from 'react-native';
import { heardOrder, isUsualOrder, withStepMoved } from '../../core/effectOrder';
import type { Track } from '../../core/types';
import { Body, Button, IconButton } from '../kit';
import { radius, size, space, tabular, useColors, weight } from '../theme';

/**
 * The Order list at the top of a track's effects on Layers: what's on, plugins included, numbered in
 * the order it plays, each with Earlier and Later (src/core/effectOrder.ts). Shown once two or more are
 * on, since one alone has nothing to move past.
 */
export function EffectOrder({ track, onChange }: { track: Track; onChange: (effectOrder: string[] | undefined) => void }) {
  const c = useColors();
  const steps = heardOrder(track);
  if (steps.length < 2) return null;
  return (
    <View style={{ gap: space.sm }}>
      <Text style={{ color: c.ink, fontSize: size.body, fontWeight: weight.semibold }}>Order</Text>
      <View>
        {steps.map((s, i) => (
          <View
            key={s.step}
            style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm + 2, minHeight: 48, borderTopWidth: i === 0 ? 0 : 1, borderTopColor: c.border }}
          >
            <View style={{ width: 24, height: 24, borderRadius: radius.pill, backgroundColor: c.fill, alignItems: 'center', justifyContent: 'center' }}>
              <Text style={{ color: c.inkSoft, fontSize: size.tiny + 1, fontWeight: weight.semibold, ...tabular }}>{i + 1}</Text>
            </View>
            <View style={{ flex: 1, gap: 2 }} accessible accessibilityLabel={`${s.name}, number ${i + 1}`}>
              <Text style={{ color: c.ink, fontSize: size.body }}>{s.name}</Text>
              {s.kind === 'plugin' ? <Text style={{ color: c.inkFaint, fontSize: size.tiny + 1 }}>Plugin</Text> : null}
            </View>
            <IconButton
              icon="chevron.up"
              label={`Move ${s.name} earlier`}
              background={c.fill}
              diameter={36}
              disabled={i === 0}
              onPress={() => onChange(withStepMoved(track, s.step, -1))}
              fallback="▴"
            />
            <IconButton
              icon="chevron.down"
              label={`Move ${s.name} later`}
              background={c.fill}
              diameter={36}
              disabled={i === steps.length - 1}
              onPress={() => onChange(withStepMoved(track, s.step, 1))}
              fallback="▾"
            />
          </View>
        ))}
      </View>
      <Body soft>Each one hears what the one above it made. Effects that are off aren't listed.</Body>
      {isUsualOrder(track) ? null : (
        <View style={{ flexDirection: 'row' }}>
          <Button title="Back to the usual order" small onPress={() => onChange(undefined)} />
        </View>
      )}
    </View>
  );
}
