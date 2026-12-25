import React, { useEffect } from 'react';
import { Text, View } from 'react-native';
import Animated, { Easing, useAnimatedStyle, useSharedValue, withTiming, type SharedValue } from 'react-native-reanimated';
import { glowAt, jumpAt, lightAt, type Move } from '../../core/earCheer';
import { tileLines } from '../../core/earStairs';
import { dim, size, space, stroke, weight } from '../theme';
import { fittingSize } from './fittingSize';

/**
 * Seconds into a cheer (src/core/earCheer.ts), counted from each time `on` turns from nothing into something, up to
 * `seconds`, where everything is at rest. With Reduce Motion on it goes straight there.
 */
export function useCheerClock(on: unknown, seconds: number): SharedValue<number> {
  const clock = useSharedValue(0);
  useEffect(() => {
    // Back at the start between cheers: where a short one ended is partway through a longer one.
    clock.value = 0;
    if (!on) return;
    clock.value = withTiming(seconds, { duration: seconds * 1000, easing: Easing.linear });
    // Only a new cheer starts it over, not a new length.
  }, [on]);
  return clock;
}

const FILL = { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 } as const;
const STILL: Move = { delay: 0, rise: 0 };

/** How tall a tile's strip is (`Face.foot`). */
export const FOOT = space.sm;

/** A strip along the bottom of what it's in, which clips it to its corners. */
export function Foot({ color, height, faint }: { color: string; height: number; faint: boolean }) {
  return <View pointerEvents="none" style={{ position: 'absolute', left: 0, right: 0, bottom: 0, height, backgroundColor: color, opacity: faint ? dim.disabled : 1 }} />;
}

interface Face {
  back: string;
  /** What's written on it. */
  children: React.ReactNode;
  /** An edge over the block, which takes no room. */
  outline?: string | null;
  /** A strip along its bottom: the color of the note at the bottom of an inversion. */
  foot?: { color: string; faint: boolean } | null;
}

interface Shape {
  height: number;
  corner: number;
  /** A tile over the stairs, which hops, rather than a bar on the floor, which stretches up off it. */
  floating: boolean;
  clock: SharedValue<number>;
  move: Move;
}

function FaceView({ back, outline, foot, faint, children, height, corner, floating, clock, move }: Face & Shape & { faint?: boolean }) {
  const { delay, rise } = move;
  const block = useAnimatedStyle(() => {
    const up = jumpAt(clock.value - delay) * rise;
    return { transform: floating ? [{ translateY: -up }] : [{ scaleY: (height + up) / height }] };
  }, [delay, rise, floating, height]);
  // Moved with the top of the block rather than stretched with it.
  const words = useAnimatedStyle(() => ({ transform: [{ translateY: -jumpAt(clock.value - delay) * rise }] }), [delay, rise]);
  const opacity = faint ? dim.disabled : 1;
  return (
    <>
      <Animated.View style={[FILL, { transformOrigin: 'bottom', borderRadius: corner, backgroundColor: back, borderWidth: outline ? stroke.ring : 0, borderColor: outline ?? back, overflow: 'hidden', opacity }, block]}>
        {foot ? <Foot color={foot.color} height={FOOT} faint={foot.faint} /> : null}
      </Animated.View>
      <Animated.View style={[FILL, { alignItems: 'center', justifyContent: floating ? 'center' : 'flex-start', paddingTop: floating ? 0 : space.sm, paddingBottom: foot ? FOOT : 0, opacity }, words]}>{children}</Animated.View>
    </>
  );
}

/**
 * One block of a staircase, filling the box it's in: a color with its number on it. It makes its `move` as `clock` runs
 * (src/core/earCheer.ts), and `lit` is how it looks lit up: for a moment as the move starts, or from then on (`stays`).
 */
export function Block({ face, faint, lit, stays, move, ...shape }: Omit<Shape, 'move'> & { face: Face; /** One that isn't an answer now. */ faint?: boolean; lit?: Face | null; stays?: boolean; move?: Move | null }) {
  const { clock } = shape;
  const m = move ?? STILL;
  const glow = useAnimatedStyle(() => ({ opacity: stays ? lightAt(clock.value - m.delay) : glowAt(clock.value - m.delay) }), [stays, m.delay]);
  return (
    <View pointerEvents="none" style={FILL}>
      <FaceView {...face} {...shape} move={m} faint={faint} />
      {lit ? (
        <Animated.View style={[FILL, glow]}>
          <FaceView {...lit} {...shape} move={m} />
        </Animated.View>
      ) : null}
    </View>
  );
}

/** Sizes for a block's number, largest first, and for the two lines of a 7th or a sus chord: on a step, and on the answer's own tile (`big`). */
const SIZES = {
  step: { alone: [size.clock, size.heading, size.body, size.caption, size.micro], number: [size.body, size.caption], kind: size.micro },
  big: { alone: [size.display, size.title, size.clock], number: [size.title], kind: size.lead },
};

/** A block's number, as large as fits across it, with the kind of 7th or sus chord under it (`tileLines`). */
export function BlockLabel({ text, width, color, struck, big }: { text: string; width: number; color: string; struck?: boolean; big?: boolean }) {
  const { number, kind } = tileLines(text);
  const sizes = big ? SIZES.big : SIZES.step;
  const line = (words: string, fontSize: number, lineHeight?: number) => (
    <Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.6} style={{ color, fontSize, lineHeight, fontWeight: weight.bold, textDecorationLine: struck ? 'line-through' : 'none' }}>
      {words}
    </Text>
  );
  const across = width - space.xsm;
  if (!kind) return line(number, fittingSize(number, across, sizes.alone));
  const top = fittingSize(number, across, sizes.number);
  // Close together, so the check fits under them too.
  return (
    <View style={{ alignItems: 'center' }}>
      {line(number, top, top + space.xxs)}
      {line(kind, sizes.kind, sizes.kind + space.xxs)}
    </View>
  );
}
