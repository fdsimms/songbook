import { useCallback, useEffect, useSyncExternalStore } from 'react';
import { AppState as RNAppState } from 'react-native';
import { sortedSounds, type SavedSound } from '../core/savedSounds';
import type { Storage } from './storage';

/**
 * The saved sounds (src/core/savedSounds.ts), read from the songs folder and held for the session, so
 * every track panel shows the same list and a sound saved from one shows in the next straight away.
 * Read again when the app comes back to the front, for one saved on the other device meanwhile.
 */
/** The list, and how many files in the folder couldn't be read. One object, so a screen follows both at once. */
let held: { sounds: SavedSound[]; unreadable: number } = { sounds: [], unreadable: 0 };
let loadedFrom: Storage | null = null;
const listeners = new Set<() => void>();

function set(sounds: SavedSound[], unreadable = held.unreadable) {
  held = { sounds: sortedSounds(sounds), unreadable };
  for (const l of listeners) l();
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** One saved sound, for a recording about to start with it: from the list held, or read from the folder when it isn't there yet. Null when it's gone. */
export async function savedSound(storage: Storage, id: string): Promise<SavedSound | null> {
  if (!held.sounds.some((s) => s.id === id)) await load(storage);
  return held.sounds.find((s) => s.id === id) ?? null;
}

async function load(storage: Storage) {
  try {
    const read = await storage.library.listSounds();
    set(read.sounds, read.unreadable);
  } catch {
    // An unreadable folder leaves the list as it was: the built-in sounds are still offered.
  }
}

export function useSavedSounds(storage: Storage | null): { sounds: SavedSound[]; unreadable: number; reload(): Promise<void>; replace(sound: SavedSound): void; drop(id: string): void } {
  const { sounds, unreadable } = useSyncExternalStore(subscribe, () => held);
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
  const replace = useCallback((sound: SavedSound) => set([...held.sounds.filter((s) => s.id !== sound.id), sound]), []);
  const drop = useCallback((id: string) => set(held.sounds.filter((s) => s.id !== id)), []);
  return { sounds, unreadable, reload, replace, drop };
}
