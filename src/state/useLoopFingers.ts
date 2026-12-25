import * as Haptics from 'expo-haptics';
import { useMemo, useRef } from 'react';
import { Platform } from 'react-native';
import { createHold, HOLD_MS, holdEnd, holdMove, holdStart, holdTick, type HoldPhase } from '../core/loopFingers';
import { dragRange, type LoopRange } from '../core/loopRange';

const tap = () => {
  if (Platform.OS === 'ios') void Haptics.selectionAsync();
};

interface Finger {
  pageX: number;
  pageY: number;
}

/**
 * Two fingers held still on the Tracks timeline and then spread make the loop range (src/core/loopFingers.ts):
 * the range grows between them as they move, snapped by `snap`, and `onDone` is called when they lift. Called from
 * the timeline's touch handlers alongside the pinch to zoom, which stands aside (`blocks`) while this one is waiting or armed.
 * `timeAt` turns a finger's place on the screen into a time on the timeline; `enabled` is false while a recording runs.
 */
export function useLoopFingers(o: { enabled: boolean; timeAt: (pageX: number) => number; snap: (t: number) => number; minLength: number; onRange: (range: LoopRange) => void; onDone: () => void }) {
  const state = useRef(createHold());
  const latest = useRef(o);
  latest.current = o;
  const fingers = useRef<readonly Finger[]>([]);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  return useMemo(() => {
    // The web preview's touches are a list without `map`.
    const pts = (t: readonly Finger[]) => Array.from(t).map((f) => ({ x: f.pageX, y: f.pageY }));
    const clear = () => {
      if (timer.current) clearTimeout(timer.current);
      timer.current = null;
    };
    const apply = () => {
      const t = fingers.current;
      if (t.length < 2) return;
      const { timeAt, snap, minLength, onRange } = latest.current;
      onRange(dragRange('new', null, timeAt(t[0].pageX), timeAt(t[1].pageX), snap, minLength));
    };
    // The hold's time can be up with the fingers perfectly still, which no touch event reports.
    const arm = () => {
      timer.current = null;
      if (holdTick(state.current, Date.now()) === 'armed') {
        tap();
        apply();
      }
    };
    const end = (touches: readonly Finger[]) => {
      fingers.current = touches;
      if (touches.length >= 2) return;
      clear();
      if (holdEnd(state.current, touches.length) === 'armed') latest.current.onDone();
    };
    return {
      onStart(touches: readonly Finger[]) {
        fingers.current = touches;
        if (!latest.current.enabled) return;
        const was: HoldPhase = state.current.phase;
        if (holdStart(state.current, pts(touches), Date.now()) === 'waiting' && was === 'idle') timer.current = setTimeout(arm, HOLD_MS);
        if (state.current.phase === 'zoom') clear();
      },
      onMove(touches: readonly Finger[]) {
        fingers.current = touches;
        const before = state.current.phase;
        const phase = holdMove(state.current, pts(touches), Date.now());
        if (phase === 'zoom') clear();
        if (phase === 'armed') {
          if (before === 'waiting') {
            clear();
            tap();
          }
          apply();
        }
      },
      onEnd: end,
      /** The pinch to zoom stands aside while this is waiting for the hold to end, or following the fingers. */
      blocks: () => state.current.phase === 'waiting' || state.current.phase === 'armed',
    };
  }, []);
}
