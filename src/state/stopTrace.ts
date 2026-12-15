import { useSyncExternalStore } from 'react';

/**
 * TEMPORARY diagnostic: what stopped a note's loop in the Notes editor, shown under its Loop button
 * until the cause is found. Remove with its callers (useTransport.ts `halt`, `onStopped`; NoteLoop.tsx).
 */
let lines: string[] = [];
const listeners = new Set<() => void>();

export function trace(what: string): void {
  lines = [...lines.slice(-5), what];
  for (const l of listeners) l();
}

export function callers(): string {
  return (new Error().stack ?? '')
    .split('\n')
    .slice(2, 5)
    .map((l) => l.trim().replace(/^at\s+/, '').split(' (')[0])
    .join(' < ');
}

export function useTrace(): string[] {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => void listeners.delete(l);
    },
    () => lines,
  );
}
