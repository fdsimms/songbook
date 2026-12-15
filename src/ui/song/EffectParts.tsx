import React, { useEffect, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import type { TermId } from '../../core/termHelp';
import { Icon, Slider, Switch } from '../kit';
import { useNoteHelp, useTermHelp } from '../TermHelp';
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

/**
 * A label with a mark that opens what the option picked below it does (`text`, which follows the pick).
 * Wraps the label a screen already uses, so a row keeps its own look.
 */
export function HelpLabel({ name, text, children }: { name: string; text?: string; children: React.ReactNode }) {
  const note = useNoteHelp(name, text);
  return (
    <View style={{ gap: space.xs }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.xs }}>
        {children}
        {note.button}
      </View>
      {note.panel}
    </View>
  );
}

/** How strong an amount from 0 to 1 is, for compression, the de-esser and Glue. */
export function strength(v: number): string {
  return v < 0.34 ? 'Gentle' : v < 0.67 ? 'Medium' : 'Strong';
}

/** One effect: its switch, and its settings below while it's on. */
export function Effect({ title, help, on, onToggle, children }: { title: string; /** Marks the title as having an explanation (src/core/termHelp.ts). */ help?: TermId; on: boolean; onToggle: (on: boolean) => void; children: React.ReactNode }) {
  const c = useColors();
  return (
    <View style={{ gap: space.md, paddingTop: space.sm, borderTopWidth: 1, borderTopColor: c.border }}>
      <Toggle title={title} help={help} on={on} onToggle={onToggle} strong />
      {on ? children : null}
    </View>
  );
}

/**
 * A row that opens to show controls used less often. While it's shut, `summary` says what's inside,
 * and what's switched on in there, so nothing that changes the sound is out of sight.
 */
export function Fold({ title, summary, open, onOpen, plain, children }: { title: string; summary: string; open: boolean; onOpen: (open: boolean) => void; plain?: boolean; children: React.ReactNode }) {
  const c = useColors();
  return (
    <View style={{ gap: space.md, paddingTop: plain ? 0 : space.sm, borderTopWidth: plain ? 0 : 1, borderTopColor: c.border }}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={title}
        accessibilityHint={summary}
        accessibilityState={{ expanded: open }}
        onPress={() => onOpen(!open)}
        style={{ flexDirection: 'row', alignItems: 'center', gap: space.md, minHeight: 44 }}
      >
        <View style={{ flex: 1, gap: 2 }}>
          <Text style={{ color: plain ? c.inkSoft : c.ink, fontSize: plain ? size.small : size.body, fontWeight: plain ? weight.medium : weight.semibold }}>{title}</Text>
          {open ? null : <Text style={{ color: c.inkSoft, fontSize: size.small }}>{summary}</Text>}
        </View>
        <Icon name={open ? 'chevron.up' : 'chevron.down'} color={c.inkSoft} size={16} fallback={open ? '▴' : '▾'} />
      </Pressable>
      {open ? children : null}
    </View>
  );
}

export function Toggle({ title, help, on, onToggle, strong }: { title: string; /** Marks the title as having an explanation (src/core/termHelp.ts). */ help?: TermId; on: boolean; onToggle: (on: boolean) => void; strong?: boolean }) {
  const c = useColors();
  const note = useTermHelp(help);
  return (
    <View style={{ gap: space.sm }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.md }}>
        <View style={{ flex: 1, gap: 2 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.xs }}>
            <Text style={{ color: c.ink, fontSize: size.body, fontWeight: strong ? weight.semibold : weight.regular }}>{title}</Text>
            {note.button}
          </View>
        </View>
        <Switch value={on} onValueChange={onToggle} accessibilityLabel={title} />
      </View>
      {note.panel}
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
  resetTo,
}: {
  label: string;
  value: number;
  /** Faded and not moved, for a value something else sets for now. */
  disabled?: boolean;
  /** Where two quick taps put it back to: what the effect starts at. */
  resetTo?: number;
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
        resetTo={resetTo}
      />
    </View>
  );
}

/** A slider with a stop for each of `names`, that moves smoothly and settles on the nearest stop when let go: pitch correction's Strength, Speed and Amount, and a note's Drift and Vibrato. */
export function StepLevel({ label, names, value, low, high, resetTo, onPick }: { label: string; names: string[]; value: number; low: string; high: string; /** The stop two quick taps go back to. */ resetTo: number; onPick: (v: number) => void }) {
  const c = useColors();
  const [v, setV] = useState(value);
  useEffect(() => setV(value), [value]);
  const top = names.length - 1;
  const at = Math.min(top, Math.max(0, Math.round(v)));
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
        max={top}
        resetTo={resetTo}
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
