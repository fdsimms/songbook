/**
 * What the engine (one for the whole app) has loaded, so a song screen's transport can skip loading
 * the same clips again. It lives here rather than in each transport because another screen can load
 * something else in between: a song opened over this one, the Scraps screen, measuring the delay.
 * Anything that calls the engine's `load` itself sets this to null afterward.
 */
let held: string | null = null;

export function engineHolds(key: string): boolean {
  return held === key;
}

export function engineLoaded(key: string | null): void {
  held = key;
}
