import React, { useEffect, useRef } from 'react';
import { ScrollView, type NativeScrollEvent, type NativeSyntheticEvent, type ScrollViewInstance, type ScrollViewProps } from 'react-native';
import { untilStill } from '../core/coasting';

type ScrollEvent = NativeSyntheticEvent<NativeScrollEvent>;

/**
 * A scroll view whose buttons can always be tapped once it has stopped moving.
 *
 * While a flicked scroll view is still moving, React Native gives it every touch, so a tap stops it instead of
 * pressing what's under the finger. It takes "still moving" from two events, the flick's start and its end, and iOS
 * leaves out the end when something else stops the flick: the keyboard changing the room at the bottom, the contents
 * getting shorter, or scrolling being switched off. From then on every button in it is dead until the screen is
 * opened again, while a text box, which iOS focuses itself, still works. So this watches the flick, and when nothing
 * has moved for a moment with no end reported, it reports the end itself.
 *
 * Use it for a scroll view that makes room for the keyboard (`automaticallyAdjustKeyboardInsets`) or is held still
 * while something is dragged. tests/noBareKeyboardScroll.test.ts fails the build on one that isn't.
 */
export function SettledScrollView({ ref, onScroll, onMomentumScrollBegin, onMomentumScrollEnd, ...props }: ScrollViewProps & { ref?: React.Ref<ScrollViewInstance> }) {
  const view = useRef<ScrollViewInstance | null>(null);
  const movedAt = useRef(0);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const stop = () => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
  };
  const watch = () => {
    stop();
    const wait = untilStill(movedAt.current, performance.now());
    if (wait > 0) timer.current = setTimeout(watch, wait);
    else endFlick(view.current);
  };
  useEffect(() => stop, []);
  const set = (node: ScrollViewInstance | null) => {
    view.current = node;
    if (typeof ref === 'function') ref(node);
    else if (ref) (ref as { current: ScrollViewInstance | null }).current = node;
  };
  return (
    <ScrollView
      ref={set}
      {...props}
      onScroll={(e: ScrollEvent) => {
        movedAt.current = performance.now();
        onScroll?.(e);
      }}
      onMomentumScrollBegin={(e: ScrollEvent) => {
        movedAt.current = performance.now();
        watch();
        onMomentumScrollBegin?.(e);
      }}
      onMomentumScrollEnd={(e: ScrollEvent) => {
        stop();
        onMomentumScrollEnd?.(e);
      }}
    />
  );
}

/**
 * Tells React Native the flick is over. There is no public way to: a `scrollTo` where the view already is does
 * nothing on iOS, and one anywhere else moves the page. tests/core/coasting.test.ts fails if an update to React
 * Native renames this field or stops reading it.
 */
function endFlick(view: ScrollViewInstance | null) {
  const responder = view?.getScrollResponder?.() as unknown as { _lastMomentumScrollEndTime?: number } | undefined;
  if (responder?._lastMomentumScrollEndTime !== undefined) responder._lastMomentumScrollEndTime = performance.now();
}
