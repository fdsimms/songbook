import { useCallback, useEffect, useRef, useState } from 'react';

/**
 * One small file in the songs folder (a setlist, an album), held in state and saved straight away on
 * each change, one save at a time with the version last written as its base, so the save can merge
 * in another device's change (`Library.saveSetlist`, `Library.saveAlbum`), as `useSong` does for a song.
 *
 * `load` and `save` are read when called, so they needn't be stable. It loads once both parts of `from`
 * (where the files are, and the file's id) are there, and again when either changes.
 */
export function useDocument<T>(
  from: readonly [object | null, string | undefined],
  load: () => Promise<T | null>,
  save: (doc: T, base: T | null) => Promise<T>,
): {
  doc: T | null;
  missing: boolean;
  change(fn: (d: T) => T): void;
  /** Saves the changes made so far, for leaving the screen. */
  flush(): Promise<void>;
} {
  const [doc, setDoc] = useState<T | null>(null);
  const [missing, setMissing] = useState(false);
  const current = useRef<T | null>(null);
  const base = useRef<T | null>(null);
  const chain = useRef<Promise<void>>(Promise.resolve());
  const io = useRef({ load, save });
  io.current = { load, save };

  const [where, id] = from;
  useEffect(() => {
    if (!where || !id) return;
    let gone = false;
    void (async () => {
      const loaded = await io.current.load();
      if (gone) return;
      if (!loaded) setMissing(true);
      current.current = loaded;
      base.current = loaded;
      setDoc(loaded);
    })();
    return () => {
      gone = true;
    };
  }, [where, id]);

  const flush = useCallback((): Promise<void> => {
    chain.current = chain.current.then(async () => {
      const ours = current.current;
      if (!ours || ours === base.current) return;
      try {
        const written = await io.current.save(ours, base.current);
        base.current = written;
        if (written !== ours && current.current === ours) {
          current.current = written;
          setDoc(written);
        }
      } catch {
        // Kept on screen; the next change tries again.
      }
    });
    return chain.current;
  }, []);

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

  return { doc, missing, change, flush };
}
