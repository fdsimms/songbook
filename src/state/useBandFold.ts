import { useCallback, useState } from 'react';
import { LayoutAnimation, type NativeScrollEvent, type NativeSyntheticEvent } from 'react-native';
import { bandFolded } from '../core/bandCollapse';

/**
 * Whether the song's band is folded, and the `onScroll` a scrolling pane passes so scrolling down
 * folds it (src/core/bandCollapse.ts). `reset` unfolds it, for a pane that starts at its top.
 */
export function useBandFold() {
  const [folded, setFolded] = useState(false);
  const set = useCallback((next: boolean) => {
    setFolded((was) => {
      if (was !== next) LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
      return next;
    });
  }, []);
  const onScroll = useCallback(
    (e: NativeSyntheticEvent<NativeScrollEvent>) => {
      const { contentOffset, contentSize, layoutMeasurement } = e.nativeEvent;
      setFolded((was) => {
        const next = bandFolded(was, contentOffset.y, contentSize.height, layoutMeasurement.height);
        if (next !== was) LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
        return next;
      });
    },
    [],
  );
  const reset = useCallback(() => set(false), [set]);
  return { folded, onScroll, reset };
}
