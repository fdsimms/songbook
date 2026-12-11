import { useEffect, useRef } from 'react';
import type { Storage } from './storage';

/**
 * Leaving a song that was made and never changed (New song, then straight back) takes it away again
 * (`Library.discardIfUntouched`), so it doesn't stay in the list as an empty "Untitled song". Waits for
 * anything still being saved first, since a save means it was changed.
 */
export function useDiscardUntouched(id: string, storage: Storage | null, flush: () => Promise<unknown>, refresh: () => Promise<void>): void {
  const latest = useRef({ storage, flush, refresh });
  latest.current = { storage, flush, refresh };
  useEffect(
    () => () => {
      const { storage: st, flush: f, refresh: r } = latest.current;
      if (!st) return;
      void f()
        .then(() => st.library.discardIfUntouched(id))
        .then((gone) => (gone ? r() : undefined))
        .catch(() => undefined);
    },
    [id],
  );
}
