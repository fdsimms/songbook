import React, { useEffect, useState } from 'react';
import { Text, View } from 'react-native';
import { Slider, Switch } from '../kit';
import { size, space, tabular, useColors, weight } from '../theme';

/**
 * The pieces every effect's settings are built from, on a track (Effects.tsx), its EQ (EqPanel.tsx), the
 * song reverb and the whole mix.
 */

export const percent = (v: number) => `${Math.round(v * 100)}%`;

export function SubLabel({ children }: { children: string }) {
  const c = useColors();
  return <Text style={{ color: c.inkSoft, fontSize: size.small, fontWeight: weight.medium }}>{children}</Text>;
}

/** How strong an amount from 0 to 1 is, for compression, the de-esser and Glue. */
export function strength(v: number): string {
  return v < 0.34 ? 'Gentle' : v < 0.67 ? 'Medium' : 'Strong';
}

/** One effect: its switch, and its settings below while it's on. */
export function Effect({ title, on, onToggle, children }: { title: string; on: boolean; onToggle: (on: boolean) => void; children: React.ReactNode }) {
  const c = useColors();
  return (
    <View style={{ gap: space.md, paddingTop: space.sm, borderTopWidth: 1, borderTopColor: c.border }}>
      <Toggle title={title} on={on} onToggle={onToggle} strong />
      {on ? children : null}
    </View>
  );
}

export function Toggle({ title, on, onToggle, strong }: { title: string; on: boolean; onToggle: (on: boolean) => void; strong?: boolean }) {
  const c = useColors();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.md }}>
      <Text style={{ flex: 1, color: c.ink, fontSize: size.body, fontWeight: strong ? weight.semibold : weight.regular }}>{title}</Text>
      <Switch value={on} onValueChange={onToggle} accessibilityLabel={title} />
    </View>
  );
}

/** A slider that moves smoothly and saves once it's let go, with its value shown beside its label. */
export function Level({
  label,
  value,
  min = 0,
  max = 1,
  shown,
  onMove,
  onDone,
  disabled,
}: {
  label: string;
  value: number;
  /** Faded and not moved, for a value something else sets for now. */
  disabled?: boolean;
  min?: number;
  max?: number;
  shown: (v: number) => string;
  /** While the slider moves, for something shown beside it to follow. */
  onMove?: (v: number) => void;
  onDone: (v: number) => void;
}) {
  const c = useColors();
  const [v, setV] = useState(value);
  // Back to the saved value whenever it changes, and after each slide: what was saved may be the
  // slide rounded or snapped to the very value it had, and the slider shouldn't stay beside it.
  const [slides, setSlides] = useState(0);
  useEffect(() => setV(value), [value, slides]);
  return (
    <View style={{ gap: space.xs }}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
        <SubLabel>{label}</SubLabel>
        <Text style={{ color: c.ink, fontSize: size.small, ...tabular }}>{shown(v)}</Text>
      </View>
      <Slider
        label={label}
        value={v}
        min={min}
        max={max}
        onChange={(next) => {
          setV(next);
          onMove?.(next);
        }}
        onDone={(next) => {
          onDone(next);
          setSlides((n) => n + 1);
        }}
        disabled={disabled}
      />
    </View>
  );
}
