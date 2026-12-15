import { useEffect, useRef } from 'react';
import { Alert, AppState, Platform, type AlertButton, type AppStateStatus } from 'react-native';
import * as Haptics from 'expo-haptics';
import { Accelerometer } from 'expo-sensors';
import { armShakeState, createShakeState, feedShakeSample, SHAKE_UPDATE_INTERVAL_MS } from '../core/shake';

/**
 * What a shake offers: the next undo and the next redo of the open song (useSong's `next`), each with
 * the words for what it would do, or null where there is none. `onUndo` and `onRedo` are the song
 * screen's own, so a shake and the header's buttons go through the same history.
 */
export interface ShakeOffer {
  undo: string | null;
  redo: string | null;
  onUndo: () => void;
  onRedo: () => void;
}

/**
 * "Shake to undo" for the song screen: shaking the phone asks whether to undo the song's last change
 * (or redo the one undone), and does it on a tap. It asks, rather than undoing outright, because a
 * phone gets shaken for other reasons (a guitar strapped on, a bag).
 *
 * `enabled` turns the sensor off, not just its answer: the accelerometer is only subscribed while it's
 * true and the app is in the foreground. The song screen passes false while the setting is off, the
 * screen is covered, a recording or playback is running (moving about then is the point) or there is
 * nothing to undo or redo. The detector (src/core/shake.ts) sits out the moment after each
 * subscribing, so tapping Stop or coming back to the app can't count as a shake.
 *
 * The accelerometer is iPhone and iPad only: the web preview has nothing to shake.
 */
export function useShakeToUndo(enabled: boolean, offer: ShakeOffer): void {
  // What to ask is read when the shake lands, so an edit doesn't resubscribe the sensor.
  const latest = useRef(offer);
  latest.current = offer;
  const askingRef = useRef(false);

  useEffect(() => {
    if (!enabled || Platform.OS !== 'ios') return;

    const shake = createShakeState();
    let subscription: { remove: () => void } | null = null;

    const stop = () => {
      subscription?.remove();
      subscription = null;
    };

    const start = () => {
      if (subscription) return;
      armShakeState(shake, Date.now());
      Accelerometer.setUpdateInterval(SHAKE_UPDATE_INTERVAL_MS);
      subscription = Accelerometer.addListener((sample) => {
        if (!feedShakeSample(shake, sample, Date.now()) || askingRef.current) return;
        const { undo, redo, onUndo, onRedo } = latest.current;
        if (!undo && !redo) return;

        const done = () => {
          askingRef.current = false;
        };
        const buttons: AlertButton[] = [{ text: 'Cancel', style: 'cancel', onPress: done }];
        // Undo is last, where the rightmost button is the one a shake is for.
        if (redo) buttons.push({ text: 'Redo', onPress: () => { done(); onRedo(); } });
        if (undo) buttons.push({ text: 'Undo', style: 'destructive', onPress: () => { done(); onUndo(); } });

        askingRef.current = true;
        void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);
        Alert.alert(
          undo ? 'Undo last change?' : 'Redo last change?',
          undo ? `This takes back "${undo}".` : `This puts back "${redo}".`,
          buttons,
          { onDismiss: done },
        );
      });
    };

    const onAppState = (next: AppStateStatus) => (next === 'active' ? start() : stop());
    if (AppState.currentState === 'active') start();
    const appStateSub = AppState.addEventListener('change', onAppState);
    return () => {
      appStateSub.remove();
      stop();
    };
  }, [enabled]);
}
