import React, { useEffect, useState } from 'react';
import { Pressable, View, type AccessibilityProps } from 'react-native';
import Animated from 'react-native-reanimated';
import { rise, sink } from './motion';
import { SwipeDismiss } from './SwipeDismiss';
import { dim, radius, shadow, space, useColors } from './theme';

/** How far above the safe area a toast on the song screen sits, to clear the transport: the bar under the tabs on a phone (`split` is a roomy window, whose status bar is shorter). */
export function songToastLift(split: boolean): number {
  return split ? 56 : 176;
}

/**
 * Whether a toast keyed by `n` is still up: shown each time `n` changes, for `ms`, so a second undo or copy
 * straight after the first restarts the time. `hide` takes it down early (its X, a swipe).
 */
export function useShownFor(n: number | undefined, ms: number): [boolean, () => void] {
  const [shown, setShown] = useState(false);
  useEffect(() => {
    if (n === undefined) return;
    setShown(true);
    const t = setTimeout(() => setShown(false), ms);
    return () => clearTimeout(t);
  }, [n, ms]);
  return [shown, () => setShown(false)];
}

/**
 * A message floating over the bottom of the screen (an undo, a copy, work running in the background), drawn the
 * same for each: a raised card that rises into place and sinks away. `bottom` is how far above the screen's bottom
 * it sits and `left` keeps it clear of a sidebar. With `onDismiss` it can be swiped away; with `onPress` the whole
 * card is a button. With neither, touches pass through it to what's underneath.
 */
export function Toast({
  bottom,
  left = 0,
  maxWidth = 520,
  fit,
  onPress,
  onDismiss,
  accessibilityLabel,
  accessibilityHint,
  children,
}: {
  bottom: number;
  left?: number;
  maxWidth?: number;
  /** As wide as its words ("3 clips copied"), not the width of the screen up to `maxWidth`. */
  fit?: boolean;
  onPress?: () => void;
  onDismiss?: () => void;
  accessibilityLabel?: AccessibilityProps['accessibilityLabel'];
  accessibilityHint?: AccessibilityProps['accessibilityHint'];
  children: React.ReactNode;
}) {
  const c = useColors();
  const card = { flexDirection: 'row' as const, alignItems: 'center' as const, gap: space.md, maxWidth, paddingVertical: space.sm, paddingLeft: space.lg, paddingRight: fit ? space.lg : space.sm, width: fit ? undefined : ('100%' as const), minHeight: 44, borderRadius: radius.lg, backgroundColor: c.raised, overflow: 'hidden' as const, ...shadow.float };
  const body = onPress ? (
    <Pressable accessibilityRole="button" accessibilityLabel={accessibilityLabel} accessibilityHint={accessibilityHint} onPress={onPress} style={({ pressed }) => [card, { cursor: 'pointer' }, pressed ? { opacity: dim.pressed } : null]}>
      {children}
    </Pressable>
  ) : (
    <View accessibilityLiveRegion="polite" style={card}>
      {children}
    </View>
  );
  return (
    <View pointerEvents={onPress || onDismiss ? 'box-none' : 'none'} style={{ position: 'absolute', left: left + space.lg, right: space.lg, bottom, alignItems: 'center' }}>
      <Animated.View entering={rise} exiting={sink} style={{ width: fit ? undefined : '100%', maxWidth, alignItems: 'center' }}>
        {onDismiss ? <SwipeDismiss onDismiss={onDismiss}>{body}</SwipeDismiss> : body}
      </Animated.View>
    </View>
  );
}
