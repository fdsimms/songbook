import { useCallback, useRef, useState } from 'react';
import { startGate, type StartGate } from '../core/starting';

/**
 * One start of the engine at a time (src/core/starting.ts), with what's starting for the screen to show: until the sound or the
 * recording begins nothing else on it has changed, and a file coming from iCloud can take seconds. Asked while another start is
 * going, the answer is that one, so what shows is still what was tapped first.
 */
export function useStartGate<T>(): { gate: Omit<StartGate, 'begin'>; begin(what: T, run: (gone: () => boolean) => Promise<void>): Promise<void>; starting: T | null } {
  const gate = useRef(startGate()).current;
  const [starting, setStarting] = useState<T | null>(null);
  const begin = useCallback(
    (what: T, run: (gone: () => boolean) => Promise<void>) => {
      if (gate.starting()) return gate.begin(run);
      setStarting(() => what);
      return gate.begin(run).finally(() => setStarting(null));
    },
    [gate],
  );
  return { gate, begin, starting };
}
