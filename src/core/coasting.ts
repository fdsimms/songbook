/** How long a flicked scroll view goes without moving before it has stopped. Even the slow end of a flick moves it far more often. */
export const STILL_AFTER_MS = 150;

/** How long until a scroll view that last moved at `movedAt` counts as stopped, in milliseconds: 0 once it has. */
export function untilStill(movedAt: number, now: number): number {
  return Math.max(0, STILL_AFTER_MS - Math.max(0, now - movedAt));
}
