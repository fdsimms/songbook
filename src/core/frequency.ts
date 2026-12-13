/**
 * Pitches in Hz as the effects use and show them: the filter's range (src/core/effects.ts) and how a
 * frequency is written. Kept apart from effects.ts so src/core/lines.ts can label a filter line
 * without importing effects.ts, which imports it.
 */

/** The filter's cutoff at no brightness and at full, in Hz: it sweeps between them on a log scale, the way it's heard. */
export const FILTER_LOWEST = 150;
export const FILTER_HIGHEST = 12000;

/** The filter's cutoff for a brightness from 0 to 1, in Hz. */
export function filterFrequency(brightness: number): number {
  return FILTER_LOWEST * Math.pow(FILTER_HIGHEST / FILTER_LOWEST, Math.min(1, Math.max(0, brightness)));
}

/** What a cutoff is called: "450 Hz", "2.4 kHz". */
export function frequencyLabel(hz: number): string {
  if (hz < 1000) return `${Math.round(hz / 10) * 10} Hz`;
  return `${(hz / 1000).toFixed(1).replace(/\.0$/, '')} kHz`;
}
