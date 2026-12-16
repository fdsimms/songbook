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

/** A snapped value moved to a different step. Differences below float noise (a beat is 60 / bpm seconds) don't count. */
export function steppedOn(prev: number, next: number): boolean {
  return Math.abs(next - prev) > 1e-6;
}
