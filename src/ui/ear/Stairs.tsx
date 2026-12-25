import React, { useEffect, useMemo, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import Animated, { Easing, ReduceMotion, useAnimatedStyle, useReducedMotion, useSharedValue, withTiming } from 'react-native-reanimated';
import type { EarMode, Part, Scale } from '../../core/ear';
import { ballAt, bassOf, stairAt, stairsFor, wayHome, wayHomeTime, type Stair } from '../../core/earStairs';
import { NoTextScale } from '../AppFont';
import { Icon, pressPosition, tap } from '../kit';
import { dim, radius, size, space, stroke, useColors, weight } from '../theme';
import { fittingSize } from './fittingSize';
import { useNumberLook } from './numberLook';
import { BassStrip, SoundingRing, spoken } from './parts';

/** How a step shows once the answer is checked: the right one, the one picked wrong, or neither. */
export type StairMark = 'right' | 'wrong';

/** The staircase once the answer is checked: how the steps show, and a tap on one plays it, lighting it as it sounds. */
export interface Answered {
  marks: Record<string, StairMark>;
  onHear: (step: Stair) => void;
  lit: Part | null;
}

/**
 * The answers as a staircase (src/core/earStairs.ts), each step in its number's color. They're faint until there's
 * something to name (`ready`), bright while it's asked, and once it's checked (`answered`) only the right one stays bright,
 * with a check, and one picked wrong is outlined and crossed out. A tap is for the nearest step, since the bars are narrow:
 * it's the answer while the question is open, and plays that step afterward.
 */
export function Stairs({ mode, scale, choices, snug, onPick, ready, answered, children }: { mode: EarMode; scale: Scale; choices: readonly string[]; /** No empty space over the highest step (`stairsFor`). */ snug: boolean; onPick: (label: string) => void; ready: boolean; answered?: Answered; /** The ball that walks home (`HomeBall`), which needs the staircase's width. */ children?: (width: number) => React.ReactNode }) {
  const [width, setWidth] = useState(0);
  const stairs = useMemo(() => stairsFor(mode, scale, choices, width, snug), [mode, scale, choices, width, snug]);
  const live = ready && !answered;
  const press = (step: Stair) => {
    // Playing a step doesn't tap back, as no button that only plays something does.
    if (answered) return answered.onHear(step);
    tap();
    onPick(step.label);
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
              disabled={!live && !answered}
              onPress={(e) => {
                const at = pressPosition(e);
                const step = stairAt(stairs, at.x, at.y);
                if (step) press(step);
              }}
              style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 }}
            />
            {stairs.steps.map((s, i) => (
              <Step key={`${s.label}-${i}`} step={s} live={live} checked={!!answered} mark={answered?.marks[s.label]} lit={answered?.lit?.step.label === s.label && answered.lit.step.semitones === s.semitones} onPress={press} />
            ))}
            {children?.(width)}
          </>
        ) : null}
      </View>
    </NoTextScale>
  );
}

/** An inversion's strip on its tile. */
const STRIP = space.sm;

function Step({ step: s, live, checked, mark, lit, onPress }: { step: Stair; live: boolean; checked: boolean; mark?: StairMark; lit: boolean; onPress: (step: Stair) => void }) {
  const c = useColors();
  const look = useNumberLook()(s.label);
  const corner = s.floating ? radius.md : Math.min(radius.md, s.width / 2);
  if (!s.asked) {
    return (
      <View accessible={false} importantForAccessibility="no-hide-descendants" pointerEvents="none" style={{ position: 'absolute', left: s.x, top: s.y, width: s.width, height: s.height, borderRadius: corner, backgroundColor: c.fill, opacity: dim.disabled, alignItems: 'center', paddingTop: space.sm }}>
        <Label text={s.label} width={s.width} color={c.inkFaint} />
      </View>
    );
  }
  const filled = mark === 'right' || lit || (live && !look.flat);
  const outline = mark === 'wrong' ? c.ink : look.flat && (live || mark === 'right') ? look.line : null;
  const usable = live || checked;
  const ink = filled ? c.onTrack : usable ? c.ink : c.inkSoft;
  const name = `${s.semitones === 12 ? 'high ' : ''}${spoken(s.label)}`;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={mark === 'right' ? `${name}, the right answer` : mark === 'wrong' ? `${name}, your answer` : name}
      accessibilityHint={checked ? 'Plays it' : undefined}
      accessibilityState={{ disabled: !usable }}
      disabled={!usable}
      onPress={() => onPress(s)}
      style={({ pressed }) => ({ position: 'absolute', left: s.x, top: s.y, width: s.width, height: s.height, borderRadius: corner, backgroundColor: filled ? look.bright : look.pale, alignItems: 'center', justifyContent: s.floating ? 'center' : 'flex-start', paddingTop: s.floating ? 0 : space.sm, paddingBottom: bassOf(s.label) ? STRIP : 0, cursor: usable ? 'pointer' : 'auto', opacity: pressed ? dim.pressed : 1, transform: [{ scale: pressed ? dim.squeeze : 1 }] })}
    >
      {lit ? <SoundingRing color={look.bright} corner={corner} /> : null}
      <BassStrip label={s.label} height={STRIP} corner={corner} faint={!filled} />
      <Label text={s.label} width={s.width} color={ink} struck={mark === 'wrong'} />
      {mark === 'right' ? <Icon name="checkmark" color={ink} size={s.floating ? 10 : 14} fallback="✓" /> : null}
      {/* Over the contents rather than a border around them, so nothing in the step moves as it comes and goes. */}
      {outline && !(checked && mark === undefined) ? <View pointerEvents="none" style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, borderRadius: corner, borderWidth: stroke.ring, borderColor: outline }} /> : null}
    </Pressable>
  );
}

const SIZES = [size.clock, size.heading, size.body, size.caption, size.micro];

/** A step's number, as large as fits across it. */
function Label({ text, width, color, struck }: { text: string; width: number; color: string; struck?: boolean }) {
  const fontSize = fittingSize(text, width - space.xsm, SIZES);
  return (
    <Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.6} style={{ color, fontSize, fontWeight: weight.bold, textDecorationLine: struck ? 'line-through' : 'none' }}>
      {text}
    </Text>
  );
}

const BALL = 14;

/**
 * The ball on the note just asked. It sits on its step, and each time `walk` changes (the walk home has started to
 * sound) it hops from step to step down or up to 1, landing as each note does. It stays there until the next question.
 */
export function HomeBall({ scale, choices, label, width, walk }: { scale: Scale; choices: readonly string[]; label: string; width: number; /** Which time the walk home is sounding; null while it isn't. */ walk: number | null }) {
  const c = useColors();
  const still = useReducedMotion();
  const way = useMemo(() => wayHome(stairsFor('notes', scale, choices, width, false), label, scale), [scale, choices, label, width]);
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
    return { transform: [{ translateX: p.x - BALL / 2 }, { translateY: p.y - BALL - space.xxs }] };
  }, [way, still]);
  return <Animated.View pointerEvents="none" accessible={false} importantForAccessibility="no-hide-descendants" style={[{ position: 'absolute', top: 0, left: 0, width: BALL, height: BALL, borderRadius: BALL / 2, backgroundColor: c.ink }, style]} />;
}
