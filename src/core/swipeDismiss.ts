/**
 * When dragging a floating card (the undo toast) away counts as dismissing it. Kept apart from the
 * component so the thresholds can be tested; `SwipeDismiss` only follows the finger and animates.
 */

/** How far (points) a sideways drag has to go before letting go dismisses. A downward drag needs half. */
export const DISMISS_DISTANCE = 70;
/** A shorter flick dismisses too when it is this fast (points per ms). */
export const DISMISS_VELOCITY = 0.5;
/** A drag has to be this far along an axis before the card claims it, so a tap on its button stays a tap. */
export const DRAG_SLOP = 8;

export type DismissDirection = 'left' | 'right' | 'down';

/** Whether a drag of (`dx`, `dy`) has gone far enough to take the touch: sideways either way, or down. Never up. */
export function startsSwipe(dx: number, dy: number): boolean {
  return Math.abs(dx) > DRAG_SLOP || dy > DRAG_SLOP;
}

/** Where a released drag sends the card, or null when it should spring back. */
export function dismissalOf(dx: number, dy: number, vx: number, vy: number): DismissDirection | null {
  if (Math.abs(dx) >= Math.abs(dy)) {
    if (Math.abs(dx) > DISMISS_DISTANCE || Math.abs(vx) > DISMISS_VELOCITY) return dx > 0 ? 'right' : 'left';
    return null;
  }
  return dy > DISMISS_DISTANCE / 2 || vy > DISMISS_VELOCITY ? 'down' : null;
}
