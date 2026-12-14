import { useEffect, useRef } from 'react';
import type { Song } from '../core/types';
import type { Storage } from './storage';

/**
 * Leaving a song that was made and never changed (New song, then straight back) takes it away again
 * (`Library.discardIfUntouched`), so it doesn't stay in the list as an empty "Untitled song". Waits for
 * anything still being saved first, since a save means it was changed. `flush` resolves to null when
 * that save failed: the song on the screen may then hold more than its file does (a take whose file
 * has moved in), so it's left alone.
 */
export function useDiscardUntouched(id: string, storage: Storage | null, flush: () => Promise<Song | null>, refresh: () => Promise<void>): void {
  const latest = useRef({ storage, flush, refresh });
  latest.current = { storage, flush, refresh };
  useEffect(
    () => () => {
      const { storage: st, flush: f, refresh: r } = latest.current;
      if (!st) return;
      void f()
        .then((saved) => (saved ? st.library.discardIfUntouched(id) : false))
        .then((gone) => (gone ? r() : undefined))
        .catch(() => undefined);
    },
    [id],
  );
}
