import React, { useEffect, useMemo, useRef } from 'react';
import { AccessibilityInfo, Animated, PanResponder, View } from 'react-native';

/** The drag, as a fraction of the grid's width, at which letting go turns the page; a flick faster than FLICK_SPEED (points a millisecond) turns it too. */
const TURN_FRACTION = 0.25;
const FLICK_SPEED = 0.5;
/** How far the grid follows the finger where there's no page to go to. */
const RESIST = 0.3;
const SLIDE_MS = 140;

type Direction = 'next' | 'previous';

/**
 * Turns the Drums grid's page with a sideways swipe. The contents follow the finger; letting go past a
 * quarter of the width (or with a flick) slides them out, calls `onSwipe`, and slides the new page in.
 * Where `canSwipe` says there's no page that way they ease back. A swipe is claimed only once it is
 * clearly more sideways than up or down, so the panel still scrolls and a tap or a touch and hold on a
 * step still works. Sideways isn't the way the panel scrolls, so the scroll view needn't be held
 * (`useScrollHold`).
 */
export function SwipePages({ canSwipe, onSwipe, children }: { canSwipe: (direction: Direction) => boolean; onSwipe: (direction: Direction) => void; children: React.ReactNode }) {
  const x = useRef(new Animated.Value(0)).current;
  const width = useRef(0);
  const latest = useRef({ canSwipe, onSwipe });
  latest.current = { canSwipe, onSwipe };
  const still = useRef(false);
  useEffect(() => {
    void AccessibilityInfo.isReduceMotionEnabled().then((on) => (still.current = on));
    const sub = AccessibilityInfo.addEventListener('reduceMotionChanged', (on) => (still.current = on));
    return () => sub.remove();
  }, []);

  const pan = useMemo(() => {
    const to = (value: number, done?: () => void) => Animated.timing(x, { toValue: value, duration: still.current ? 0 : SLIDE_MS, useNativeDriver: true }).start(done ? () => done() : undefined);
    return PanResponder.create({
      onMoveShouldSetPanResponderCapture: (_e, g) => Math.abs(g.dx) > 10 && Math.abs(g.dx) > Math.abs(g.dy) * 1.5,
      onPanResponderTerminationRequest: () => false,
      onPanResponderMove: (_e, g) => x.setValue(latest.current.canSwipe(g.dx < 0 ? 'next' : 'previous') ? g.dx : g.dx * RESIST),
      onPanResponderRelease: (_e, g) => {
        const direction: Direction = g.dx < 0 ? 'next' : 'previous';
        const turn = Math.abs(g.dx) > width.current * TURN_FRACTION || Math.abs(g.vx) > FLICK_SPEED;
        if (!turn || !latest.current.canSwipe(direction)) return to(0);
        const away = g.dx < 0 ? -width.current : width.current;
        to(away, () => {
          latest.current.onSwipe(direction);
          x.setValue(-away);
          to(0);
        });
      },
      onPanResponderTerminate: () => to(0),
    });
  }, [x]);

  return (
    <View {...pan.panHandlers} onLayout={(e) => (width.current = e.nativeEvent.layout.width)} style={{ overflow: 'hidden' }}>
      <Animated.View style={{ transform: [{ translateX: x }] }}>{children}</Animated.View>
    </View>
  );
}
