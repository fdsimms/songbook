import React from 'react';
import { Pressable, Text, View } from 'react-native';
import { recentScore, RECENT, stepsOf, TO_MOVE_ON, type EarMode, type EarProgress } from '../../core/ear';
import { Icon, Label, tap, pressedRow } from '../kit';
import { NoTextScale } from '../AppFont';
import { dim, radius, size, space, useColors, weight } from '../theme';

/** A step or chord number as it's read aloud: "b3" is "flat 3", "6m" is "6 minor". */
export function spoken(label: string): string {
  return label.replace(/^b/, 'flat ').replace(/dim$/, ' diminished').replace(/m$/, ' minor');
}

/** The big round button that plays the question. */
export function PlayButton({ onPress, label, diameter = 88 }: { onPress: () => void; label: string; diameter?: number }) {
  const c = useColors();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={() => {
        onPress();
      }}
      style={({ pressed }) => ({ width: diameter, height: diameter, borderRadius: diameter / 2, backgroundColor: c.accent, alignItems: 'center', justifyContent: 'center', opacity: pressed ? dim.pressed : 1 })}
    >
      <Icon name="play.fill" color={c.onAccent} size={diameter * 0.38} fallback="▶" />
    </Pressable>
  );
}

/** How a pad button shows once the answer is checked: the right one, the one picked wrong, or neither. */
export type PadMark = 'right' | 'wrong' | 'none';

/** Answer buttons in rows of `columns`, all the same width. */
export function Pad({ choices, columns, onPick, marks, disabled, big }: { choices: readonly string[]; columns: number; onPick: (label: string) => void; marks?: Record<string, PadMark>; disabled?: boolean; big?: boolean }) {
  const c = useColors();
  const rows: string[][] = [];
  for (let i = 0; i < choices.length; i += columns) rows.push(choices.slice(i, i + columns));
  // The pads are a fixed height, laid out to fit their labels: the text size setting leaves them alone.
  return (
    <NoTextScale>
      <View style={{ gap: space.sm }}>
        {rows.map((row, r) => (
          <View key={r} style={{ flexDirection: 'row', gap: space.sm }}>
            {row.map((label) => {
              const mark = marks?.[label] ?? 'none';
              const checked = !!marks;
              return (
                <Pressable
                  key={label}
                  accessibilityRole="button"
                  accessibilityLabel={mark === 'right' ? `${spoken(label)}, the right answer` : mark === 'wrong' ? `${spoken(label)}, your answer` : spoken(label)}
                  disabled={disabled}
                  onPress={() => {
                    tap();
                    onPick(label);
                  }}
                  style={({ pressed }) => ({
                    flex: 1,
                    height: big ? 56 : 48,
                    borderRadius: radius.md,
                    alignItems: 'center',
                    justifyContent: 'center',
                    backgroundColor: mark === 'right' ? c.accent : c.surface,
                    borderWidth: mark === 'wrong' ? 2 : 1,
                    borderColor: mark === 'wrong' ? c.inkFaint : c.border,
                    opacity: disabled && !checked ? 0.4 : pressed ? dim.pressed : 1,
                  })}
                >
                  <Text style={{ color: mark === 'right' ? c.onAccent : checked && mark === 'none' ? c.inkFaint : c.ink, fontSize: big ? size.clock : size.heading, fontWeight: weight.semibold }}>{label}</Text>
                </Pressable>
              );
            })}
            {Array.from({ length: columns - row.length }, (_, i) => (
              <View key={`gap${i}`} style={{ flex: 1 }} />
            ))}
          </View>
        ))}
      </View>
    </NoTextScale>
  );
}

/** One place in a run of answers: empty, the next to fill, filled, or checked right or wrong (with the right one shown). */
export type Slot = { kind: 'empty' } | { kind: 'next' } | { kind: 'filled'; label: string } | { kind: 'right'; label: string } | { kind: 'wrong'; label: string; picked: string };

export function Slots({ slots }: { slots: Slot[] }) {
  const c = useColors();
  return (
    <View style={{ flexDirection: 'row', gap: space.sm, alignSelf: 'stretch' }}>
      {slots.map((s, i) => {
        const right = s.kind === 'right';
        const next = s.kind === 'next';
        const label =
          s.kind === 'wrong' ? `${i + 1}: it was ${spoken(s.label)}. You picked ${spoken(s.picked)}.` : 'label' in s ? `${i + 1}: ${spoken(s.label)}${right ? ', right' : ''}` : next ? `${i + 1}: next to fill in` : `${i + 1}: empty`;
        return (
          <View
            key={i}
            accessible
            accessibilityLabel={label}
            style={{
              flex: 1,
              height: 52,
              borderRadius: radius.md,
              alignItems: 'center',
              justifyContent: 'center',
              backgroundColor: right || next ? c.accentSoft : c.fill,
              borderWidth: next ? 2 : 0,
              borderColor: c.accent,
            }}
          >
            {'label' in s ? <Text style={{ color: right ? c.accent : c.ink, fontSize: size.heading, fontWeight: weight.semibold }}>{s.label}</Text> : null}
            {s.kind === 'wrong' ? <Text style={{ color: c.inkSoft, fontSize: size.tiny, textDecorationLine: 'line-through' }}>{s.picked}</Text> : null}
          </View>
        );
      })}
    </View>
  );
}

/** Which step this is and how the latest answers went; opens the list of steps. */
export function StepCard({ mode, progress, step, onPress }: { mode: EarMode; progress: EarProgress; step: number; onPress: () => void }) {
  const c = useColors();
  const steps = stepsOf(mode);
  const score = recentScore(progress, mode, step);
  const last = step === steps.length - 1;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityHint="Shows the steps"
      onPress={() => {
        onPress();
      }}
      style={({ pressed }) => ({ backgroundColor: pressedRow(c, pressed, c.surface), borderRadius: radius.lg, borderWidth: 1, borderColor: c.border, padding: space.md, gap: space.xsm })}
    >
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline' }}>
        <Label style={{ fontSize: size.tiny }}>
          Step {step + 1} of {steps.length}
        </Label>
        <Text style={{ color: c.accent, fontSize: size.small, fontWeight: weight.semibold }}>Steps</Text>
      </View>
      <Text style={{ color: c.ink, fontSize: size.body, fontWeight: weight.semibold }}>{steps[step].title}</Text>
      {score.asked > 0 ? (
        <>
          <Text style={{ color: c.inkSoft, fontSize: size.small }}>
            {score.asked < RECENT ? `${score.right} of ${score.asked} right so far` : `${score.right} of your last ${score.asked} right`}
          </Text>
          <View style={{ height: 6, borderRadius: radius.pill, backgroundColor: c.fill, overflow: 'hidden' }}>
            <View style={{ width: `${(score.right / score.asked) * 100}%`, height: '100%', backgroundColor: c.accent }} />
          </View>
        </>
      ) : null}
      <Text style={{ color: c.inkFaint, fontSize: size.tiny }}>{last ? 'This is the last step.' : `${TO_MOVE_ON} of ${RECENT} right moves you to the next step.`}</Text>
    </Pressable>
  );
}
