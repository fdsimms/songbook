import React, { createContext, useContext, useLayoutEffect, useMemo, useSyncExternalStore, type ReactNode } from 'react';

/**
 * Under the lyrics, outside what scrolls: where the bar for typing goes when there's no on-screen keyboard for it to sit over (a Mac), and a
 * writing tool that takes the keyboard's place. What's in it is worked out by the lyrics (`Docked`), which are inside the scroll view, and
 * drawn here in the same render, as a floating panel is (FloatingPanel.tsx).
 */
class DockStore {
  private node: ReactNode = null;
  private listeners = new Set<() => void>();
  subscribe = (fn: () => void) => {
    this.listeners.add(fn);
    return () => void this.listeners.delete(fn);
  };
  snapshot = () => this.node;
  set(node: ReactNode) {
    if (node === this.node) return;
    this.node = node;
    this.listeners.forEach((fn) => fn());
  }
}

const StoreContext = createContext<DockStore | null>(null);

export function LyricsDockProvider({ children }: { children: ReactNode }) {
  const store = useMemo(() => new DockStore(), []);
  return <StoreContext.Provider value={store}>{children}</StoreContext.Provider>;
}

export function LyricsDock() {
  const store = useContext(StoreContext)!;
  return useSyncExternalStore(store.subscribe, store.snapshot, store.snapshot);
}

/** Puts `children` in the dock for as long as it's drawn. */
export function Docked({ children }: { children: ReactNode }) {
  const store = useContext(StoreContext);
  useLayoutEffect(() => store?.set(children));
  useLayoutEffect(() => () => store?.set(null), [store]);
  return null;
}
