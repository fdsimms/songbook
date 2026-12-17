/**
 * Pulling the song list down past its top to search. The list's own bounce reports how far it is pulled (a
 * negative scroll offset); past `ARM` points the band reads "Let go to search", and letting go there puts the
 * cursor in the search field (Spotlight, src/ui/Spotlight.tsx). Letting go short of the line does nothing.
 */

/** How far the list is pulled before letting go starts a search. */
export const ARM = 70;
/** The most the band grows with a pull. */
export const MOST_BAND = 130;

/** How far the list is pulled for a scroll offset: nothing at or below the top. */
export function pulledBy(offsetY: number): number {
  return Number.isFinite(offsetY) && offsetY < 0 ? Math.min(MOST_BAND, -offsetY) : 0;
}

/** Whether a pull has reached the line, so letting go searches. */
export function isArmed(pull: number): boolean {
  return pull >= ARM;
}

/** Whether lifting the finger at scroll offset `offsetY` starts a search. */
export function searchesOnRelease(offsetY: number): boolean {
  return isArmed(pulledBy(offsetY));
}

/** The text on the band: what a pull is for, then what letting go does. */
export function bandText(pull: number): string {
  return isArmed(pull) ? 'Let go to search' : 'Pull to search';
}
