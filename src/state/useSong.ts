import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState as RNAppState } from 'react-native';
import { rebaseOnSave } from '../core/merge';
import type { Song } from '../core/types';
import { useApp } from './AppState';

/**
 * One song, held in state and saved to its file. `change` applies a pure change (src/core/song.ts)
 * at once and saves shortly after, so typing lyrics doesn't write the file on every key. Saves go one
 * at a time, each passing the version last written as its base, so a change the other device saved in
 * between is merged rather than lost (`Library.saveSong`). Coming back to the app reloads the song
 * when nothing is waiting to be saved.
 */
export function useSong(id: string): {
  song: Song | null;
  missing: boolean;
  change(fn: (s: Song) => Song, opts?: { now?: boolean }): void;
  /** Writes anything waiting, now. Resolves to the song as written, or null when the write failed. */
  flush(): Promise<Song | null>;
  reload(): Promise<void>;
} {
  const { storage, refresh } = useApp();
  const [song, setSong] = useState<Song | null>(null);
  const [missing, setMissing] = useState(false);
  const current = useRef<Song | null>(null);
  const base = useRef<Song | null>(null);
  const dirty = useRef(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const chain = useRef<Promise<void>>(Promise.resolve());

  const save = useCallback((): Promise<Song | null> => {
    if (timer.current) {
      clearTimeout(timer.current);
      timer.current = null;
    }
    let saved: Song | null = null;
    chain.current = chain.current.then(async () => {
      const lib = storage?.library;
      const ours = current.current;
      if (!lib || !ours || !dirty.current) {
        saved = base.current;
        return;
      }
      dirty.current = false;
      try {
        const written = await lib.saveSong(ours, base.current);
        base.current = written;
        saved = written;
        // Show what the merge brought in, keeping anything typed while it was saving.
        if (written !== ours && current.current) {
          const next = rebaseOnSave(ours, written, current.current);
          current.current = next;
          setSong(next);
        }
      } catch {
        // Try again with the next change; nothing is dropped from the screen.
        dirty.current = true;
      }
      void refresh();
    });
    return chain.current.then(() => saved);
  }, [storage, refresh]);

  const reload = useCallback(async () => {
    const lib = storage?.library;
    // A save still being written would be read back as it was before it, and shown in its place.
    await chain.current;
    if (!lib || dirty.current) return;
    try {
      const loaded = await lib.loadSong(id);
      if (dirty.current) return;
      if (!loaded) {
        setMissing(true);
        return;
      }
      current.current = loaded;
      base.current = loaded;
      setSong(loaded);
    } catch {
      setMissing(true);
    }
  }, [storage, id]);

  useEffect(() => {
    void reload();
  }, [reload]);

  useEffect(() => {
    const sub = RNAppState.addEventListener('change', (state) => {
      if (state === 'active') void reload();
      else void save();
    });
    return () => sub.remove();
  }, [reload, save]);

  // Leaving the screen saves what's waiting.
  useEffect(() => () => void save(), [save]);

  const change = useCallback(
    (fn: (s: Song) => Song, opts?: { now?: boolean }) => {
      const prev = current.current;
      if (!prev) return;
      const next = fn(prev);
      if (next === prev) return;
      current.current = next;
      dirty.current = true;
      setSong(next);
      if (opts?.now) void save();
      else {
        if (timer.current) clearTimeout(timer.current);
        timer.current = setTimeout(() => void save(), 600);
      }
    },
    [save],
  );

  return { song, missing, change, flush: save, reload };
}
