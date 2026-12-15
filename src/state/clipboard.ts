import { useSyncExternalStore } from 'react';
import type { ClipBoard } from '../core/clipboard';

/**
 * The clips last copied on the Tracks tab (src/core/clipboard.ts), kept in memory for as long as the app
 * runs, so they can be pasted in this song or another. Copying again replaces them.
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

/** Whether a paste is copying recordings in from another song, so a second Paste waits for it. */
let pasting = false;
const pastingListeners = new Set<() => void>();

export function isPasting(): boolean {
  return pasting;
}

export function setPasting(next: boolean) {
  pasting = next;
  for (const l of pastingListeners) l();
}

export function usePasting(): boolean {
  return useSyncExternalStore(
    (listener) => {
      pastingListeners.add(listener);
      return () => {
        pastingListeners.delete(listener);
      };
    },
    () => pasting,
  );
}
