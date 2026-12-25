/**
 * One start at a time, which a stop can call off. Starting the engine takes several steps with waits
 * between them (a file to fetch from iCloud, the microphone's permission, the load), and for all of
 * them the screen still shows nothing running, so:
 *
 * - a second tap on Play or Record lands while the first is still starting. Run side by side, each
 *   loads the engine, and the later one cuts off the recording the earlier had just begun.
 * - Stop, or leaving the screen, lands before the engine has started. With nothing running there is
 *   nothing to stop, and the start then carries on: the microphone goes live on a screen that shows
 *   it off, or one that's gone.
 *
 * Every hook that starts the engine goes through one of these (`useTransport`, `useScrapAudio`,
 * `useFilePlayer`, each with src/state/useStartGate.ts, which says what's starting). A start checks `gone()` after each wait: before the engine runs it just returns,
 * and once the engine runs it stops it again the way its own stop would.
 */
export interface StartGate {
  /**
   * Runs `run` and resolves when it has finished starting (or failed, or was called off). While one
   * is in flight another isn't started: the call resolves with the one already going.
   */
  begin(run: (gone: () => boolean) => Promise<void>): Promise<void>;
  /** Calls off the start in flight, if there is one, and waits for it to wind up. */
  cancel(): Promise<void>;
  /** Whether a start is in flight. */
  starting(): boolean;
}

export function startGate(): StartGate {
  let op: Promise<void> | null = null;
  let cancelled = false;
  return {
    begin(run) {
      if (op) return op;
      cancelled = false;
      const mine = (async () => run(() => cancelled))()
        .catch(() => undefined)
        .finally(() => {
          if (op === mine) op = null;
        });
      op = mine;
      return mine;
    },
    async cancel() {
      if (!op) return;
      cancelled = true;
      await op;
    },
    starting: () => op !== null,
  };
}
