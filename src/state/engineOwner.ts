/**
 * Who last started the engine (one for the whole app). A song can go on playing after its screen is
 * closed (src/state/nowPlaying.ts), so a screen may only stop the engine when it started what is
 * playing: leaving an ear training drill or another song must not cut that song off.
 *
 * Everything that plays or records calls `takeEngine` first (tests/engineOwner.test.ts fails the build
 * otherwise), which tells whoever had it that it has lost it.
 */

type Owner = object;

let owner: Owner | null = null;
const losers = new Map<Owner, () => void>();

/** Says `by` is about to play or record, and tells the one that had the engine it no longer does. */
export function takeEngine(by: Owner): void {
  if (owner === by) return;
  const had = owner;
  owner = by;
  if (had) losers.get(had)?.();
}

/** Whether `by` started what the engine has now (playing or not). */
export function ownsEngine(by: Owner): boolean {
  return owner === by;
}

/** What a start that waited (a file to fetch, a mix to measure) throws when something else took the engine meanwhile. Nothing to tell anyone: what they started since is what they want. */
export class EngineTakenError extends Error {
  constructor() {
    super('Something else is playing or recording now.');
    this.name = 'EngineTakenError';
  }
}

/**
 * Stops a start whose engine `by` lost while it waited. Checked straight before the engine's `load` and
 * `play`: either one ends a recording that is going, and the screen recording it isn't told.
 */
export function stillOwned(by: Owner): void {
  if (!ownsEngine(by)) throw new EngineTakenError();
}

/** Forgets `by` as the owner, when it has stopped and closed (nothing it started is left to stop). */
export function letGoOfEngine(by: Owner): void {
  if (owner === by) owner = null;
}

/** Runs `lost` when another part of the app takes the engine from `by`. Returns the way to stop listening. */
export function onEngineTaken(by: Owner, lost: () => void): () => void {
  losers.set(by, lost);
  return () => {
    if (losers.get(by) === lost) losers.delete(by);
  };
}
