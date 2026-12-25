/**
 * How far to scroll a list on one tick while something is dragged near its edge: up (negative) when the finger
 * is within `edge` of the top, down (positive) within `edge` of the bottom, faster the nearer the edge it is,
 * and 0 anywhere else. `maxStep` is the speed at the edge itself, or past it.
 */
export function edgeScrollStep(finger: number, top: number, bottom: number, edge: number, maxStep: number): number {
  if (edge <= 0 || bottom - top < edge * 2) return 0;
  if (finger < top + edge) return -maxStep * Math.min(1, (top + edge - finger) / edge);
  if (finger > bottom - edge) return maxStep * Math.min(1, (finger - (bottom - edge)) / edge);
  return 0;
}

/**
 * How far to scroll a list so what's between `top` and `bottom` is inside `from` to `to`, `room` clear of both: up is negative, and
 * 0 when it's there already. What's too tall for that has its bottom in view, which is the end being typed at.
 */
export function scrollToShow(top: number, bottom: number, from: number, to: number, room: number): number {
  if (bottom > to - room) return bottom - (to - room);
  if (top < from + room) return Math.max(top - (from + room), bottom - (to - room));
  return 0;
}
