import React, { createContext, useContext, useMemo, useRef } from 'react';
import { View, type NativeScrollEvent, type NativeSyntheticEvent, type ScrollViewInstance } from 'react-native';
import { scrollToShow } from '../../core/layout';
import { space } from '../theme';

type Measured = Pick<React.ComponentRef<typeof View>, 'measureInWindow'>;

/** Scrolls the panel something is in until it's in view; does nothing outside one. */
const PanelViewContext = createContext<(it: Measured, above?: number) => void>(() => undefined);

/** A panel's scroll (PanelDock.tsx) that can bring what opens in it into view. */
export function usePanelScroll() {
  const scroll = useRef<ScrollViewInstance>(null);
  const frame = useRef<React.ComponentRef<typeof View>>(null);
  const y = useRef(0);
  const show = useMemo(
    () => (it: Measured, above = 0) =>
      frame.current?.measureInWindow((_x, top, _w, height) =>
        it.measureInWindow((_ix, itTop, _iw, itHeight) => {
          const by = scrollToShow({ top: itTop - top - above, height: itHeight + above }, height, space.lg);
          if (by !== 0) scroll.current?.scrollTo({ y: Math.max(0, y.current + by), animated: true });
        }),
      ),
    [],
  );
  return { scroll, frame, show, onScroll: (e: NativeSyntheticEvent<NativeScrollEvent>) => void (y.current = e.nativeEvent.contentOffset.y) };
}

export const PanelViewProvider = PanelViewContext.Provider;

/** Settings that open under what was tapped, brought into view as they do, with `above` points of what's over them: they'd otherwise open past the panel's end with nothing to say so. */
export function OpensInView({ above, children }: { above?: number; children: React.ReactNode }) {
  const show = useContext(PanelViewContext);
  const ref = useRef<React.ComponentRef<typeof View>>(null);
  return (
    <View ref={ref} onLayout={() => ref.current && show(ref.current, above)}>
      {children}
    </View>
  );
}
