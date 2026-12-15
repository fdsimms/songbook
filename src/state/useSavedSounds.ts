import { useCallback, useEffect, useSyncExternalStore } from 'react';
import { AppState as RNAppState } from 'react-native';
import { sortedSounds, type SavedSound } from '../core/savedSounds';
import type { Storage } from './storage';

/**
 * The saved sounds (src/core/savedSounds.ts), read from the songs folder and held for the session, so
 * every track panel shows the same list and a sound saved from one shows in the next straight away.
 * Read again when the app comes back to the front, for one saved on the other device meanwhile.
 */
let held: SavedSound[] = [];
let loadedFrom: Storage | null = null;
const listeners = new Set<() => void>();

function set(sounds: SavedSound[]) {
  held = sortedSounds(sounds);
  for (const l of listeners) l();
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

async function load(storage: Storage) {
  try {
    set(await storage.library.listSounds());
  } catch {
    // An unreadable folder leaves the list as it was: the built-in sounds are still offered.
  }
}

export function useSavedSounds(storage: Storage | null): { sounds: SavedSound[]; reload(): Promise<void>; replace(sound: SavedSound): void; drop(id: string): void } {
  const sounds = useSyncExternalStore(subscribe, () => held);
  useEffect(() => {
    if (!storage) return;
    if (loadedFrom !== storage) {
      loadedFrom = storage;
      void load(storage);
    }
    const sub = RNAppState.addEventListener('change', (s) => s === 'active' && void load(storage));
    return () => sub.remove();
  }, [storage]);
  const reload = useCallback(async () => {
    if (storage) await load(storage);
  }, [storage]);
  /** A sound just saved or renamed, shown before the folder is read again. */
  const replace = useCallback((sound: SavedSound) => set([...held.filter((s) => s.id !== sound.id), sound]), []);
  const drop = useCallback((id: string) => set(held.filter((s) => s.id !== id)), []);
  return { sounds, reload, replace, drop };
}
