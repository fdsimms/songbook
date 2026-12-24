/**
 * Where a drag should give a tick under the finger: a control passing a mark (a fader's 0 dB, the pan's
 * center) or a snapped value moving on to the next one (a clip landing on another beat). The screens only
 * ask; whether a tick is felt is the phone's.
 */

/** A value that went from `prev` to `next` passed `mark`, or landed on it from somewhere else. */
export function crossedDetent(prev: number, next: number, marks: readonly number[]): boolean {
  if (prev === next) return false;
  return marks.some((m) => (prev - m) * (next - m) < 0 || (next === m && prev !== m));
}

/**
 * Whether an edge dragged from `prev` to `next` seconds gives a tick: while Snap is on, each time it lands on
 * another step; otherwise only as it meets one of `neighbors` (where another section starts or ends), since
 * without steps every point the finger moves is a new place.
 */
export function edgeTicks(prev: number, next: number, snapping: boolean, neighbors: readonly number[]): boolean {
  return snapping ? steppedOn(prev, next) : crossedDetent(prev, next, neighbors);
}

/** A snapped value moved to a different step. Differences below float noise (a beat is 60 / bpm seconds) don't count. */
export function steppedOn(prev: number, next: number): boolean {
  return Math.abs(next - prev) > 1e-6;
}
