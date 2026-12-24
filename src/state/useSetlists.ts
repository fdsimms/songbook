import { useCallback, useEffect, useState } from 'react';
import { AppState as RNAppState } from 'react-native';
import { mergeSetlist } from '../core/setlist';
import type { Setlist } from '../core/types';
import { useApp } from './AppState';
import { useDocument } from './useDocument';

/** Every setlist, most recently changed first, and how many couldn't be read, read again when the app comes back. */
export function useSetlists(): { setlists: Setlist[] | null; unreadable: number; reload(): Promise<void> } {
  const { storage } = useApp();
  const [setlists, setSetlists] = useState<Setlist[] | null>(null);
  const [unreadable, setUnreadable] = useState(0);
  const reload = useCallback(async () => {
    if (!storage) return;
    try {
      const read = await storage.library.listSetlists();
      setSetlists(read.setlists);
      setUnreadable(read.unreadable);
    } catch {
      setSetlists([]);
      setUnreadable(0);
    }
  }, [storage]);
  useEffect(() => {
    void reload();
    const sub = RNAppState.addEventListener('change', (s) => s === 'active' && void reload());
    return () => sub.remove();
  }, [reload]);
  return { setlists, unreadable, reload };
}

/** One setlist, saved straight away on each change (`useDocument`). */
export function useSetlist(id: string | undefined): {
  setlist: Setlist | null;
  missing: boolean;
  saveError: string | null;
  change(fn: (s: Setlist) => Setlist): void;
  /** Saves `setlist`'s changes, for leaving the screen. */
  flush(): Promise<void>;
} {
  const { storage } = useApp();
  const { doc, missing, saveError, change, flush } = useDocument<Setlist>(
    [storage, id],
    () => storage!.library.loadSetlist(id!),
    (setlist, base) => storage!.library.saveSetlist(setlist, base),
    { failed: "Couldn't save the setlist.", merge: mergeSetlist },
  );
  return { setlist: doc, missing, saveError, change, flush };
}
