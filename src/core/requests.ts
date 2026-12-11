/**
 * "Record an idea" pressed outside the app (the Control Center control, the Action button, Siri)
 * leaves a request with the time it was made, and the app acts on it when it opens. One older than
 * this was left by a press the app never got to (it was stopped while opening), and starting to record
 * minutes later would surprise whoever opens the app next.
 */
export const RECORD_REQUEST_FRESH_FOR = 120;

export function isFreshRequest(madeAt: string | null, now: Date): boolean {
  if (!madeAt) return false;
  const t = Date.parse(madeAt);
  if (!Number.isFinite(t)) return false;
  const age = (now.getTime() - t) / 1000;
  // A little allowance for a clock a moment ahead of this one.
  return age >= -5 && age <= RECORD_REQUEST_FRESH_FOR;
}
