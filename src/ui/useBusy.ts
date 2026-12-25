import { useCallback, useRef, useState } from 'react';

const NONE: ReadonlySet<never> = new Set();

/**
 * What a screen's controls started that takes a moment (copying a file, waiting on iCloud), for their spinners: `busy` holds the key
 * of each one still going on, a row's id or a name for the button. `run` starts one, and does nothing while the same one is going:
 * it's noted the instant it's called, since a second tap can land before the first one's spinner is drawn. `work` says itself what
 * went wrong; nothing is caught here.
 */
export function useBusy<K extends string = string>(): { busy: ReadonlySet<K>; run(key: K, work: () => Promise<unknown>): Promise<void> } {
  const [busy, setBusy] = useState<ReadonlySet<K>>(NONE);
  const going = useRef(new Set<K>()).current;
  const run = useCallback(
    async (key: K, work: () => Promise<unknown>) => {
      if (going.has(key)) return;
      going.add(key);
      setBusy(new Set(going));
      try {
        await work();
      } finally {
        going.delete(key);
        setBusy(new Set(going));
      }
    },
    [going],
  );
  return { busy, run };
}
