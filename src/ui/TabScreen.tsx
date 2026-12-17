import React from 'react';
import { SafeAreaProvider, useSafeAreaFrame, useSafeAreaInsets } from 'react-native-safe-area-context';
import type { TabSection } from '../core/sidebar';
import { NowPlayingDock } from './NowPlayingBar';

/**
 * One tab's screen (src/app/(tabs)). Its own safe area is measured where it sits, so on iOS its bottom
 * edge is above the tab bar, and every bottom bar laid out from `useSafeAreaInsets` (the song list's
 * Record an idea) clears the tab bar the way it clears the home indicator. The bar for what's playing and
 * the activity toast dock here too, above the tab bar, rather than under the stack.
 */
export function TabScreen({ tab, children }: { tab: TabSection; children: React.ReactNode }) {
  // The window's own as a start, so the screen draws on its first frame rather than after a measurement.
  const insets = useSafeAreaInsets();
  const frame = useSafeAreaFrame();
  return (
    <SafeAreaProvider initialMetrics={{ insets, frame }}>
      <NowPlayingDock tab={tab}>{children}</NowPlayingDock>
    </SafeAreaProvider>
  );
}
