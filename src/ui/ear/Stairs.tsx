import React, { useEffect, useMemo, useState } from 'react';
import { Pressable, View } from 'react-native';
import Animated, { Easing, ReduceMotion, useAnimatedStyle, useReducedMotion, useSharedValue, withTiming, type SharedValue } from 'react-native-reanimated';
import type { EarMode, Scale } from '../../core/ear';
import { jumpAt, movesTime, RISE, rippleOf, type Move } from '../../core/earCheer';
import { ballAt, stairAt, stairsFor, wayHome, wayHomeTime, type Stair } from '../../core/earStairs';
import { NoTextScale } from '../AppFont';
import { Icon, pressPosition, tap } from '../kit';
import { pop } from '../motion';
import { dim, radius, space, useColors } from '../theme';
import { Block, BlockLabel, useCheerClock } from './Block';
import { useNumberLook } from './numberLook';
import { spoken } from './parts';

/** How a step shows once the answer is checked: the right one, the one picked wrong, or neither. */
export type StairMark = 'right' | 'wrong';

/**
 * The answers as a staircase (src/core/earStairs.ts), each step in its number's color. They're faint until there's
 * something to name (`ready`), bright while it's asked, and once it's checked (`marks`) only the right one stays bright,
 * with a check, and one picked wrong is outlined and crossed out. A tap picks the nearest step, since the bars are narrow.
 * A right answer (`cheer`) jumps, and the jump runs out along the stairs, lighting each step as it passes (src/core/earCheer.ts).
 */
export function Stairs({ mode, scale, choices, onPick, ready, marks, cheer, children }: { mode: EarMode; scale: Scale; choices: readonly string[]; onPick: (label: string) => void; ready: boolean; marks?: Record<string, StairMark>; /** The answer just given, when it was right. */ cheer?: string; /** The ball that walks home (`HomeBall`), which needs the staircase's width, and its clock to ride the jump. */ children?: (width: number, clock: SharedValue<number>) => React.ReactNode }) {
  const [width, setWidth] = useState(0);
  const stairs = useMemo(() => stairsFor(mode, scale, choices, width), [mode, scale, choices, width]);
  const moves = useMemo(() => (cheer ? rippleOf(stairs, cheer) : null), [stairs, cheer]);
  const clock = useCheerClock(cheer, moves ? movesTime(moves) : 0);
  const live = ready && !marks;
  const pick = (label: string) => {
    tap();
    onPick(label);
  };
  // Laid out to fit its labels: the text size setting leaves it alone.
  return (
    <NoTextScale>
      <View onLayout={(e) => setWidth(e.nativeEvent.layout.width)} style={{ height: stairs.height, alignSelf: 'stretch' }}>
        {width > 0 ? (
          <>
            {/* A tap in a gap between two steps, or just over one. The steps themselves take the rest. */}
            <Pressable
              accessible={false}
              importantForAccessibility="no"
              tabIndex={-1}
              disabled={!live}
              onPress={(e) => {
                const at = pressPosition(e);
                const label = stairAt(stairs, at.x, at.y);
                if (label) pick(label);
              }}
              style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 }}
            />
            {stairs.steps.map((s, i) => (
              <Step key={`${s.label}-${i}`} step={s} live={live} checked={!!marks} mark={marks?.[s.label]} clock={clock} move={moves?.[i]} onPick={pick} />
            ))}
            {children?.(width, clock)}
          </>
        ) : null}
      </View>
    </NoTextScale>
  );
}

function Step({ step: s, live, checked, mark, clock, move, onPick }: { step: Stair; live: boolean; checked: boolean; mark?: StairMark; clock: SharedValue<number>; /** Its part in the ripple of a right answer. */ move?: Move; onPick: (label: string) => void }) {
  const c = useColors();
  const look = useNumberLook()(s.label);
  const shape = { height: s.height, corner: s.floating ? radius.md : Math.min(radius.md, s.width / 2), floating: s.floating, clock, move };
  const label = (color: string) => <BlockLabel text={s.label} width={s.width} color={color} struck={mark === 'wrong'} />;
  // The right one is as bright as it gets already.
  const lit = move && mark !== 'right' ? { back: look.bright, children: label(c.onTrack) } : null;
  if (!s.asked) {
    return (
      <View accessible={false} importantForAccessibility="no-hide-descendants" pointerEvents="none" style={{ position: 'absolute', left: s.x, top: s.y, width: s.width, height: s.height }}>
        <Block {...shape} faint face={{ back: c.fill, children: label(c.inkFaint) }} lit={lit} />
      </View>
    );
  }
  const filled = mark === 'right' || (live && !look.flat);
  const outline = mark === 'wrong' ? c.ink : look.flat && (live || mark === 'right') ? look.line : null;
  const ink = filled ? c.onTrack : live || mark === 'wrong' ? c.ink : c.inkSoft;
  const name = `${s.semitones === 12 ? 'high ' : ''}${spoken(s.label)}`;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={mark === 'right' ? `${name}, the right answer` : mark === 'wrong' ? `${name}, your answer` : name}
      accessibilityState={{ disabled: !live }}
      disabled={!live}
      onPress={() => onPick(s.label)}
      style={({ pressed }) => ({ position: 'absolute', left: s.x, top: s.y, width: s.width, height: s.height, cursor: live ? 'pointer' : 'auto', opacity: pressed ? dim.pressed : 1, transform: [{ scale: pressed ? dim.squeeze : 1 }] })}
    >
      <Block
        {...shape}
        face={{
          back: filled ? look.bright : look.pale,
          outline: checked && mark === undefined ? null : outline,
          children: (
            <>
              {label(ink)}
              {mark === 'right' ? (
                <Animated.View entering={move ? pop : undefined}>
                  <Icon name="checkmark" color={ink} size={s.floating ? 10 : 14} fallback="✓" />
                </Animated.View>
              ) : null}
            </>
          ),
        }}
        lit={lit}
      />
    </Pressable>
  );
}

export const BALL = 14;

/**
 * The ball on the note just asked. It sits on its step, and each time `walk` changes (the walk home has started to
 * sound) it hops from step to step down or up to 1, landing as each note does. It stays there until the next question.
 * It rides its step's jump when the answer was right.
 */
export function HomeBall({ scale, choices, label, width, walk, clock }: { scale: Scale; choices: readonly string[]; label: string; width: number; /** Which time the walk home is sounding; null while it isn't. */ walk: number | null; /** The staircase's (`Stairs`). */ clock: SharedValue<number> }) {
  const c = useColors();
  const still = useReducedMotion();
  const way = useMemo(() => wayHome(stairsFor('notes', scale, choices, width), label, scale), [scale, choices, label, width]);
  const at = useSharedValue(0);
  useEffect(() => {
    if (walk === null) return;
    const seconds = wayHomeTime(way);
    at.value = 0;
    // The ball is shown stepping rather than hopping with Reduce Motion on (`ballAt`), so its clock runs either way.
    at.value = withTiming(seconds, { duration: seconds * 1000, easing: Easing.linear, reduceMotion: ReduceMotion.Never });
    // Only a new walk starts it over, not a new width.
  }, [walk]);
  const style = useAnimatedStyle(() => {
    const p = ballAt(way, at.value, still);
    return { transform: [{ translateX: p.x - BALL / 2 }, { translateY: p.y - BALL - space.xxs - jumpAt(clock.value) * RISE }] };
  }, [way, still]);
  return <Animated.View pointerEvents="none" accessible={false} importantForAccessibility="no-hide-descendants" style={[{ position: 'absolute', top: 0, left: 0, width: BALL, height: BALL, borderRadius: BALL / 2, backgroundColor: c.ink }, style]} />;
}
