/**
 * What a finger on a fader does, apart from the screen: where the fader goes as the finger moves, when the
 * finger counts as a drag, and when a tick may sound. Each fader follows the finger that landed on it, so
 * several fingers move several faders at once.
 */

/** How far a finger moves, in points, before a touch is a drag and not a tap. */
export const FADER_DRAG_SLOP = 3;

/** Two ticks closer than this are one: fingers crossing 0 dB together would otherwise buzz. */
export const TICK_GAP_MS = 70;

/** A finger that moved from `startY` to `y` (screen points, down is more) on a fader `height` tall, which began at `start` (0 to 1). */
export function faderAfterDrag(start: number, startY: number, y: number, height: number): number {
  return Math.min(1, Math.max(0, start - (y - startY) / Math.max(1, height)));
}

/** Whether a finger has moved far enough from where it landed to be dragging. */
export function isFaderDrag(startY: number, y: number): boolean {
  return Math.abs(y - startY) >= FADER_DRAG_SLOP;
}

/** Whether a tick may sound now, given when the last one did. */
export function mayTick(lastAt: number, now: number): boolean {
  return now - lastAt >= TICK_GAP_MS;
}

/**
 * Fingers on faders, counted across all of them: edits made from the first finger landing to the last lifting
 * are one undo step (`recordEdit`'s `group`). A release calls `fingerLifted` after its edit is made.
 */
let down = 0;
let gesture = 0;

export function fingerLanded(): void {
  if (down === 0) gesture++;
  down++;
}

export function fingerLifted(): void {
  down = Math.max(0, down - 1);
}

/** The gesture an edit made now belongs to, or null while no finger is on a fader. */
export function activeFaderGesture(): number | null {
  return down > 0 ? gesture : null;
}
