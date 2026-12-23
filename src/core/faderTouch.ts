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

/** The same for a fader lying on its side, `width` long, where right is more. */
export function faderAfterSlide(start: number, startX: number, x: number, width: number): number {
  return faderAfterDrag(start, x, startX, width);
}

/** How far a finger goes, in points, to turn a knob from one end to the other. */
export const KNOB_TRAVEL = 150;

/**
 * A knob (0 to 1) turned by a drag of `dx`, `dy` from where the finger landed: up and to the right both turn it up,
 * so nobody has to know which way a knob is dragged. The two are added, so changing direction part way never jumps.
 */
export function knobAfterDrag(start: number, dx: number, dy: number): number {
  return Math.min(1, Math.max(0, start + (dx - dy) / KNOB_TRAVEL));
}

/** A knob's arc goes from here clockwise, in degrees from straight up, leaving a gap at the bottom. */
export const KNOB_START = -135;
const KNOB_SWEEP = 270;

/** The angle a knob at `value` (0 to 1) points, in degrees clockwise from straight up. */
export function knobAngle(value: number): number {
  return KNOB_START + KNOB_SWEEP * Math.min(1, Math.max(0, value));
}

/** An SVG path along a knob's arc from `from` to `to` (0 to 1, either way round), `r` from its center at `c`, `c`. Empty where they're the same. */
export function knobArc(from: number, to: number, r: number, c: number): string {
  const [a, b] = [knobAngle(Math.min(from, to)), knobAngle(Math.max(from, to))];
  if (b - a < 0.5) return '';
  const point = (deg: number) => {
    const rad = (deg * Math.PI) / 180;
    return `${(c + r * Math.sin(rad)).toFixed(2)} ${(c - r * Math.cos(rad)).toFixed(2)}`;
  };
  return `M${point(a)} A${r} ${r} 0 ${b - a > 180 ? 1 : 0} 1 ${point(b)}`;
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
