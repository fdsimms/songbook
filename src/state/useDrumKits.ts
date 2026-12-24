import { useCallback, useEffect, useSyncExternalStore } from 'react';
import { AppState as RNAppState } from 'react-native';
import { sortedKits, type DrumKit } from '../core/drumKits';
import type { Storage } from './storage';

/**
 * The saved drum kits (src/core/drumKits.ts), read from the songs folder and held for the session, as the
 * saved sounds are (useSavedSounds.ts). Read again when the app comes back to the front, for one saved on the
 * other device meanwhile.
 */
let held: DrumKit[] = [];
const listeners = new Set<() => void>();

function set(kits: DrumKit[]) {
  held = sortedKits(kits);
  for (const l of listeners) l();
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

async function load(storage: Storage) {
  try {
    set(await storage.library.listKits());
  } catch {
    // An unreadable folder leaves the list as it was.
  }
}

export function useDrumKits(storage: Storage | null): { kits: DrumKit[]; replace(kit: DrumKit): void; drop(id: string): void } {
  const kits = useSyncExternalStore(subscribe, () => held);
  useEffect(() => {
    if (!storage) return;
    void load(storage);
    const sub = RNAppState.addEventListener('change', (s) => s === 'active' && void load(storage));
    return () => sub.remove();
  }, [storage]);
  /** A kit just saved or renamed, shown before the folder is read again. */
  const replace = useCallback((kit: DrumKit) => set([...held.filter((k) => k.id !== kit.id), kit]), []);
  const drop = useCallback((id: string) => set(held.filter((k) => k.id !== id)), []);
  return { kits, replace, drop };
}
