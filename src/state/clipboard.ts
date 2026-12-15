import { useSyncExternalStore } from 'react';
import type { ClipBoard } from '../core/clipboard';

/**
 * The clips last copied on the Tracks tab (src/core/clipboard.ts), kept in memory for as long as the app
 * runs, so a song closed and opened again can still paste them. Copying again replaces them.
 */
let board: ClipBoard | null = null;
const listeners = new Set<() => void>();

export function setClipBoard(next: ClipBoard | null) {
  board = next;
  for (const l of listeners) l();
}

export function useClipBoard(): ClipBoard | null {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    () => board,
  );
}
