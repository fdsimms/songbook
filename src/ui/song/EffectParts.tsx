import React, { createContext, useContext, useEffect, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import Animated from 'react-native-reanimated';
import { appear } from '../motion';
import type { TermId } from '../../core/termHelp';
import { clampTyped } from '../../core/typedValue';
import { Icon, Label, pressDim, Slider, Switch } from '../kit';
import { MARK_SIZE, useNoteHelp, useTermHelp } from '../TermHelp';
import { TypedValue } from '../TypedValue';
import { radius, size, space, tabular, useColors, weight } from '../theme';
import { useBlockColor } from './TrackAccent';

/**
 * The pieces every effect's settings are built from, on a track (Effects.tsx), its EQ (EqPanel.tsx), the
 * song reverb and the whole mix.
 */

export const percent = (v: number) => `${Math.round(v * 100)}%`;

/**
 * How a `Level`'s number is typed: `unit` follows the field, `initial` is the slider's value as the field
 * starts, and `toValue` is what was typed as the slider's value (`Level` holds it to the slider's ends).
 */
export interface Typing {
  unit: string;
  initial: (v: number) => string;
  toValue: (typed: number) => number;
  hint?: string;
  example?: string;
}
/** A 0 to 1 slider shown as a percent. */
export const typedPercent: Typing = { unit: '%', initial: (v) => String(Math.round(v * 100)), toValue: (n) => n / 100 };
/** A slider that is already in dB. */
export const typedDb: Typing = { unit: 'dB', initial: (v) => String(Math.round(v * 10) / 10), toValue: (n) => n };
/** A slider in seconds, shown to a tenth. */
export const typedSeconds: Typing = { unit: 's', initial: (v) => String(Math.round(v * 10) / 10), toValue: (n) => n, example: '2.4' };
/** A slider in seconds that is shown in milliseconds. */
export const typedMs: Typing = { unit: 'ms', initial: (v) => String(Math.round(v * 1000)), toValue: (n) => n / 1000, example: '20' };

export function SubLabel({ children }: { children: string }) {
  return <Label>{children}</Label>;
}

/**
 * A label with a mark that opens what the option picked below it does (`text`, which follows the pick).
 * Wraps the label a screen already uses, so a row keeps its own look.
 */
export function HelpLabel({ name, text, children }: { name: string; text?: string; children: React.ReactNode }) {
  const note = useNoteHelp(name, text);
  return (
    <View style={{ gap: space.xs }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.xs, minHeight: MARK_SIZE }}>
        {children}
        {note.button}
      </View>
      {note.panel}
    </View>
  );
}

export { strengthReadout } from '../../core/effects';

/**
 * How an effect sits in a track's list of effects (EffectStrip.tsx): one line saying what it's set to
 * until it's opened, its place in the order, and the handle it's dragged by to move it. Without
 * one, an effect is a switch with its settings under it while it's on (the whole mix, the song reverb, the song echo).
 */
export interface EffectRow {
  summary: string;
  open: boolean;
  onOpen: (open: boolean) => void;
  /** In the numbered list of effects: a badge with its place in the order while it's on, an empty one while it's off. */
  ordered?: boolean;
  /** Its place in the order the effects play in, while it's on. */
  number?: number;
  /** The handle the row is dragged by, beside its switch. */
  grip?: React.ReactNode;
}

const EffectRowContext = createContext<EffectRow | null>(null);

/** Puts the effect rendered inside it in a list, as `row` says. */
export function InEffectList({ row, children }: { row: EffectRow; children: React.ReactNode }) {
  return <EffectRowContext.Provider value={row}>{children}</EffectRowContext.Provider>;
}

/** One effect: its switch, and its settings below while it's on; in a track's list, one line that opens to them. */
export function Effect({ title, help, on, onToggle, children }: { title: string; /** Marks the title as having an explanation (src/core/termHelp.ts). */ help?: TermId; on: boolean; onToggle: (on: boolean) => void; children: React.ReactNode }) {
  const c = useColors();
  const row = useContext(EffectRowContext);
  if (row)
    return (
      <View style={{ gap: space.md }}>
        <ListRow title={title} help={help} on={on} onToggle={onToggle} row={row} />
        {row.open && on ? <View style={{ gap: space.md, paddingBottom: space.sm }}>{children}</View> : null}
      </View>
    );
  return (
    <View style={{ gap: space.md, paddingTop: space.sm, borderTopWidth: 1, borderTopColor: c.border }}>
      <Toggle title={title} help={help} on={on} onToggle={onToggle} strong />
      {on ? children : null}
    </View>
  );
}

/**
 * An effect's line in a track's list: its number in the order, its name and what it's set to, which
 * opens it, and its switch, on a block: in the track's color while it's on (`TrackAccent`), gray while it's off, so what
 * changes the sound is seen without reading. A plugin's card (Plugins.tsx) uses the same line.
 */
export function ListRow({ title, help, on, onToggle, row, detail }: { title: string; help?: TermId; on: boolean; onToggle: (on: boolean) => void; row: EffectRow; /** A second line under the name that stays while it's open (a plugin's maker). */ detail?: string }) {
  const c = useColors();
  const block = useBlockColor();
  const lit = on && block !== null;
  const ink = lit ? c.onTrack : on ? c.ink : c.inkSoft;
  const soft = lit ? c.onTrack : c.inkSoft;
  const note = useTermHelp(help, null, lit ? c.onTrack : undefined);
  return (
    <View style={{ gap: space.sm }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', borderRadius: radius.md, backgroundColor: lit ? block : c.fill, paddingLeft: space.md, paddingRight: space.smd, paddingVertical: space.xsm }}>
        {/* The space up to the switch is part of the button: a thumb aimed at the chevron often lands just right of it. */}
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={row.number ? `${title}, number ${row.number}` : title}
          accessibilityHint={row.open ? undefined : row.summary}
          accessibilityState={{ expanded: row.open }}
          onPress={() => row.onOpen(!row.open)}
          style={pressDim({ flex: 1, alignSelf: 'stretch', flexDirection: 'row', alignItems: 'center', gap: space.smd, minHeight: 44 })}
        >
          {row.ordered ? <View
            style={{
              width: 24,
              height: 24,
              borderRadius: radius.pill,
              backgroundColor: row.number ? (lit ? c.onTrack : c.raised) : 'transparent',
              borderWidth: row.number ? 0 : 1,
              borderColor: c.controlEdge,
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            {row.number ? <Text style={{ color: lit ? block : c.inkSoft, fontSize: size.caption, fontWeight: weight.semibold, ...tabular }}>{row.number}</Text> : null}
          </View> : null}
          <View style={{ flex: 1, gap: space.xxs }}>
            <Text style={{ color: ink, fontSize: size.body, fontWeight: weight.semibold }}>{title}</Text>
            {detail ? <Text style={{ color: soft, fontSize: size.caption }}>{detail}</Text> : null}
            {row.open ? null : (
              <Text style={{ color: soft, fontSize: size.small }} numberOfLines={2}>
                {row.summary}
              </Text>
            )}
          </View>
          <View style={{ width: 44, alignSelf: 'stretch', alignItems: 'center', justifyContent: 'center' }}>
            <Icon name={row.open ? 'chevron.up' : 'chevron.down'} color={lit ? c.onTrack : c.inkFaint} size={13} fallback={row.open ? '▴' : '▾'} />
          </View>
        </Pressable>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.smd }}>
          {row.open ? note.button : null}
          {row.grip}
          <Switch onBlock={lit} value={on} onValueChange={onToggle} accessibilityLabel={title} />
        </View>
      </View>
      {row.open ? note.panel : null}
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
        style={pressDim({ flexDirection: 'row', alignItems: 'center', gap: space.md, minHeight: 44 })}
      >
        <View style={{ flex: 1, gap: space.xxs }}>
          <Text style={{ color: plain ? c.inkSoft : c.ink, fontSize: plain ? size.small : size.body, fontWeight: plain ? weight.medium : weight.semibold }}>{title}</Text>
          {open ? null : <Text style={{ color: c.inkSoft, fontSize: size.small }}>{summary}</Text>}
        </View>
        <Icon name={open ? 'chevron.up' : 'chevron.down'} color={c.inkSoft} size={16} fallback={open ? '▴' : '▾'} />
      </Pressable>
      {open ? <Animated.View entering={appear} style={{ gap: space.md }}>{children}</Animated.View> : null}
    </View>
  );
}

export function Toggle({ title, help, on, onToggle, strong }: { title: string; /** Marks the title as having an explanation (src/core/termHelp.ts). */ help?: TermId; on: boolean; onToggle: (on: boolean) => void; strong?: boolean }) {
  const c = useColors();
  const note = useTermHelp(help);
  return (
    <View style={{ gap: space.sm }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.md }}>
        <View style={{ flex: 1, gap: space.xxs }}>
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
  typed,
}: {
  label: string;
  value: number;
  /** Makes the number tappable to type it instead (src/ui/TypedValue.tsx); the slider stays for dragging. */
  typed?: Typing;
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
        {typed ? (
          <TypedValue
            label={label}
            unit={typed.unit}
            shown={shown(v)}
            initial={typed.initial(v)}
            hint={typed.hint}
            example={typed.example}
            disabled={disabled}
            onCommit={(n) => {
              const next = clampTyped(typed.toValue(n), min, max);
              setV(next);
              onMove?.(next);
              onDone(next);
              setSlides((k) => k + 1);
            }}
          />
        ) : (
          <Text style={{ color: c.ink, fontSize: size.small, ...tabular }}>{shown(v)}</Text>
        )}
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
