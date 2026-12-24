import { useCallback, useEffect, useSyncExternalStore } from 'react';
import { AppState as RNAppState } from 'react-native';
import { sortedKits, type DrumKit } from '../core/drumKits';
import type { Storage } from './storage';

/**
 * The saved drum kits (src/core/drumKits.ts), read from the songs folder and held for the session, as the
 * saved sounds are (useSavedSounds.ts). Read again when the app comes back to the front, for one saved on the
 * other device meanwhile.
 */
/** The list, and how many files in the folder couldn't be read. One object, so a screen follows both at once. */
let held: { kits: DrumKit[]; unreadable: number } = { kits: [], unreadable: 0 };
const listeners = new Set<() => void>();

function set(kits: DrumKit[], unreadable = held.unreadable) {
  held = { kits: sortedKits(kits), unreadable };
  for (const l of listeners) l();
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

async function load(storage: Storage) {
  try {
    const read = await storage.library.listKits();
    set(read.kits, read.unreadable);
  } catch {
    // An unreadable folder leaves the list as it was.
  }
}

export function useDrumKits(storage: Storage | null): { kits: DrumKit[]; unreadable: number; replace(kit: DrumKit): void; drop(id: string): void } {
  const { kits, unreadable } = useSyncExternalStore(subscribe, () => held);
  useEffect(() => {
    if (!storage) return;
    void load(storage);
    const sub = RNAppState.addEventListener('change', (s) => s === 'active' && void load(storage));
    return () => sub.remove();
  }, [storage]);
  /** A kit just saved or renamed, shown before the folder is read again. */
  const replace = useCallback((kit: DrumKit) => set([...held.kits.filter((k) => k.id !== kit.id), kit]), []);
  const drop = useCallback((id: string) => set(held.kits.filter((k) => k.id !== id)), []);
  return { kits, unreadable, replace, drop };
}
