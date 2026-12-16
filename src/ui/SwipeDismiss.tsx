import React, { useMemo, useRef } from 'react';
import { Animated, PanResponder, useWindowDimensions } from 'react-native';
import { dismissalOf, startsSwipe } from '../core/swipeDismiss';
import { tap } from './kit';

/**
 * Lets a floating card (the undo toast) be swiped away: sideways either way, or down. Wraps the card
 * inside the absolutely placed view the toast already has, so the toast keeps its own placement.
 * `onDismiss` is the toast's own way of going away (the one its timer calls). A drag that doesn't go
 * far enough springs back, and the toast's timer carries on. Whether a drag dismisses is
 * `dismissalOf` (src/core/swipeDismiss.ts).
 */
export function SwipeDismiss({ onDismiss, children }: { onDismiss: () => void; children: React.ReactNode }) {
  const { width } = useWindowDimensions();
  const x = useRef(new Animated.Value(0)).current;
  const y = useRef(new Animated.Value(0)).current;
  const opacity = useRef(new Animated.Value(1)).current;
  // The responder is built once, so it reads the latest props through a ref.
  const latest = useRef({ onDismiss, width });
  latest.current = { onDismiss, width };

  const pan = useMemo(() => {
    const back = () => {
      Animated.parallel([
        Animated.spring(x, { toValue: 0, useNativeDriver: true, bounciness: 0, speed: 20 }),
        Animated.spring(y, { toValue: 0, useNativeDriver: true, bounciness: 0, speed: 20 }),
      ]).start();
    };
    const away = (toX: number, toY: number) => {
      tap();
      Animated.parallel([
        Animated.timing(x, { toValue: toX, duration: 160, useNativeDriver: true }),
        Animated.timing(y, { toValue: toY, duration: 160, useNativeDriver: true }),
        Animated.timing(opacity, { toValue: 0, duration: 160, useNativeDriver: true }),
      ]).start(() => latest.current.onDismiss());
    };
    return PanResponder.create({
      onMoveShouldSetPanResponder: (_e, g) => startsSwipe(g.dx, g.dy),
      onPanResponderTerminationRequest: () => false,
      onPanResponderMove: (_e, g) => {
        x.setValue(g.dx);
        // Down only: a card dragged up would slide into the content above it.
        y.setValue(Math.max(0, g.dy));
      },
      onPanResponderRelease: (_e, g) => {
        const direction = dismissalOf(g.dx, g.dy, g.vx, g.vy);
        if (direction === 'down') away(0, 120);
        else if (direction) away(direction === 'right' ? latest.current.width : -latest.current.width, 0);
        else back();
      },
      onPanResponderTerminate: back,
    });
  }, [x, y, opacity]);

  return (
    <Animated.View {...pan.panHandlers} style={{ width: '100%', alignItems: 'center', opacity, transform: [{ translateX: x }, { translateY: y }] }}>
      {children}
    </Animated.View>
  );
}
