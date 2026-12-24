import { useSyncExternalStore } from 'react';
import type { ClipBoard } from '../core/clipboard';
import type { NoteBoard } from '../core/notePicking';

/**
 * What was last copied: clips on the Tracks tab (src/core/clipboard.ts) or notes in the piano roll
 * (src/core/notePicking.ts), kept in memory for as long as the app runs, so it can be pasted in this song or
 * another. There's one clipboard, so copying either replaces the other and Command-V has one thing to paste.
 */
let board: { clips: ClipBoard | null; notes: NoteBoard | null } = { clips: null, notes: null };
const listeners = new Set<() => void>();
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};

function put(next: typeof board) {
  board = next;
  for (const l of listeners) l();
}

export function setClipBoard(clips: ClipBoard) {
  put({ clips, notes: null });
}

export function setNoteBoard(notes: NoteBoard) {
  put({ clips: null, notes });
}

export function useClipBoard(): ClipBoard | null {
  return useSyncExternalStore(subscribe, () => board.clips);
}

export function useNoteBoard(): NoteBoard | null {
  return useSyncExternalStore(subscribe, () => board.notes);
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
