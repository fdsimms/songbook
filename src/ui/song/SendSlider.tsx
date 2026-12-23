import React, { useMemo, useRef, useState } from 'react';
import { PanResponder, View } from 'react-native';
import { sendFromTypedPercent } from '../../core/typedValue';
import { radius, useColors } from '../theme';
import { useScrollHold } from './ScrollHold';

/** The slider's height as drawn. The bar inside is 4 high, and a touch a little above or below it counts too (`hitSlop`). */
const SEND_SLIDER_H = 10;

/**
 * A track's send to the song reverb or song echo as a short bar on its mixer strip (Mixer.tsx). A tap sets
 * it where the finger lands and a drag follows the finger, 0% at the left end and 100% at the right. It
 * is saved when the finger lifts, and `onLive` reports it on the way so the strip's readout can follow.
 * While a line over the song sets it (`follows`), the line wins and the bar waits.
 *
 * It holds the mixer's sideways scroll and the page while a finger is on it (ScrollHold.tsx), so neither
 * takes the drag over.
 */
export function SendSlider({
  label,
  amount,
  color,
  follows,
  accessibilityValue,
  onLive,
  onDone,
}: {
  label: string;
  /** The send as saved, 0 to 1. */
  amount: number;
  color: string;
  follows: boolean;
  /** What a screen reader says for it, when that is more than the percent. */
  accessibilityValue: string;
  /** The amount under the finger while it is down, and back to the saved one when it lifts or is taken away. */
  onLive: (amount: number) => void;
  onDone: (amount: number) => void;
}) {
  const c = useColors();
  const holdDown = useScrollHold('down');
  const holdAcross = useScrollHold('across');
  const [w, setW] = useState(1);
  const [dragging, setDragging] = useState(false);
  const latest = useRef({ w, amount, follows, onLive, onDone });
  latest.current = { w, amount, follows, onLive, onDone };
  const start = useRef(0);
  const responder = useMemo(() => {
    const hold = (held: boolean) => {
      holdDown(held);
      holdAcross(held);
    };
    const at = (fraction: number) => sendFromTypedPercent(fraction * 100);
    return PanResponder.create({
      onStartShouldSetPanResponder: () => !latest.current.follows,
      onMoveShouldSetPanResponder: () => !latest.current.follows,
      onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: (e) => {
        hold(true);
        setDragging(true);
        start.current = e.nativeEvent.locationX / latest.current.w;
        latest.current.onLive(at(start.current));
      },
      onPanResponderMove: (_e, g) => latest.current.onLive(at(start.current + g.dx / latest.current.w)),
      onPanResponderRelease: (_e, g) => {
        hold(false);
        setDragging(false);
        latest.current.onDone(at(start.current + g.dx / latest.current.w));
      },
      onPanResponderTerminate: () => {
        hold(false);
        setDragging(false);
        latest.current.onLive(latest.current.amount);
      },
    });
  }, [holdDown, holdAcross]);
  return (
    <View
      accessible
      accessibilityRole="adjustable"
      accessibilityLabel={label}
      accessibilityValue={{ text: accessibilityValue }}
      accessibilityActions={follows ? [] : [{ name: 'increment' }, { name: 'decrement' }]}
      onAccessibilityAction={(e) => {
        if (follows) return;
        const next = sendFromTypedPercent(amount * 100 + (e.nativeEvent.actionName === 'increment' ? 5 : -5));
        onLive(next);
        onDone(next);
      }}
      onLayout={(e) => setW(Math.max(1, e.nativeEvent.layout.width))}
      hitSlop={{ top: 4, bottom: 6 }}
      style={{ height: SEND_SLIDER_H, justifyContent: 'center' }}
      {...responder.panHandlers}
    >
      <View pointerEvents="none" style={{ height: 4, borderRadius: radius.pill, backgroundColor: c.fill, overflow: 'hidden' }}>
        <View style={{ height: 4, width: `${Math.round(amount * 100)}%`, backgroundColor: color }} />
      </View>
      {/* A dot at the end of the bar while it is touched, so the finger doesn't hide where it is. */}
      {dragging ? <View pointerEvents="none" style={{ position: 'absolute', left: Math.min(w - 5, Math.max(-5, amount * w - 5)), width: 10, height: 10, borderRadius: radius.pill, backgroundColor: c.ink }} /> : null}
    </View>
  );
}
