/**
 * Swipe to transpose: a finger dragged along the Key pill moves every chord a half step per
 * STEP_PX, rightward up. The chords show the move as the finger goes and it is made, as one
 * change, when the finger lifts. Back at zero, nothing changes.
 */

/** How far the finger moves for one half step. */
export const STEP_PX = 24;
/** A swipe moves at most an octave either way. */
export const MAX_STEPS = 12;

/** The half steps a horizontal drag of `dx` points means: whole steps, toward zero, within an octave. */
export function stepsFor(dx: number): number {
  const steps = Math.trunc(dx / STEP_PX);
  const clamped = Math.max(-MAX_STEPS, Math.min(MAX_STEPS, steps));
  return clamped === 0 ? 0 : clamped;
}

/** Whether a drag is a swipe along the pill and not a scroll of the page: more across than down. */
export function isAcross(dx: number, dy: number): boolean {
  return Math.abs(dx) > Math.abs(dy);
}

/** "+2" or "-3" for the badge; nothing at zero. */
export function stepsLabel(steps: number): string {
  return steps === 0 ? '' : steps > 0 ? `+${steps}` : `\u2212${-steps}`;
}
