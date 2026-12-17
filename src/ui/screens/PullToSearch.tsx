import * as Haptics from 'expo-haptics';
import React, { useMemo, useRef, useSyncExternalStore } from 'react';
import { Platform, Text, View, type NativeScrollEvent, type NativeSyntheticEvent } from 'react-native';
import { bandText, isArmed, pulledBy, searchesOnRelease } from '../../core/pullDown';
import { size, useColors, weight } from '../theme';

/**
 * Pull the song list down to search (src/core/pullDown.ts). The band opens in the gap the list's bounce
 * leaves above it, and past the line the phone ticks once; letting go there calls `onSearch`, which puts the
 * cursor in the search field. The pull is read from the scroll offset, so it only counts when the list was
 * already at its top. It is kept out of React state: every scroll event would draw the whole Songs screen
 * again, so only `PullBand` listens.
 */
function createPull() {
  let pull = 0;
  const listeners = new Set<() => void>();
  return {
    get: () => pull,
    set(next: number) {
      if (next === pull) return;
      pull = next;
      for (const l of listeners) l();
    },
    subscribe(l: () => void) {
      listeners.add(l);
      return () => void listeners.delete(l);
    },
  };
}

export function usePullToSearch({ enabled, onSearch }: { enabled: boolean; onSearch: () => void }) {
  const pull = useMemo(createPull, []);
  const armed = useRef(false);
  const dragging = useRef(false);
  const latest = useRef({ enabled, onSearch });
  latest.current = { enabled, onSearch };

  return {
    onScroll: (e: NativeSyntheticEvent<NativeScrollEvent>) => {
      if (!latest.current.enabled) return;
      const p = pulledBy(e.nativeEvent.contentOffset.y);
      pull.set(p);
      const now = isArmed(p);
      // Only a finger on the list ticks: the bounce back down passes the line again.
      if (dragging.current && now && !armed.current && Platform.OS === 'ios') void Haptics.selectionAsync();
      armed.current = now;
    },
    onScrollBeginDrag: () => {
      dragging.current = true;
    },
    onScrollEndDrag: (e: NativeSyntheticEvent<NativeScrollEvent>) => {
      dragging.current = false;
      armed.current = false;
      // Short of the line the band shrinks with the bounce back; past it, the search takes over.
      if (latest.current.enabled && searchesOnRelease(e.nativeEvent.contentOffset.y)) {
        pull.set(0);
        latest.current.onSearch();
      }
    },
    /** Drawn behind the list: grows into the gap a pull leaves. */
    overlay: <PullBand pull={pull} />,
  };
}

function PullBand({ pull }: { pull: ReturnType<typeof createPull> }) {
  const c = useColors();
  const p = useSyncExternalStore(pull.subscribe, pull.get);
  if (p <= 0) return null;
  return (
    <View pointerEvents="none" style={{ position: 'absolute', top: 0, left: 0, right: 0, height: p, overflow: 'hidden', alignItems: 'center', justifyContent: 'center', backgroundColor: isArmed(p) ? c.ink : c.fill }}>
      <Text style={{ color: isArmed(p) ? c.bg : c.inkSoft, fontSize: size.body, fontWeight: weight.semibold }}>{bandText(p)}</Text>
    </View>
  );
}
