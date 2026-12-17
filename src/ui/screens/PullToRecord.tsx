import * as Haptics from 'expo-haptics';
import React, { useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { Platform, Pressable, Text, View, type NativeScrollEvent, type NativeSyntheticEvent } from 'react-native';
import { OPEN_BAND, bandText, closesOffer, isArmed, offersOnRelease, pulledBy } from '../../core/pullDown';
import { size, useColors, weight } from '../theme';

/**
 * Pull the song list down to record an idea (src/core/pullDown.ts). The band opens in the gap the list's
 * bounce leaves above it, and past the line the phone ticks once; letting go there leaves the band open
 * with a Record an idea button, and short of the line it closes. The pull is read from the scroll offset,
 * so it only counts when the list was already at its top. The pull is kept out of React state: every
 * scroll event would draw the whole Songs screen again, so only `PullBand` listens.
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

export function usePullToRecord({ enabled, onRecord }: { enabled: boolean; onRecord: () => void }) {
  const pull = useMemo(createPull, []);
  const [open, setOpen] = useState(false);
  const armed = useRef(false);
  const dragging = useRef(false);
  const latest = useRef({ enabled, onRecord, open });
  latest.current = { enabled, onRecord, open };

  return {
    open,
    onScroll: (e: NativeSyntheticEvent<NativeScrollEvent>) => {
      const y = e.nativeEvent.contentOffset.y;
      if (latest.current.open && closesOffer(y)) setOpen(false);
      if (!latest.current.enabled || latest.current.open) return;
      const p = pulledBy(y);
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
      // Short of the line the band shrinks with the bounce back; past it, it gives way to the button.
      if (latest.current.enabled && !latest.current.open && offersOnRelease(e.nativeEvent.contentOffset.y)) {
        setOpen(true);
        pull.set(0);
      }
    },
    /** Drawn behind the list: grows into the gap a pull leaves. */
    overlay: <PullBand pull={pull} />,
    /** The open band, in the list's header, with its button. */
    openBand: open ? (
      <OpenBand
        onPress={() => {
          setOpen(false);
          latest.current.onRecord();
        }}
      />
    ) : null,
  };
}

function PullBand({ pull }: { pull: ReturnType<typeof createPull> }) {
  const c = useColors();
  const p = useSyncExternalStore(pull.subscribe, pull.get);
  if (p <= 0) return null;
  return (
    <View pointerEvents="none" style={{ position: 'absolute', top: 0, left: 0, right: 0, height: p, overflow: 'hidden', alignItems: 'center', justifyContent: 'center', backgroundColor: isArmed(p) ? c.record : c.fill }}>
      <Text style={{ color: isArmed(p) ? '#FFFFFF' : c.inkSoft, fontSize: size.body, fontWeight: weight.semibold }}>{bandText(p, false)}</Text>
    </View>
  );
}

function OpenBand({ onPress }: { onPress: () => void }) {
  const c = useColors();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel="Record an idea"
      onPress={onPress}
      style={{ height: OPEN_BAND, borderRadius: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: c.record }}
    >
      <Text style={{ color: '#FFFFFF', fontSize: size.heading, fontWeight: weight.semibold }}>{bandText(0, true)}</Text>
    </Pressable>
  );
}
