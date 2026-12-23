/**
 * Play or Record on an engine that won't start: tried once more on a new engine before anyone is told. An
 * AVAudioEngine that has recorded can refuse to start after the audio hardware changes, for as long
 * as it lives.
 */

/** How long the hardware gets to settle before the second try. */
export const SETTLE_MS = 250;

/** Whether `e` is the engine refusing to start (SongAudioModule.swift `EngineStartException`), however Expo wrapped it. */
export function isEngineStartFailure(e: unknown): boolean {
  return String(e).includes("The audio didn't start.");
}

export async function retryOnNewEngine<T>(
  start: () => Promise<T>,
  opts: {
    /** Whether whoever pressed Play or Record still has the engine. */
    stillWanted: () => boolean;
    rebuild: () => Promise<void>;
    wait?: (ms: number) => Promise<void>;
  },
): Promise<T> {
  try {
    return await start();
  } catch (e) {
    if (!isEngineStartFailure(e) || !opts.stillWanted()) throw e;
    await opts.rebuild();
    await (opts.wait ?? ((ms) => new Promise<void>((done) => setTimeout(done, ms))))(SETTLE_MS);
    if (!opts.stillWanted()) throw e;
    return start();
  }
}
