import { useCallback, useState } from 'react';
import { type NativeScrollEvent, type NativeSyntheticEvent } from 'react-native';
import { bandFolded } from '../core/bandCollapse';

/**
 * Whether the song's band is folded, and the `onScroll` a scrolling pane passes so scrolling down
 * folds it (src/core/bandCollapse.ts). `reset` unfolds it, for a pane that starts at its top.
 */
export function useBandFold() {
  const [folded, setFolded] = useState(false);
  const onScroll = useCallback(
    (e: NativeSyntheticEvent<NativeScrollEvent>) => {
      const { contentOffset, contentSize, layoutMeasurement } = e.nativeEvent;
      setFolded((was) => bandFolded(was, contentOffset.y, contentSize.height, layoutMeasurement.height));
    },
    [],
  );
  const reset = useCallback(() => setFolded(false), []);
  return { folded, onScroll, reset };
}
