import React from 'react';
import { Pressable, Text, View } from 'react-native';
import { RECENT, TO_MOVE_ON, stepsOf, type EarMode, type EarProgress } from '../../core/ear';
import { numberOfStep } from '../../core/earStairs';
import { Body, Button, Icon, pressedRow } from '../kit';
import { radius, size, space, useColors, weight } from '../theme';
import { useNumberLook } from './numberLook';

/** The steps of notes or chords, the one being worked on marked; picking one starts it. */
export function StepsList({ mode, progress, onPick, onDone }: { mode: EarMode; progress: EarProgress; onPick: (step: number) => void; onDone: () => void }) {
  const c = useColors();
  const lookOf = useNumberLook();
  const now = progress.steps[mode].step;
  return (
    <View style={{ gap: space.md }}>
      <View style={{ borderRadius: radius.lg, borderWidth: 1, borderColor: c.border, backgroundColor: c.surface, overflow: 'hidden' }}>
        {stepsOf(mode).map((s, i) => (
          <Pressable
            key={s.title}
            accessibilityRole="button"
            accessibilityState={{ selected: i === now }}
            accessibilityLabel={`Step ${i + 1}: ${s.title}. ${s.detail}${i === now ? '. The step you are on' : i < now ? '. Done' : ''}`}
            onPress={() => {
              onPick(i);
            }}
            style={({ pressed }) => ({
              flexDirection: 'row',
              alignItems: 'center',
              gap: space.md,
              minHeight: 52,
              paddingHorizontal: space.lg,
              paddingVertical: space.sm,
              borderTopWidth: i === 0 ? 0 : 1,
              borderTopColor: c.border,
              backgroundColor: pressedRow(c, pressed),
            })}
          >
            {/* Filled in as far as the step being worked on, in the numbers' own colors; an eighth is 1 again, as it is in the scale. */}
            <View style={{ width: 34, height: 34, borderRadius: radius.sm, alignItems: 'center', justifyContent: 'center', backgroundColor: i <= now ? lookOf(numberOfStep(i)).bright : c.fill }}>
              <Text style={{ color: i <= now ? c.onTrack : c.inkSoft, fontSize: size.body, fontWeight: weight.bold }}>{i + 1}</Text>
            </View>
            <View style={{ flex: 1, gap: space.xxs }}>
              <Text style={{ color: c.ink, fontSize: size.body, fontWeight: weight.medium }}>{s.title}</Text>
              <Text style={{ color: c.inkSoft, fontSize: size.small }}>{s.detail}</Text>
            </View>
            {i === now ? (
              <View style={{ backgroundColor: c.accent, borderRadius: radius.pill, paddingHorizontal: space.sm, paddingVertical: space.xxs }}>
                <Text style={{ color: c.onAccent, fontSize: size.tiny, fontWeight: weight.semibold }}>Now</Text>
              </View>
            ) : i < now ? (
              <Icon name="checkmark" color={c.accent} size={18} fallback="✓" />
            ) : null}
          </Pressable>
        ))}
      </View>
      <Body soft style={{ fontSize: size.small }}>
        You move on after {TO_MOVE_ON} of {RECENT} right. You can pick any step yourself.
      </Body>
      <Button title="Done" kind="primary" onPress={onDone} />
    </View>
  );
}
