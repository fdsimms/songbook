import { useSyncExternalStore } from 'react';

/**
 * A small store of what background work is doing, by id (a track's), that screens read with `use`:
 * how useDrums and useTune report a track being made or why it couldn't be.
 */
export function statusStore<T>() {
  let statuses = new Map<string, T>();
  const listeners = new Set<() => void>();
  const notify = () => {
    for (const l of listeners) l();
  };
  const subscribe = (listener: () => void) => {
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  };
  return {
    set(id: string, status: T | null) {
      statuses = new Map(statuses);
      if (status) statuses.set(id, status);
      else statuses.delete(id);
      notify();
    },
    clear() {
      if (statuses.size === 0) return;
      statuses = new Map();
      notify();
    },
    use(id: string): T | null {
      return useSyncExternalStore(subscribe, () => statuses.get(id) ?? null);
    },
  };
}
