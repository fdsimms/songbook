/**
 * The performance view: the chord sheet large, scrolling by itself at a pace that can be set or fitted
 * to how long the song runs, with the screen kept on.
 */

/** Text sizes to step through, as a multiple of the usual lyric size. */
export const PERFORM_SIZES = [1, 1.2, 1.4, 1.7, 2, 2.4];
export const DEFAULT_PERFORM_SIZE = 1.4;

/** The next size up (`by` 1) or down (-1) from `current`. */
export function nudgeSize(current: number, by: 1 | -1): number {
  const at = PERFORM_SIZES.findIndex((s) => s >= current - 1e-9);
  const i = at < 0 ? PERFORM_SIZES.length - 1 : at;
  return PERFORM_SIZES[Math.max(0, Math.min(PERFORM_SIZES.length - 1, i + by))];
}

/** Scroll speeds in points a second; 0 is off. */
export const SCROLL_SPEEDS = [0, 6, 10, 15, 21, 28, 36, 45, 60];

/** The next speed up or down from `current`, which may be a fitted one between steps. */
export function nudgeScroll(current: number, by: 1 | -1): number {
  if (by > 0) return SCROLL_SPEEDS.find((s) => s > current + 0.01) ?? SCROLL_SPEEDS[SCROLL_SPEEDS.length - 1];
  return [...SCROLL_SPEEDS].reverse().find((s) => s < current - 0.01) ?? 0;
}

/**
 * A scroll speed carried to the next song of a setlist as it's stepped through (a route parameter):
 * 0 (off) for anything that isn't a speed the view could have set, so a hand-edited link can't scroll
 * the sheet away.
 */
export function carriedScroll(raw: string | undefined): number {
  const speed = raw === undefined ? NaN : Number(raw);
  return Number.isFinite(speed) && speed > 0 ? Math.min(speed, SCROLL_SPEEDS[SCROLL_SPEEDS.length - 1] * 4) : 0;
}

/** "Off", or how fast as a step out of the steps there are (a fitted speed reads as the step it's nearest). */
export function scrollLabel(speed: number): string {
  if (speed <= 0) return 'Off';
  let nearest = 1;
  for (let i = 1; i < SCROLL_SPEEDS.length; i++) {
    if (Math.abs(SCROLL_SPEEDS[i] - speed) < Math.abs(SCROLL_SPEEDS[nearest] - speed)) nearest = i;
  }
  return `${nearest} of ${SCROLL_SPEEDS.length - 1}`;
}

/**
 * The speed that brings the last line into view as `seconds` of song go by, starting from the top with
 * the first `lead` of them spent before scrolling starts (an intro). Null when everything already fits,
 * or there's no length to fit to.
 */
export function fitScroll(contentHeight: number, viewHeight: number, seconds: number, lead = 0): number | null {
  const distance = contentHeight - viewHeight;
  const time = seconds - lead;
  if (distance <= 0 || !(time > 0)) return null;
  return distance / time;
}
