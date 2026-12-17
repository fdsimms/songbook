/**
 * Pulling the song list down past its top to record an idea. The list's own bounce reports how far it is
 * pulled (a negative scroll offset); past `ARM` points the band reads "Let go", and letting go there leaves
 * the band open with a Record an idea button to tap, so a long scroll back to the top can't start the
 * microphone. Short of the line the band closes by itself. Scrolling the list on closes the open band.
 */

/** How far the list is pulled before letting go opens the button. */
export const ARM = 70;
/** How tall the open band is. */
export const OPEN_BAND = 64;
/** The most the band grows with a pull. */
export const MOST_BAND = 130;

/** How far the list is pulled for a scroll offset: nothing at or below the top. */
export function pulledBy(offsetY: number): number {
  return Number.isFinite(offsetY) && offsetY < 0 ? Math.min(MOST_BAND, -offsetY) : 0;
}

/** Whether a pull has reached the line, so letting go opens the button. */
export function isArmed(pull: number): boolean {
  return pull >= ARM;
}

/** Whether the button is offered when the finger lifts at scroll offset `offsetY`. */
export function offersOnRelease(offsetY: number): boolean {
  return isArmed(pulledBy(offsetY));
}

/** Whether scrolling to `offsetY` closes an open button: the list has moved on from its top. */
export function closesOffer(offsetY: number): boolean {
  return Number.isFinite(offsetY) && offsetY > 12;
}

/** The text on the band: what a pull is for, then what letting go does, then the open button. */
export function bandText(pull: number, open: boolean): string {
  if (open) return 'Record an idea';
  return isArmed(pull) ? 'Let go to show the button' : 'Pull to record an idea';
}
