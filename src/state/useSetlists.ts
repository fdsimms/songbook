import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState as RNAppState } from 'react-native';
import type { Setlist } from '../core/types';
import { useApp } from './AppState';

/** Every setlist, most recently changed first, read again when the app comes back. */
export function useSetlists(): { setlists: Setlist[] | null; reload(): Promise<void> } {
  const { storage } = useApp();
  const [setlists, setSetlists] = useState<Setlist[] | null>(null);
  const reload = useCallback(async () => {
    if (!storage) return;
    try {
      setSetlists(await storage.library.listSetlists());
    } catch {
      setSetlists([]);
    }
  }, [storage]);
  useEffect(() => {
    void reload();
    const sub = RNAppState.addEventListener('change', (s) => s === 'active' && void reload());
    return () => sub.remove();
  }, [reload]);
  return { setlists, reload };
}

/**
 * One setlist, held in state and saved straight away on each change, one save at a time with the
 * version last written as its base (`Library.saveSetlist`), as `useSong` does for a song.
 */
export function useSetlist(id: string | undefined): {
  setlist: Setlist | null;
  missing: boolean;
  change(fn: (s: Setlist) => Setlist): void;
  /** Saves `setlist`'s changes, for leaving the screen. */
  flush(): Promise<void>;
} {
  const { storage } = useApp();
  const [setlist, setSetlist] = useState<Setlist | null>(null);
  const [missing, setMissing] = useState(false);
  const current = useRef<Setlist | null>(null);
  const base = useRef<Setlist | null>(null);
  const chain = useRef<Promise<void>>(Promise.resolve());

  useEffect(() => {
    if (!storage || !id) return;
    let gone = false;
    void (async () => {
      const loaded = await storage.library.loadSetlist(id);
      if (gone) return;
      if (!loaded) setMissing(true);
      current.current = loaded;
      base.current = loaded;
      setSetlist(loaded);
    })();
    return () => {
      gone = true;
    };
  }, [storage, id]);

  const save = useCallback((): Promise<void> => {
    chain.current = chain.current.then(async () => {
      const ours = current.current;
      if (!storage || !ours || ours === base.current) return;
      try {
        const written = await storage.library.saveSetlist(ours, base.current);
        base.current = written;
        if (written !== ours && current.current === ours) {
          current.current = written;
          setSetlist(written);
        }
      } catch {
        // Kept on screen; the next change tries again.
      }
    });
    return chain.current;
  }, [storage]);

  const change = useCallback(
    (fn: (s: Setlist) => Setlist) => {
      const prev = current.current;
      if (!prev) return;
      const next = fn(prev);
      if (next === prev) return;
      current.current = next;
      setSetlist(next);
      void save();
    },
    [save],
  );

  return { setlist, missing, change, flush: save };
}
