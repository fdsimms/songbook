import React, { createContext, useContext, useEffect, useMemo, useRef } from 'react';
import { View, type HostInstance, type ScrollViewInstance } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { COLUMN, listOpensAt } from '../../core/layout';
import { SettledScrollView } from '../SettledScrollView';
import { space, useColors, useContentMax } from '../theme';

/** A row that was picked as the list opened. `settings` is whether its own open under it (InstrumentList in VoicePicker.tsx). */
interface PickedRow {
  box: React.RefObject<HostInstance | null>;
  on: React.RefObject<boolean>;
  settings: boolean;
}

const Picked = createContext<((row: PickedRow) => void) | null>(null);

/**
 * What a Sound list scrolls in (VoicePicker.tsx, DrumSound.tsx). It opens with the sound picked in view, and room
 * under it for its settings. The instruments and the kits are read after it opens, so it goes on following that row as
 * what's above it fills in, until the list is touched or another sound is picked: from then on nothing scrolls by itself.
 */
export function SoundScroll({ children }: { children: React.ReactNode }) {
  const c = useColors();
  const insets = useSafeAreaInsets();
  const contentWidth = useContentMax(COLUMN.list);
  const scroll = useRef<ScrollViewInstance>(null);
  const content = useRef<HostInstance>(null);
  const picked = useRef<PickedRow | null>(null);
  const view = useRef(0);
  const placedAt = useRef<number | null>(null);
  const left = useRef(false);
  const register = useMemo(() => (row: PickedRow) => void (picked.current ??= row), []);

  function place() {
    const row = picked.current;
    if (left.current || !row?.box.current || !content.current || view.current <= 0) return;
    if (!row.on.current) {
      left.current = true;
      return;
    }
    row.box.current.measureLayout(
      content.current,
      (_x, y, _w, height) => {
        // Where it was already: only what's under it grew, like its presets arriving.
        const top = y + space.lg;
        if (left.current || top === placedAt.current) return;
        placedAt.current = top;
        scroll.current?.scrollTo({ y: listOpensAt({ top, height }, view.current, space.xxl, row.settings), animated: false });
      },
      () => undefined
    );
  }

  return (
    <SettledScrollView
      ref={scroll}
      style={{ flex: 1, backgroundColor: c.bg }}
      automaticallyAdjustKeyboardInsets
      keyboardShouldPersistTaps="handled"
      onLayout={(e) => {
        view.current = e.nativeEvent.layout.height;
        place();
      }}
      onContentSizeChange={place}
      onScrollBeginDrag={() => (left.current = true)}
      contentContainerStyle={{ padding: space.lg, paddingBottom: space.xxl + insets.bottom, maxWidth: contentWidth, width: '100%', alignSelf: 'center' }}
    >
      <View
        ref={content}
        collapsable={false}
        onStartShouldSetResponderCapture={() => {
          left.current = true;
          return false;
        }}
        style={{ gap: space.lg }}
      >
        <Picked.Provider value={register}>{children}</Picked.Provider>
      </View>
    </SettledScrollView>
  );
}

/** Has the list open at a sound's row, `box`, when it's the one picked. Does nothing outside a `SoundScroll`. */
export function usePickedRow(box: React.RefObject<HostInstance | null>, on: boolean, settings: boolean): void {
  const register = useContext(Picked);
  const now = useRef(on);
  now.current = on;
  useEffect(() => {
    if (now.current) register?.({ box, on: now, settings });
    // Only as it appears: a sound picked later was tapped, so it's in view.
  }, [register]);
}
