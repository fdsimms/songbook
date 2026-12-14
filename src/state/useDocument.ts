import { useCallback, useEffect, useRef, useState } from 'react';
import { failureText } from '../core/failure';

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

/**
 * One small file in the songs folder (a setlist, an album), held in state and saved straight away on
 * each change, one save at a time with the version last written as its base, so the save can merge
 * in another device's change (`Library.saveSetlist`, `Library.saveAlbum`), as `useSong` does for a song.
 * A save that fails is said on the screen (`saveError`) and tried again shortly, as a song's is.
 *
 * `load`, `save` and `kind` are read when called, so they needn't be stable. It loads once both parts of
 * `from` (where the files are, and the file's id) are there, and again when either changes.
 */
export function useDocument<T>(
  from: readonly [object | null, string | undefined],
  load: () => Promise<T | null>,
  save: (doc: T, base: T | null) => Promise<T>,
  kind: {
    /** What to say when a save fails: "Couldn't save the setlist." */
    failed: string;
    /** `ours` with what `theirs` changed since `base` (`mergeSetlist`, `mergeAlbum`). */
    merge(base: T, ours: T, theirs: T): T;
  },
): {
  doc: T | null;
  missing: boolean;
  /** Why the last save failed, while it hasn't succeeded since; null once saved. */
  saveError: string | null;
  change(fn: (d: T) => T): void;
  /** Saves the changes made so far, for leaving the screen. */
  flush(): Promise<void>;
} {
  const [doc, setDoc] = useState<T | null>(null);
  const [missing, setMissing] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const current = useRef<T | null>(null);
  const base = useRef<T | null>(null);
  const chain = useRef<Promise<void>>(Promise.resolve());
  const retry = useRef<ReturnType<typeof setTimeout> | null>(null);
  const open = useRef(true);
  const io = useRef({ load, save, kind });
  io.current = { load, save, kind };

  const [where, id] = from;
  useEffect(() => {
    if (!where || !id) return;
    let gone = false;
    void (async () => {
      // A read that fails is tried again before the screen says the file is gone: it may only be late.
      for (let attempt = 0; ; attempt++) {
        try {
          const loaded = await io.current.load();
          if (gone) return;
          if (!loaded) setMissing(true);
          current.current = loaded;
          base.current = loaded;
          setDoc(loaded);
          return;
        } catch {
          if (gone) return;
          if (attempt >= 2) return setMissing(true);
          await wait(1500);
          if (gone) return;
        }
      }
    })();
    return () => {
      gone = true;
    };
  }, [where, id]);

  const flush = useCallback((): Promise<void> => {
    if (retry.current) {
      clearTimeout(retry.current);
      retry.current = null;
    }
    chain.current = chain.current.then(async () => {
      const ours = current.current;
      if (!ours || ours === base.current) return;
      try {
        const written = await io.current.save(ours, base.current);
        base.current = written;
        // What the other device changed came back merged in. Show it, with anything changed here while
        // it was saving put on top: the next save compares against `written`, so a change of theirs
        // that isn't in what's on the screen would be written over.
        const now = current.current;
        if (written !== ours && now) {
          const next = now === ours ? written : io.current.kind.merge(ours, now, written);
          current.current = next;
          setDoc(next);
        }
        setSaveError(null);
      } catch (e) {
        setSaveError(failureText(io.current.kind.failed, e));
        if (open.current) retry.current = setTimeout(() => void flush(), 5000);
      }
    });
    return chain.current;
  }, []);

  // Leaving the screen stops the retries.
  useEffect(
    () => () => {
      open.current = false;
      if (retry.current) clearTimeout(retry.current);
    },
    [],
  );

  const change = useCallback(
    (fn: (d: T) => T) => {
      const prev = current.current;
      if (!prev) return;
      const next = fn(prev);
      if (next === prev) return;
      current.current = next;
      setDoc(next);
      void flush();
    },
    [flush],
  );

  return { doc, missing, saveError, change, flush };
}
