import * as Haptics from 'expo-haptics';
import { useMemo, useRef } from 'react';
import { Platform, type GestureResponderEvent } from 'react-native';
import { createTapState, touchCancel, touchEnd, touchMove, touchStart, type Touch } from '../core/tapGesture';

/** What a tap can do: each only where there is something to undo or redo. */
export interface TapOffer {
  canUndo: boolean;
  canRedo: boolean;
  onUndo: () => void;
  onRedo: () => void;
}

const tick = () => {
  if (Platform.OS === 'ios') void Haptics.selectionAsync();
};

const touchesOf = (e: GestureResponderEvent): Touch[] => e.nativeEvent.touches.map((t) => ({ id: t.identifier, x: t.pageX, y: t.pageY }));

/**
 * "Tap to undo" for the song screen: the touch props to spread on the screen's outer View. A two-finger tap undoes
 * the song's last change and a three-finger tap redoes the one undone (src/core/tapGesture.ts decides what a tap is).
 * It doesn't ask first, as a shake does, because a phone is shaken by accident and two fingers are not, and the
 * toast it brings up (UndoToast) reverses it. `enabled` is false while recording or saving.
 */
export function useTapToUndo(enabled: boolean, offer: TapOffer) {
  const state = useRef(createTapState());
  const latest = useRef({ enabled, offer });
  latest.current = { enabled, offer };
  return useMemo(
    () => ({
      onTouchStart: (e: GestureResponderEvent) => touchStart(state.current, touchesOf(e), Date.now()),
      onTouchMove: (e: GestureResponderEvent) => touchMove(state.current, touchesOf(e)),
      onTouchEnd: (e: GestureResponderEvent) => {
        const kind = touchEnd(state.current, touchesOf(e), Date.now());
        const { enabled: on, offer: o } = latest.current;
        if (!kind || !on) return;
        if (kind === 'undo' && o.canUndo) {
          tick();
          o.onUndo();
        } else if (kind === 'redo' && o.canRedo) {
          tick();
          o.onRedo();
        }
      },
      onTouchCancel: () => touchCancel(state.current),
    }),
    [],
  );
}
