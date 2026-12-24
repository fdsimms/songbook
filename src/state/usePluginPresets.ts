import { useCallback, useEffect, useSyncExternalStore } from 'react';
import { AppState as RNAppState } from 'react-native';
import type { PluginPreset } from '../core/pluginPresets';
import type { Storage } from './storage';

/**
 * The owner's plugin presets (src/core/pluginPresets.ts), read from the songs folder and held for the
 * session, so every plugin row shows the same list and a preset saved from one shows in the next straight
 * away. Read again when the app comes back to the front, for one saved on the other device meanwhile.
 */
/** The list, and how many files in the folder couldn't be read. One object, so a screen follows both at once. */
let held: { presets: PluginPreset[]; unreadable: number } = { presets: [], unreadable: 0 };
let loadedFrom: Storage | null = null;
const listeners = new Set<() => void>();

function set(presets: PluginPreset[], unreadable = held.unreadable) {
  held = { presets, unreadable };
  for (const l of listeners) l();
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

async function load(storage: Storage) {
  try {
    const read = await storage.library.listPluginPresets();
    set(read.presets, read.unreadable);
  } catch {
    // An unreadable folder leaves the list as it was: the plugin's own presets are still offered.
  }
}

export function usePluginPresets(storage: Storage | null): { presets: PluginPreset[]; unreadable: number; replace(preset: PluginPreset): void; drop(id: string): void } {
  const { presets, unreadable } = useSyncExternalStore(subscribe, () => held);
  useEffect(() => {
    if (!storage) return;
    if (loadedFrom !== storage) {
      loadedFrom = storage;
      void load(storage);
    }
    const sub = RNAppState.addEventListener('change', (s) => s === 'active' && void load(storage));
    return () => sub.remove();
  }, [storage]);
  /** A preset just saved or renamed, shown before the folder is read again. */
  const replace = useCallback((preset: PluginPreset) => set([...held.presets.filter((p) => p.id !== preset.id), preset]), []);
  const drop = useCallback((id: string) => set(held.presets.filter((p) => p.id !== id)), []);
  return { presets, unreadable, replace, drop };
}
